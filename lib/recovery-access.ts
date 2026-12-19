import "server-only";
import type { SessionPayload, SessionRole } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { consumeRateLimit } from "@/lib/rate-limit";
import { listInvitableTargets } from "@/lib/google-auth/invitations";
import {
  RECOVERY_LIMITS,
  RECOVERY_REASON_MAX,
  RECOVERY_REASON_MIN,
  RECOVERY_WINDOW_MS,
  generateRecoveryCode,
  hashRecoveryCode,
  isRecentAuthentication,
  normalizeRecoveryCode,
  recoveryValidityDays,
} from "@/lib/recovery-policy";

// Accès de secours des chefs sans compte Google (cadrage V1, section 4).
// Délivré par l'ADMIN_PAROISSE de la paroisse du chef, jamais à un compte lié à Google.

const DAY = 24 * 60 * 60 * 1000;

export interface RecoveryTarget {
  accountId: string;
  name: string;
  username: string;
  googleLinked: boolean;
  activeAccess: { id: string; expiresAt: Date; reason: string; lastUsedAt: Date | null } | null;
}

/** Seul l'administrateur paroissial délivre un accès de secours, pour les chefs de sa paroisse. */
export function recoveryIssuerAssignment(session: SessionPayload, requestedScopeId?: string): SessionRole | null {
  const candidates = session.roles.filter((role) => role.roleCode === "ADMIN_PAROISSE" && role.scopeType === "PAROISSE" && role.scopeId);
  return candidates.find((role) => !requestedScopeId || role.scopeId === requestedScopeId) ?? candidates[0] ?? null;
}

/** Chefs de la paroisse de l'émetteur, avec leur accès de secours en cours. */
export async function listRecoveryTargets(assignment: SessionRole, issuerAccountId: string): Promise<RecoveryTarget[]> {
  if (assignment.roleCode !== "ADMIN_PAROISSE") return [];
  const chefs = (await listInvitableTargets(assignment, issuerAccountId)).filter((target) => target.roles.some((role) => role.roleCode === "CHEF"));
  if (chefs.length === 0) return [];
  const now = new Date();
  const accesses = await prisma.recoveryAccess.findMany({
    where: { accountId: { in: chefs.map((chef) => chef.accountId) }, revokedAt: null, expiresAt: { gt: now } },
    select: { id: true, accountId: true, expiresAt: true, reason: true, lastUsedAt: true },
    orderBy: { createdAt: "desc" },
  });
  return chefs.map((chef) => {
    const access = accesses.find((item) => item.accountId === chef.accountId);
    return {
      accountId: chef.accountId,
      name: chef.name,
      username: chef.username,
      googleLinked: Boolean(chef.googleEmail),
      activeAccess: access ? { id: access.id, expiresAt: access.expiresAt, reason: access.reason, lastUsedAt: access.lastUsedAt } : null,
    };
  });
}

async function issuerSessionIsRecent(sessionId: string | undefined): Promise<boolean> {
  if (!sessionId) return false;
  const session = await prisma.session.findUnique({ where: { id: sessionId }, select: { createdAt: true, method: true } });
  return Boolean(session && isRecentAuthentication(session, Date.now()));
}

export type IssueResult =
  | { ok: true; code: string; expiresAt: Date }
  | { ok: false; error: string; reauth?: boolean };

/** Délivre un nouveau code (le précédent est révoqué). Le code n'est renvoyé qu'ici, une seule fois. */
export async function issueRecoveryAccess(session: SessionPayload, assignment: SessionRole, input: { accountId: string; reason: string; days: unknown }): Promise<IssueResult> {
  if (!(await issuerSessionIsRecent(session.sessionId))) {
    return { ok: false, reauth: true, error: "Pour délivrer un accès de secours, reconnectez-vous d’abord (connexion de moins de 15 minutes)." };
  }
  const reason = input.reason.trim();
  if (reason.length < RECOVERY_REASON_MIN || reason.length > RECOVERY_REASON_MAX) {
    return { ok: false, error: `Indiquez un motif de ${RECOVERY_REASON_MIN} à ${RECOVERY_REASON_MAX} caractères.` };
  }
  const target = (await listRecoveryTargets(assignment, session.accountId)).find((item) => item.accountId === input.accountId);
  if (!target) return { ok: false, error: "Ce responsable de section ne relève pas de votre paroisse." };
  if (target.googleLinked) return { ok: false, error: "Cette personne se connecte avec Google : l’accès de secours n’est pas nécessaire." };

  const code = generateRecoveryCode();
  const days = recoveryValidityDays(input.days);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + days * DAY);
  await prisma.$transaction(async (tx) => {
    const replaced = await tx.recoveryAccess.updateMany({ where: { accountId: target.accountId, revokedAt: null }, data: { revokedAt: now, revokedReason: "REPLACED" } });
    if (replaced.count > 0) {
      await tx.session.updateMany({ where: { accountId: target.accountId, method: "RECOVERY", revokedAt: null }, data: { revokedAt: now, revokedReason: "RECOVERY_REPLACED" } });
    }
    const access = await tx.recoveryAccess.create({
      data: { accountId: target.accountId, codeHash: hashRecoveryCode(normalizeRecoveryCode(code)!), reason, createdByAccountId: session.accountId, expiresAt },
      select: { id: true },
    });
    await tx.auditLog.create({
      data: { accountId: session.accountId, action: "RECOVERY_ACCESS_ISSUED", entityType: "ACCOUNT", entityId: target.accountId, after: { recoveryAccessId: access.id, reason, days, expiresAt: expiresAt.toISOString(), replaced: replaced.count } },
    });
  });
  return { ok: true, code, expiresAt };
}

/** Révoque l'accès de secours d'un chef de sa paroisse, et ferme ses sessions de secours. */
export async function revokeRecoveryAccessByIssuer(session: SessionPayload, assignment: SessionRole, accountId: string): Promise<boolean> {
  const target = (await listRecoveryTargets(assignment, session.accountId)).find((item) => item.accountId === accountId);
  if (!target?.activeAccess) return false;
  await revokeRecoveryForAccount(accountId, "REVOKED_BY_ADMIN", session.accountId);
  return true;
}

/** Révoque tout accès de secours d'un compte (admin, liaison Google) et ses sessions de secours. */
export async function revokeRecoveryForAccount(accountId: string, reason: string, actorAccountId: string): Promise<number> {
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    const revoked = await tx.recoveryAccess.updateMany({ where: { accountId, revokedAt: null }, data: { revokedAt: now, revokedReason: reason } });
    await tx.session.updateMany({ where: { accountId, method: "RECOVERY", revokedAt: null }, data: { revokedAt: now, revokedReason: reason } });
    if (revoked.count > 0) {
      await tx.auditLog.create({ data: { accountId: actorAccountId, action: "RECOVERY_ACCESS_REVOKED", entityType: "ACCOUNT", entityId: accountId, after: { reason, count: revoked.count } } });
    }
    return revoked.count;
  });
}

export type RecoveryLoginResult =
  | { ok: true; accountId: string; accessExpiresAt: Date }
  | { ok: false; error: "throttled" | "invalid" };

/**
 * Vérifie identifiant + code. Message unique en cas d'échec (compte, code,
 * expiration ou révocation), 5 essais par heure et par identifiant.
 */
export async function verifyRecoveryLogin(username: string, rawCode: string, ip: string): Promise<RecoveryLoginResult> {
  const id = username.toLocaleLowerCase("fr-FR");
  const allowed = [
    consumeRateLimit(`recovery-id:${id}`, RECOVERY_LIMITS.perUsername, RECOVERY_WINDOW_MS).allowed,
    consumeRateLimit(`recovery-ip:${ip}`, RECOVERY_LIMITS.perIp, RECOVERY_WINDOW_MS).allowed,
  ].every(Boolean);
  if (!allowed) return { ok: false, error: "throttled" };

  const normalized = normalizeRecoveryCode(rawCode);
  const now = new Date();
  const access = normalized
    ? await prisma.recoveryAccess.findUnique({
      where: { codeHash: hashRecoveryCode(normalized) },
      select: { id: true, accountId: true, expiresAt: true, revokedAt: true, account: { select: { username: true, status: true, person: { select: { status: true } } } } },
    })
    : null;
  const valid = access
    && access.account.username === username
    && !access.revokedAt
    && access.expiresAt > now
    && access.account.status === "ACTIVE"
    && access.account.person.status === "ACTIVE";

  if (!valid) {
    const account = await prisma.account.findUnique({ where: { username }, select: { id: true } });
    if (account) {
      await prisma.auditLog.create({ data: { accountId: account.id, action: "RECOVERY_LOGIN_FAILED", entityType: "ACCOUNT", entityId: account.id, after: { reason: access && access.account.username === username ? "expired_or_revoked" : "unknown_code" } } });
    }
    return { ok: false, error: "invalid" };
  }

  // Le chef doit encore être chef d'une équipe, et sans liaison Google.
  const [chefRole, google] = await Promise.all([
    prisma.userRole.findFirst({ where: { accountId: access.accountId, role: { code: "CHEF" }, scopeType: "EQUIPE", startDate: { lte: now }, OR: [{ endDate: null }, { endDate: { gte: now } }] }, select: { id: true } }),
    prisma.authIdentity.findFirst({ where: { accountId: access.accountId }, select: { id: true } }),
  ]);
  if (!chefRole || google) {
    await revokeRecoveryForAccount(access.accountId, google ? "GOOGLE_LINKED" : "NO_LONGER_CHEF", access.accountId);
    return { ok: false, error: "invalid" };
  }

  await prisma.recoveryAccess.update({ where: { id: access.id }, data: { lastUsedAt: now } });
  return { ok: true, accountId: access.accountId, accessExpiresAt: access.expiresAt };
}
