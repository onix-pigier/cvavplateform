"use server";

import { randomInt } from "node:crypto";
import { redirect } from "next/navigation";
import type { Route } from "next";
import { getSession, hashPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const TEMPORARY_SECRET_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

function generateTemporarySecret() {
  return Array.from({ length: 8 }, () => TEMPORARY_SECRET_ALPHABET[randomInt(TEMPORARY_SECRET_ALPHABET.length)]).join("");
}

function canManageParish(session: NonNullable<Awaited<ReturnType<typeof getSession>>>, parishId: string) {
  return session.roles.some((role) =>
    role.roleCode === "SUPER_ADMIN" && role.scopeType === "DIOCESE"
    || role.roleCode === "ADMIN_PAROISSE" && role.scopeType === "PAROISSE" && role.scopeId === parishId,
  );
}

async function findRequestAccount(requestId: string) {
  const request = await prisma.accountAccessRequest.findUnique({ where: { id: requestId } });
  if (!request) return null;
  const account = await prisma.account.findUnique({
    where: { username: request.submittedIdentifier },
    include: {
      person: {
        select: {
          status: true,
          memberships: {
            where: { isActive: true, startDate: { lte: new Date() }, OR: [{ endDate: null }, { endDate: { gte: new Date() } }] },
            select: { paroisseId: true },
            take: 2,
          },
        },
      },
    },
  });
  if (!account || account.status !== "ACTIVE" || account.person.status !== "ACTIVE" || account.person.memberships.length !== 1) return null;
  return { request, account, parishId: account.person.memberships[0]!.paroisseId };
}

export async function updateAccessRequest(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/login");
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id) || !["IN_REVIEW", "TICKET_CREATED", "CLOSED"].includes(status)) {
    redirect("/admin/access-requests" as Route);
  }

  const target = await findRequestAccount(id);
  const isDiocesanAdmin = session.roles.some((role) => role.roleCode === "SUPER_ADMIN" && role.scopeType === "DIOCESE");
  if (!isDiocesanAdmin && (!target || !canManageParish(session, target.parishId))) redirect("/login");

  await prisma.$transaction(async (tx) => {
    const changed = await tx.accountAccessRequest.updateMany({ where: { id }, data: { status } });
    if (changed.count !== 1) return;
    await tx.auditLog.create({ data: {
      accountId: session.accountId,
      action: "UPDATE_ACCOUNT_ACCESS_REQUEST",
      entityType: "ACCOUNT_ACCESS_REQUEST",
      entityId: id,
      before: { status: target?.request.status ?? "UNKNOWN" },
      after: { status },
    } });
  });
  redirect("/admin/access-requests" as Route);
}

export type TemporarySecretState = { error?: string; temporarySecret?: string };

export async function regenerateTemporarySecret(_previous: TemporarySecretState, formData: FormData): Promise<TemporarySecretState> {
  const session = await getSession();
  if (!session) return { error: "Votre session a expiré. Reconnectez-vous." };
  const requestId = String(formData.get("id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(requestId)) return { error: "Cette demande est invalide." };
  if (formData.get("identityVerified") !== "on") return { error: "Confirmez d’abord que l’identité a été vérifiée auprès de la personne." };

  const target = await findRequestAccount(requestId);
  if (!target || !canManageParish(session, target.parishId)) {
    return { error: "Compte introuvable, appartenance non vérifiable ou action hors de votre paroisse." };
  }
  if (["CLOSED"].includes(target.request.status)) return { error: "Cette demande est déjà clôturée." };

  const temporarySecret = generateTemporarySecret();
  const passwordHash = await hashPassword(temporarySecret);
  const result = await prisma.$transaction(async (tx) => {
    const requestUpdate = await tx.accountAccessRequest.updateMany({
      where: { id: requestId, status: { in: ["NEW", "IN_REVIEW", "TICKET_CREATED"] } },
      data: { status: "CLOSED" },
    });
    if (requestUpdate.count !== 1) return false;
    const accountUpdate = await tx.account.updateMany({
      where: { id: target.account.id, status: "ACTIVE", sessionVersion: target.account.sessionVersion },
      data: { passwordHash, passwordChangeRequired: true, sessionVersion: { increment: 1 } },
    });
    if (accountUpdate.count !== 1) throw new Error("ACCOUNT_CHANGED_DURING_RESET");
    await tx.auditLog.create({ data: {
      accountId: session.accountId,
      action: "REGENERATE_TEMPORARY_PASSWORD",
      entityType: "ACCOUNT",
      entityId: target.account.id,
      before: { passwordChangeRequired: target.account.passwordChangeRequired, sessionVersion: target.account.sessionVersion },
      after: { passwordChangeRequired: true, sessionVersion: target.account.sessionVersion + 1, accessRequestId: requestId, identityVerified: true },
    } });
    return true;
  });

  if (!result) return { error: "Cette demande vient d’être traitée. Actualisez la page." };
  return { temporarySecret };
}
