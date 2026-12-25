"use server";

import { redirect } from "next/navigation";
import type { Route } from "next";
import { createSession, getPasswordChangeSession, hashPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { newPasswordSchema } from "@/lib/password-policy";
import { roleHomePath } from "@/lib/role-home";

export type ChangePasswordState = { error?: string };

export async function changeInitialPassword(_previous: ChangePasswordState, formData: FormData): Promise<ChangePasswordState> {
  const setupSession = await getPasswordChangeSession();
  if (!setupSession) return { error: "La session de changement a expiré. Demandez un nouveau secret temporaire." };

  const parsed = newPasswordSchema.safeParse({ password: formData.get("password"), confirmation: formData.get("confirmation") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Vérifiez les informations saisies." };

  const passwordHash = await hashPassword(parsed.data.password);
  const changed = await prisma.$transaction(async (tx) => {
    const result = await tx.account.updateMany({
      where: { id: setupSession.accountId, status: "ACTIVE", passwordChangeRequired: true, sessionVersion: setupSession.sessionVersion },
      data: { passwordHash, passwordChangeRequired: false, sessionVersion: { increment: 1 } },
    });
    if (result.count !== 1) return false;
    await tx.auditLog.create({ data: {
      accountId: setupSession.accountId,
      action: "INITIAL_PASSWORD_CHANGED",
      entityType: "ACCOUNT",
      entityId: setupSession.accountId,
    } });
    return true;
  });

  if (!changed) return { error: "Le secret temporaire a déjà été utilisé ou votre compte a changé. Reconnectez-vous." };
  // Même destination qu'une connexion normale, sans repasser par /espace.
  const session = await createSession(setupSession.accountId);
  redirect(roleHomePath(session.roles) as Route);
}
