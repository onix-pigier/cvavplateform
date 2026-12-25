"use server";

import { randomInt } from "node:crypto";
import { redirect } from "next/navigation";
import type { Route } from "next";
import { getSession, hashPassword } from "@/lib/auth";
import { resettableAccountWhere } from "@/lib/admin/password-reset";
import { isDiocesanArbiter, type RoleScope } from "@/lib/members/pre-registration-review";
import { prisma } from "@/lib/prisma";

const TEMPORARY_SECRET_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

function generateTemporarySecret() {
  return Array.from({ length: 8 }, () => TEMPORARY_SECRET_ALPHABET[randomInt(TEMPORARY_SECRET_ALPHABET.length)]).join("");
}

/** La demande et son compte, si cette session peut en remplacer le mot de passe. */
async function findRequestAccount(roles: RoleScope[], requestId: string) {
  const [request, resettable] = await Promise.all([prisma.accountAccessRequest.findUnique({ where: { id: requestId } }), resettableAccountWhere(roles)]);
  if (!request || !resettable) return null;
  const account = await prisma.account.findFirst({ where: { AND: [{ username: request.submittedIdentifier }, resettable] } });
  return account && { request, account, resettable };
}

export async function updateAccessRequest(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/login");
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id) || !["IN_REVIEW", "TICKET_CREATED", "CLOSED"].includes(status)) {
    redirect("/admin/access-requests" as Route);
  }

  const target = await findRequestAccount(session.roles, id);
  if (!target && !isDiocesanArbiter(session.roles)) redirect("/login");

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

  const target = await findRequestAccount(session.roles, requestId);
  if (!target) return { error: "Vous ne pouvez pas changer le mot de passe de ce compte. Voyez avec le diocèse." };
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
      // Le droit est revérifié dans l'écriture : un rôle a pu être ajouté au compte entre-temps.
      where: { AND: [{ id: target.account.id, status: "ACTIVE", sessionVersion: target.account.sessionVersion }, target.resettable] },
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
