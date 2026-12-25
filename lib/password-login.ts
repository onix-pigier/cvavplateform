import "server-only";
import { isPasswordLoginBlocked } from "@/lib/google-auth/policy";
import { prisma } from "@/lib/prisma";

/** Vrai si la connexion par mot de passe est refusée à ce compte (encadrement lié à Google, ou réglage du diocèse). */
export async function passwordLoginBlocked({ accountId, roles }: { accountId: string; roles: { roleCode: string }[] }): Promise<boolean> {
  const [googleIdentity, settings] = await Promise.all([
    prisma.authIdentity.findFirst({ where: { accountId, provider: "google" }, select: { id: true } }),
    prisma.dioceseSettings.findFirst({ select: { staffPasswordLoginDisabled: true } }),
  ]);
  return isPasswordLoginBlocked(roles, Boolean(googleIdentity), settings?.staffPasswordLoginDisabled ?? false);
}
