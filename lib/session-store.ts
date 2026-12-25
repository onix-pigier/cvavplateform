import { prisma } from "@/lib/prisma";
import { hashSessionToken } from "@/lib/session-policy";
import { isRecentAuthentication, recoveryRoles } from "@/lib/recovery-policy";

// Validation d'une session à partir de son jeton brut, sans next/headers :
// utilisée par lib/auth.ts (pages, actions, API) et par proxy.ts.

export type SessionKindName = "STANDARD" | "PASSWORD_CHANGE";

/** Session valide en base pour ce jeton, ou null (absente, expirée, révoquée, compte ou personne inactifs). */
export async function findValidSessionByToken(token: string | undefined, kind: SessionKindName) {
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    select: {
      id: true,
      accountId: true,
      kind: true,
      method: true,
      sessionVersion: true,
      lastSeenAt: true,
      expiresAt: true,
      absoluteExpiresAt: true,
      revokedAt: true,
      account: { select: { status: true, sessionVersion: true, passwordChangeRequired: true, person: { select: { status: true } } } },
    },
  });
  const now = new Date();
  if (!session || session.kind !== kind || session.revokedAt) return null;
  if (session.expiresAt <= now || session.absoluteExpiresAt <= now) return null;
  const { account } = session;
  if (account.status !== "ACTIVE" || account.person.status !== "ACTIVE") return null;
  if (account.sessionVersion !== session.sessionVersion) return null;
  return session;
}

/**
 * Vue minimale d'une session pour proxy.ts : méthode d'ouverture et, si demandé,
 * codes des rôles en vigueur (réduits à CHEF_TERRAIN pour un accès de secours).
 * Null si la session n'est pas utilisable.
 */
export async function sessionViewForToken(token: string | undefined, options: { withRoles: boolean }): Promise<{ method: string; roles: string[] } | null> {
  const session = await findValidSessionByToken(token, "STANDARD");
  if (!session || session.account.passwordChangeRequired) return null;
  if (!options.withRoles) return { method: session.method, roles: [] };
  const now = new Date();
  const assignments = await prisma.userRole.findMany({
    where: { accountId: session.accountId, startDate: { lte: now }, OR: [{ endDate: null }, { endDate: { gte: now } }] },
    select: { scopeType: true, scopeId: true, role: { select: { code: true } } },
  });
  const roles = assignments.map((item) => ({ roleCode: item.role.code, scopeType: item.scopeType, scopeId: item.scopeId }));
  const effective = session.method === "RECOVERY" ? recoveryRoles(roles) : roles;
  return { method: session.method, roles: effective.map((role) => role.roleCode) };
}

export const REAUTH_MESSAGE = "Reconnectez-vous d’abord : cette action demande une connexion de moins de 15 minutes.";

/** Actions sensibles (inviter, délivrer un accès, régler la connexion) : la session doit venir d'une connexion récente. */
export async function hasRecentAuthentication(sessionId: string | undefined): Promise<boolean> {
  if (!sessionId) return false;
  const session = await prisma.session.findUnique({ where: { id: sessionId }, select: { createdAt: true, method: true } });
  return Boolean(session && isRecentAuthentication(session, Date.now()));
}
