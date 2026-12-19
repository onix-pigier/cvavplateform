import "server-only";
import { Google } from "arctic";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { prisma } from "@/lib/prisma";
import { hashSessionToken } from "@/lib/session-policy";
import { GOOGLE_ISSUERS, GOOGLE_PROVIDER, checkGoogleClaims, isGoogleDomainAllowed, normalizeEmail, type ClaimsCheck } from "@/lib/google-auth/policy";

const GOOGLE_JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

export function googleConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const siteUrl = process.env.SITE_URL;
  if (!clientId || !clientSecret || !siteUrl) return null;
  return { clientId, clientSecret, redirectUri: new URL("/auth/google/callback", siteUrl).toString() };
}

export function googleClient() {
  const config = googleConfig();
  if (!config) return null;
  return { config, client: new Google(config.clientId, config.clientSecret, config.redirectUri) };
}

/** Signature (JWKS Google), émetteur et audience par jose, puis contrôles applicatifs (nonce, e-mail vérifié). */
export async function verifyGoogleIdToken(idToken: string, clientId: string, nonce: string): Promise<ClaimsCheck> {
  try {
    const { payload } = await jwtVerify(idToken, GOOGLE_JWKS, { issuer: [...GOOGLE_ISSUERS], audience: clientId });
    return checkGoogleClaims(payload, { clientId, nonce, nowSeconds: Math.floor(Date.now() / 1000) });
  } catch {
    return { ok: false, reason: "ISSUER" };
  }
}

export async function dioceseGoogleSettings() {
  return prisma.dioceseSettings.findFirst({
    select: { allowedGoogleDomains: true, googleDomainRoles: true, staffPasswordLoginDisabled: true },
  });
}

async function activeRoleCodes(accountId: string) {
  const now = new Date();
  const roles = await prisma.userRole.findMany({
    where: { accountId, startDate: { lte: now }, OR: [{ endDate: null }, { endDate: { gte: now } }] },
    select: { role: { select: { code: true } } },
  });
  return roles.map(({ role }) => ({ roleCode: role.code }));
}

export type GoogleOutcome =
  | { ok: true; accountId: string; linked: boolean }
  | { ok: false; error: "google-inconnu" | "google-domaine" | "invitation-invalide" | "invitation-email" | "google-deja-lie" | "compte-inactif" };

/** Connexion d'un compte déjà lié (correspondance sur `sub` uniquement). */
export async function resolveGoogleLogin(subject: string, email: string): Promise<GoogleOutcome> {
  const identity = await prisma.authIdentity.findUnique({
    where: { provider_subject: { provider: GOOGLE_PROVIDER, subject } },
    select: { id: true, accountId: true, account: { select: { status: true, person: { select: { status: true } } } } },
  });
  if (!identity) return { ok: false, error: "google-inconnu" };
  if (identity.account.status !== "ACTIVE" || identity.account.person.status !== "ACTIVE") return { ok: false, error: "compte-inactif" };
  if (!isGoogleDomainAllowed(email, await activeRoleCodes(identity.accountId), await dioceseGoogleSettings())) return { ok: false, error: "google-domaine" };
  await prisma.authIdentity.update({ where: { id: identity.id }, data: { lastUsedAt: new Date() } });
  return { ok: true, accountId: identity.accountId, linked: false };
}

async function linkIdentity(accountId: string, subject: string, email: string, audit: { action: string; actorId: string; invitationId?: string }) {
  await prisma.$transaction(async (tx) => {
    await tx.authIdentity.create({ data: { provider: GOOGLE_PROVIDER, subject, accountId, emailAtLink: email, lastUsedAt: new Date() } });
    if (audit.invitationId) {
      // Consommation atomique : une seule liaison par invitation.
      const consumed = await tx.accountInvitation.updateMany({
        where: { id: audit.invitationId, consumedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
        data: { consumedAt: new Date() },
      });
      if (consumed.count !== 1) throw new Error("INVITATION_ALREADY_USED");
    }
    await tx.auditLog.create({ data: { accountId: audit.actorId, action: audit.action, entityType: "ACCOUNT", entityId: accountId, after: { provider: GOOGLE_PROVIDER, email, invitationId: audit.invitationId ?? null } } });
    // Première liaison Google : l'accès de secours éventuel n'a plus lieu d'être.
    const now = new Date();
    const revoked = await tx.recoveryAccess.updateMany({ where: { accountId, revokedAt: null }, data: { revokedAt: now, revokedReason: "GOOGLE_LINKED" } });
    await tx.session.updateMany({ where: { accountId, method: "RECOVERY", revokedAt: null }, data: { revokedAt: now, revokedReason: "GOOGLE_LINKED" } });
    if (revoked.count > 0) {
      await tx.auditLog.create({ data: { accountId: audit.actorId, action: "RECOVERY_ACCESS_REVOKED", entityType: "ACCOUNT", entityId: accountId, after: { reason: "GOOGLE_LINKED", count: revoked.count } } });
    }
  });
}

async function linkChecks(accountId: string, subject: string, email: string): Promise<GoogleOutcome | null> {
  const [bySubject, byAccount, account] = await Promise.all([
    prisma.authIdentity.findUnique({ where: { provider_subject: { provider: GOOGLE_PROVIDER, subject } }, select: { accountId: true } }),
    prisma.authIdentity.findUnique({ where: { accountId_provider: { accountId, provider: GOOGLE_PROVIDER } }, select: { subject: true } }),
    prisma.account.findUnique({ where: { id: accountId }, select: { status: true, person: { select: { status: true } } } }),
  ]);
  if (!account || account.status !== "ACTIVE" || account.person.status !== "ACTIVE") return { ok: false, error: "compte-inactif" };
  if (bySubject && bySubject.accountId !== accountId) return { ok: false, error: "google-deja-lie" };
  if (byAccount && byAccount.subject !== subject) return { ok: false, error: "google-deja-lie" };
  if (!isGoogleDomainAllowed(email, await activeRoleCodes(accountId), await dioceseGoogleSettings())) return { ok: false, error: "google-domaine" };
  if (bySubject) return { ok: true, accountId, linked: false };
  return null;
}

/** Liaison sur invitation : jeton valide, e-mail Google identique à celui de l'invitation. */
export async function linkWithInvitation(invitationToken: string, subject: string, email: string): Promise<GoogleOutcome> {
  const invitation = await prisma.accountInvitation.findUnique({
    where: { tokenHash: hashSessionToken(invitationToken) },
    select: { id: true, accountId: true, email: true, consumedAt: true, revokedAt: true, expiresAt: true, createdByAccountId: true },
  });
  if (!invitation || invitation.consumedAt || invitation.revokedAt || invitation.expiresAt <= new Date()) return { ok: false, error: "invitation-invalide" };
  if (normalizeEmail(invitation.email) !== normalizeEmail(email)) return { ok: false, error: "invitation-email" };
  const blocked = await linkChecks(invitation.accountId, subject, email);
  if (blocked) return blocked;
  try {
    await linkIdentity(invitation.accountId, subject, email, { action: "GOOGLE_LINKED_BY_INVITATION", actorId: invitation.accountId, invitationId: invitation.id });
  } catch {
    return { ok: false, error: "invitation-invalide" };
  }
  return { ok: true, accountId: invitation.accountId, linked: true };
}

/** Liaison par l'utilisateur déjà connecté (premier administrateur, responsables existants). */
export async function linkForCurrentAccount(accountId: string, subject: string, email: string): Promise<GoogleOutcome> {
  const blocked = await linkChecks(accountId, subject, email);
  if (blocked) return blocked;
  try {
    await linkIdentity(accountId, subject, email, { action: "GOOGLE_LINKED_BY_OWNER", actorId: accountId });
  } catch {
    return { ok: false, error: "google-deja-lie" };
  }
  return { ok: true, accountId, linked: true };
}
