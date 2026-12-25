import "server-only";
import { randomBytes } from "node:crypto";
import type { SessionPayload, SessionRole } from "@/lib/auth";
import { getParishIdsForScope } from "@/lib/admin/territory";
import { prisma } from "@/lib/prisma";
import { hashSessionToken } from "@/lib/session-policy";
import { hasRecentAuthentication, REAUTH_MESSAGE } from "@/lib/session-store";
import { GOOGLE_PROVIDER, INVITATION_TTL_MS, INVITER_SCOPES, invitableRolesFor, normalizeEmail, outranksRole } from "@/lib/google-auth/policy";

/** Affectation qui autorise à inviter (la demandée si elle est valable, sinon la plus haute). */
export function inviterAssignment(session: SessionPayload, requestedRole?: string, requestedScopeId?: string): SessionRole | null {
  const candidates = session.roles.filter((role) => INVITER_SCOPES[role.roleCode] === role.scopeType && role.scopeId);
  if (requestedRole) {
    const match = candidates.find((role) => role.roleCode === requestedRole && (!requestedScopeId || role.scopeId === requestedScopeId));
    if (match) return match;
  }
  const order = ["SUPER_ADMIN", "ADMIN_DOYENNE", "ADMIN_PAROISSE"];
  return candidates.sort((a, b) => order.indexOf(a.roleCode) - order.indexOf(b.roleCode))[0] ?? null;
}

export interface InvitableTarget {
  accountId: string;
  name: string;
  username: string;
  roles: { roleCode: string; scopeType: string; scopeId: string | null }[];
  googleEmail: string | null;
  pendingInvitation: { email: string; expiresAt: Date } | null;
}

/**
 * Comptes que cette affectation peut inviter : un rôle invitable en vigueur, et
 * TOUS les rôles du compte (même à venir) inférieurs et dans le périmètre.
 */
export async function listInvitableTargets(assignment: SessionRole, inviterAccountId: string): Promise<InvitableTarget[]> {
  const roleCodes = invitableRolesFor(assignment.roleCode);
  if (roleCodes.length === 0) return [];
  const now = new Date();
  const inviterParishes = new Set(await getParishIdsForScope(assignment.scopeType, assignment.scopeId));
  const notEnded = { OR: [{ endDate: null }, { endDate: { gte: now } }] };
  const assignments = await prisma.userRole.findMany({
    where: {
      ...notEnded,
      accountId: { not: inviterAccountId },
      account: {
        status: "ACTIVE",
        person: { status: "ACTIVE" },
        userRoles: { some: { ...notEnded, startDate: { lte: now }, role: { code: { in: [...roleCodes] } } } },
      },
    },
    select: { accountId: true, scopeType: true, scopeId: true, startDate: true, role: { select: { code: true } } },
  });

  const byAccount = new Map<string, InvitableTarget["roles"]>();
  const outOfReach = new Set<string>();
  for (const item of assignments) {
    if (!outranksRole(assignment.roleCode, item.role.code)) { outOfReach.add(item.accountId); continue; }
    if (!roleCodes.includes(item.role.code) && item.scopeType === "SELF") continue;
    const parishes = assignment.roleCode === "SUPER_ADMIN" ? [] : await getParishIdsForScope(item.scopeType, item.scopeId);
    const contained = assignment.roleCode === "SUPER_ADMIN"
      || (parishes.length > 0 && parishes.every((id) => inviterParishes.has(id)));
    if (!contained) { outOfReach.add(item.accountId); continue; }
    if (!roleCodes.includes(item.role.code) || item.startDate > now) continue;
    const roles = byAccount.get(item.accountId) ?? [];
    roles.push({ roleCode: item.role.code, scopeType: item.scopeType, scopeId: item.scopeId });
    byAccount.set(item.accountId, roles);
  }
  for (const accountId of outOfReach) byAccount.delete(accountId);
  if (byAccount.size === 0) return [];

  const accounts = await prisma.account.findMany({
    where: { id: { in: [...byAccount.keys()] } },
    select: {
      id: true,
      username: true,
      person: { select: { firstName: true, lastName: true } },
      authIdentities: { where: { provider: GOOGLE_PROVIDER }, select: { emailAtLink: true } },
      invitations: { where: { consumedAt: null, revokedAt: null, expiresAt: { gt: now } }, select: { email: true, expiresAt: true }, orderBy: { createdAt: "desc" }, take: 1 },
    },
    orderBy: [{ person: { lastName: "asc" } }, { person: { firstName: "asc" } }],
  });
  return accounts.map((account) => ({
    accountId: account.id,
    name: `${account.person.firstName} ${account.person.lastName}`,
    username: account.username,
    roles: byAccount.get(account.id) ?? [],
    googleEmail: account.authIdentities[0]?.emailAtLink ?? null,
    pendingInvitation: account.invitations[0] ?? null,
  }));
}

export type InvitationResult = { ok: true; url: string; expiresAt: Date } | { ok: false; error: string; reauth?: boolean };

/** Crée une invitation (les précédentes non utilisées sont annulées). Le lien n'est montré qu'une fois. */
export async function createInvitation(session: SessionPayload, assignment: SessionRole, targetAccountId: string, rawEmail: string): Promise<InvitationResult> {
  if (!(await hasRecentAuthentication(session.sessionId))) return { ok: false, reauth: true, error: REAUTH_MESSAGE };
  const email = normalizeEmail(rawEmail);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return { ok: false, error: "Saisissez une adresse e-mail Google valide." };
  const target = (await listInvitableTargets(assignment, session.accountId)).find((item) => item.accountId === targetAccountId);
  if (!target) return { ok: false, error: "Vous ne pouvez pas inviter ce compte." };
  if (target.googleEmail) return { ok: false, error: "Ce compte est déjà lié à Google." };
  const siteUrl = process.env.SITE_URL;
  if (!siteUrl) return { ok: false, error: "SITE_URL n'est pas configurée sur le serveur." };

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);
  await prisma.$transaction(async (tx) => {
    await tx.accountInvitation.updateMany({ where: { accountId: targetAccountId, consumedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
    const invitation = await tx.accountInvitation.create({
      data: { accountId: targetAccountId, email, tokenHash: hashSessionToken(token), createdByAccountId: session.accountId, expiresAt },
      select: { id: true },
    });
    await tx.auditLog.create({ data: {
      accountId: session.accountId,
      action: "INVITATION_CREATED",
      entityType: "ACCOUNT",
      entityId: targetAccountId,
      after: { invitationId: invitation.id, email, expiresAt: expiresAt.toISOString(), inviterRole: assignment.roleCode },
    } });
  });
  return { ok: true, url: new URL(`/invitation/${token}`, siteUrl).toString(), expiresAt };
}

/** Annule l'invitation en cours d'un compte du périmètre. */
export async function revokeInvitation(session: SessionPayload, assignment: SessionRole, targetAccountId: string): Promise<boolean> {
  const target = (await listInvitableTargets(assignment, session.accountId)).find((item) => item.accountId === targetAccountId);
  if (!target) return false;
  const result = await prisma.accountInvitation.updateMany({ where: { accountId: targetAccountId, consumedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
  if (result.count > 0) {
    await prisma.auditLog.create({ data: { accountId: session.accountId, action: "INVITATION_REVOKED", entityType: "ACCOUNT", entityId: targetAccountId } });
  }
  return result.count > 0;
}

/** L'auteur de l'invitation a-t-il encore autorité sur ce compte ? Les rôles ont pu changer depuis l'envoi. */
export async function inviterStillHasAuthority(inviterAccountId: string, targetAccountId: string): Promise<boolean> {
  const now = new Date();
  const inviterRoles = await prisma.userRole.findMany({
    where: { accountId: inviterAccountId, startDate: { lte: now }, OR: [{ endDate: null }, { endDate: { gte: now } }], account: { status: "ACTIVE", person: { status: "ACTIVE" } } },
    select: { scopeType: true, scopeId: true, role: { select: { code: true } } },
  });
  for (const item of inviterRoles) {
    if (INVITER_SCOPES[item.role.code] !== item.scopeType || !item.scopeId) continue;
    const targets = await listInvitableTargets({ roleCode: item.role.code, scopeType: item.scopeType, scopeId: item.scopeId }, inviterAccountId);
    if (targets.some((target) => target.accountId === targetAccountId)) return true;
  }
  return false;
}

/** Invitation valide pour la page d'accueil du lien, ou null. */
export async function findValidInvitation(token: string) {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return null;
  const invitation = await prisma.accountInvitation.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    select: { email: true, expiresAt: true, consumedAt: true, revokedAt: true, account: { select: { person: { select: { firstName: true } } } } },
  });
  if (!invitation || invitation.consumedAt || invitation.revokedAt || invitation.expiresAt <= new Date()) return null;
  return { firstName: invitation.account.person.firstName, email: invitation.email, expiresAt: invitation.expiresAt };
}
