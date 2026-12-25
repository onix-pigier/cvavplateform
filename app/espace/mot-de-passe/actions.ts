"use server";

import { headers } from "next/headers";
import { getSession, hashPassword, verifyPassword } from "@/lib/auth";
import { clientIp } from "@/lib/client-ip";
import { consumeLoginAttempt } from "@/lib/login-throttle";
import { newPasswordSchema } from "@/lib/password-policy";
import { prisma } from "@/lib/prisma";
import { passwordLoginBlocked } from "@/lib/password-login";

export type OwnPasswordState = { errors?: { current?: string; password?: string; confirmation?: string }; error?: string; changed?: boolean };

/** Changement par la personne elle-même : l'ancien mot de passe est exigé, ses autres appareils sont déconnectés. */
export async function changeOwnPassword(_previous: OwnPasswordState, formData: FormData): Promise<OwnPasswordState> {
  const session = await getSession();
  if (!session) return { error: "Votre session a expiré. Reconnectez-vous." };
  // Une action s'appelle depuis n'importe quelle page : le proxy ne suffit pas pour l'accès de secours.
  if (session.authMethod === "RECOVERY") return { error: "Un accès de secours ne permet pas de changer le mot de passe." };
  if (await passwordLoginBlocked(session)) return { error: "Votre compte se connecte avec Google : il n’a pas de mot de passe à changer." };

  const current = String(formData.get("current") ?? "");
  if (!current) return { errors: { current: "Saisissez votre mot de passe actuel." } };
  const parsed = newPasswordSchema.safeParse({ password: formData.get("password"), confirmation: formData.get("confirmation") });
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    return { errors: { [issue.path[0] === "confirmation" ? "confirmation" : "password"]: issue.message } };
  }
  // Mêmes compteurs que la connexion : une session volée ne permet pas de deviner le mot de passe.
  if (!consumeLoginAttempt(clientIp(await headers()) ?? "unknown", session.username)) return { error: "Trop de tentatives. Réessayez dans quelques minutes." };

  const account = await prisma.account.findUnique({ where: { id: session.accountId }, select: { passwordHash: true } });
  if (!account || !(await verifyPassword(current, account.passwordHash))) return { errors: { current: "Ce n’est pas votre mot de passe actuel." } };
  if (parsed.data.password === current) return { errors: { password: "Choisissez un mot de passe différent de l’actuel." } };

  const passwordHash = await hashPassword(parsed.data.password);
  const changed = await prisma.$transaction(async (tx) => {
    // L'ancienne empreinte dans le filtre : deux changements simultanés ne s'écrasent pas.
    const result = await tx.account.updateMany({ where: { id: session.accountId, passwordHash: account.passwordHash, status: "ACTIVE" }, data: { passwordHash } });
    if (result.count !== 1) return false;
    const closed = await tx.session.updateMany({ where: { accountId: session.accountId, revokedAt: null, id: { not: session.sessionId } }, data: { revokedAt: new Date(), revokedReason: "PASSWORD_CHANGED" } });
    await tx.auditLog.create({ data: { accountId: session.accountId, action: "OWN_PASSWORD_CHANGED", entityType: "ACCOUNT", entityId: session.accountId, after: { otherSessionsClosed: closed.count } } });
    return true;
  });
  return changed ? { changed: true } : { error: "Votre compte a changé entre-temps. Rechargez la page puis réessayez." };
}
