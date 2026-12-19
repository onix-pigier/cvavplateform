import "server-only";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import { cookies, headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import type { AuthMethod } from "@/lib/generated/prisma/enums";
import { PASSWORD_CHANGE_MS, TOUCH_INTERVAL_MS, describeDevice, hashSessionToken, sessionLifetimes } from "@/lib/session-policy";
import { findValidSessionByToken, type SessionKindName } from "@/lib/session-store";
import { recoveryRoles, recoverySessionExpiry } from "@/lib/recovery-policy";

export { describeDevice, hashSessionToken, sessionLifetimes };

// ----------------------------------------------------------------------------
// Sessions serveur opaques (cadrage V1, lot 1).
//
// Le cookie ne contient qu'un jeton aléatoire de 32 octets ; la base n'en garde
// que l'empreinte SHA-256. Chaque lecture vérifie en base : session non
// révoquée et non expirée, compte et personne actifs, sessionVersion identique.
// Les rôles et mandats sont relus à chaque requête : un retrait de rôle ou une
// suspension prend effet immédiatement.
// ----------------------------------------------------------------------------

const PRODUCTION = process.env.NODE_ENV === "production";
/** `__Host-` impose Secure, Path=/ et aucun Domain : réservé à la production (HTTPS). */
export const SESSION_COOKIE = PRODUCTION ? "__Host-cvav_session" : "cvav_session";
/** Session restreinte au changement du secret initial : cookie distinct, lisible par proxy.ts. */
export const PASSWORD_CHANGE_COOKIE = PRODUCTION ? "__Host-cvav_setup" : "cvav_setup";



// ----------------------------------------------------------------------------
// Mots de passe
// ----------------------------------------------------------------------------

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 12);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

// ----------------------------------------------------------------------------
// Contenu de session (rôles + mandats actifs, relus en base à chaque requête)
// ----------------------------------------------------------------------------

export interface SessionRole {
  roleCode: string;
  scopeType: string;
  scopeId: string | null;
}

export interface SessionMandate {
  fonctionCode: string;
  scopeType: string;
  scopeId: string | null;
}

export interface SessionPayload {
  accountId: string;
  personId: string;
  username: string;
  sessionVersion: number;
  passwordChangeRequired: boolean;
  roles: SessionRole[];
  mandates: SessionMandate[];
  /** Identifiant de la session serveur courante (pour « Mes appareils »). */
  sessionId?: string;
  /** Méthode d'ouverture : mot de passe, Google ou accès de secours. */
  authMethod?: AuthMethod;
}

/// Reconstruit le contenu de session à partir des UserRole / Mandate actifs.
export async function buildSessionPayload(accountId: string): Promise<SessionPayload> {
  const now = new Date();
  const account = await prisma.account.findUniqueOrThrow({
    where: { id: accountId },
    include: {
      person: true,
      userRoles: {
        where: { startDate: { lte: now }, OR: [{ endDate: null }, { endDate: { gte: now } }] },
        include: { role: true },
      },
    },
  });

  const mandates = await prisma.mandate.findMany({
    where: { personId: account.personId, status: "ACTIVE", startDate: { lte: now }, OR: [{ endDate: null }, { endDate: { gte: now } }] },
    include: { fonction: true },
  });

  return {
    accountId: account.id,
    personId: account.personId,
    username: account.username,
    sessionVersion: account.sessionVersion,
    passwordChangeRequired: account.passwordChangeRequired,
    roles: account.userRoles.map((ur: (typeof account.userRoles)[number]) => ({
      roleCode: ur.role.code,
      scopeType: ur.scopeType,
      scopeId: ur.scopeId,
    })),
    mandates: mandates.map((m: (typeof mandates)[number]) => ({
      fonctionCode: m.fonction.code,
      scopeType: m.scopeType,
      scopeId: m.scopeId,
    })),
  };
}

/** Session de secours : rôles CHEF réduits à CHEF_TERRAIN, aucune fonction (mandat) prise en compte. */
function restrictForMethod(payload: SessionPayload, method: AuthMethod | undefined): SessionPayload {
  if (method !== "RECOVERY") return payload;
  return { ...payload, roles: recoveryRoles(payload.roles), mandates: [] };
}

// ----------------------------------------------------------------------------
// Jetons et cookies
// ----------------------------------------------------------------------------

function newSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

async function setCookie(name: string, token: string, expires: Date) {
  const store = await cookies();
  store.set(name, token, {
    httpOnly: true,
    secure: PRODUCTION,
    sameSite: "lax",
    path: "/",
    expires,
  });
}

// ----------------------------------------------------------------------------
// Ouverture
// ----------------------------------------------------------------------------

/** Ouvre une session applicative et renvoie son contenu (rôles), pour choisir la destination. */
export async function createSession(accountId: string, options: { method?: AuthMethod; recoveryExpiresAt?: Date } = {}): Promise<SessionPayload> {
  const recovery = options.method === "RECOVERY";
  if (recovery && !options.recoveryExpiresAt) throw new Error("RECOVERY_EXPIRY_REQUIRED");
  const payload = restrictForMethod(await buildSessionPayload(accountId), options.method);
  const { idleMs, absoluteMs } = sessionLifetimes(payload.roles);
  const now = Date.now();
  const token = newSessionToken();
  // Accès de secours : 4 h fixes, sans dépasser la validité du code.
  const absoluteExpiresAt = recovery ? recoverySessionExpiry(now, options.recoveryExpiresAt!) : new Date(now + absoluteMs);
  const session = await prisma.session.create({
    data: {
      tokenHash: hashSessionToken(token),
      accountId,
      kind: "STANDARD",
      method: options.method ?? "PASSWORD",
      sessionVersion: payload.sessionVersion,
      expiresAt: recovery ? absoluteExpiresAt : new Date(now + idleMs),
      absoluteExpiresAt,
      device: describeDevice((await headers()).get("user-agent")),
    },
    select: { id: true, method: true, device: true },
  });
  await prisma.auditLog.create({ data: { accountId, action: "LOGIN_SUCCEEDED", entityType: "SESSION", entityId: session.id, after: { method: session.method }, device: session.device } });
  await setCookie(SESSION_COOKIE, token, absoluteExpiresAt);
  // Une session de changement de secret éventuelle n'a plus lieu d'être.
  (await cookies()).delete(PASSWORD_CHANGE_COOKIE);
  return { ...payload, sessionId: session.id, authMethod: session.method };
}

/** Session courte et restreinte, utilisée seulement pour remplacer un secret initial. */
export async function createPasswordChangeSession(accountId: string): Promise<void> {
  const account = await prisma.account.findUniqueOrThrow({ where: { id: accountId }, select: { sessionVersion: true } });
  const token = newSessionToken();
  const expiresAt = new Date(Date.now() + PASSWORD_CHANGE_MS);
  await prisma.session.create({
    data: {
      tokenHash: hashSessionToken(token),
      accountId,
      kind: "PASSWORD_CHANGE",
      method: "PASSWORD",
      sessionVersion: account.sessionVersion,
      expiresAt,
      absoluteExpiresAt: expiresAt,
      device: describeDevice((await headers()).get("user-agent")),
    },
  });
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  await setCookie(PASSWORD_CHANGE_COOKIE, token, expiresAt);
}

// ----------------------------------------------------------------------------
// Lecture
// ----------------------------------------------------------------------------

async function findValidSession(cookieName: string, kind: SessionKindName) {
  return findValidSessionByToken((await cookies()).get(cookieName)?.value, kind);
}

/** Session applicative courante, ou null (absente, expirée, révoquée, compte inactif). */
export async function getSession(): Promise<SessionPayload | null> {
  const session = await findValidSession(SESSION_COOKIE, "STANDARD");
  if (!session || session.account.passwordChangeRequired) return null;

  const payload = restrictForMethod(await buildSessionPayload(session.accountId), session.method);
  const now = Date.now();
  if (now - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
    const { idleMs } = sessionLifetimes(payload.roles);
    const expiresAt = new Date(Math.min(now + idleMs, session.absoluteExpiresAt.getTime()));
    // Écriture conditionnelle : sans effet si la session a été révoquée entre-temps.
    await prisma.session.updateMany({
      where: { id: session.id, revokedAt: null },
      data: { lastSeenAt: new Date(now), expiresAt },
    });
  }
  return { ...payload, sessionId: session.id, authMethod: session.method };
}

/** Session de changement de secret initial, ou null. */
export async function getPasswordChangeSession(): Promise<{ accountId: string; sessionVersion: number } | null> {
  const session = await findValidSession(PASSWORD_CHANGE_COOKIE, "PASSWORD_CHANGE");
  if (!session || !session.account.passwordChangeRequired) return null;
  return { accountId: session.accountId, sessionVersion: session.sessionVersion };
}

// ----------------------------------------------------------------------------
// Fermeture et révocation
// ----------------------------------------------------------------------------

/** Déconnexion : révoque la session courante en base et efface les cookies. */
export async function destroySession(): Promise<void> {
  const store = await cookies();
  const tokens = [store.get(SESSION_COOKIE)?.value, store.get(PASSWORD_CHANGE_COOKIE)?.value].filter((value): value is string => Boolean(value));
  if (tokens.length) {
    const open = await prisma.session.findMany({ where: { tokenHash: { in: tokens.map(hashSessionToken) }, revokedAt: null }, select: { id: true, accountId: true } });
    if (open.length) {
      await prisma.$transaction([
        prisma.session.updateMany({ where: { id: { in: open.map((item) => item.id) }, revokedAt: null }, data: { revokedAt: new Date(), revokedReason: "LOGOUT" } }),
        prisma.auditLog.createMany({ data: open.map((item) => ({ accountId: item.accountId, action: "LOGOUT", entityType: "SESSION", entityId: item.id })) }),
      ]);
    }
  }
  store.delete(SESSION_COOKIE);
  store.delete(PASSWORD_CHANGE_COOKIE);
}

/** Révoque toutes les sessions actives d'un compte, sauf éventuellement une. */
export async function revokeAccountSessions(accountId: string, reason: string, options: { exceptSessionId?: string } = {}): Promise<number> {
  const result = await prisma.session.updateMany({
    where: { accountId, revokedAt: null, ...(options.exceptSessionId ? { id: { not: options.exceptSessionId } } : {}) },
    data: { revokedAt: new Date(), revokedReason: reason },
  });
  return result.count;
}

/** Sessions actives d'un compte, pour « Mes appareils ». */
export async function listActiveSessions(accountId: string) {
  const now = new Date();
  return prisma.session.findMany({
    where: { accountId, kind: "STANDARD", revokedAt: null, expiresAt: { gt: now }, absoluteExpiresAt: { gt: now } },
    select: { id: true, method: true, device: true, createdAt: true, lastSeenAt: true },
    orderBy: { lastSeenAt: "desc" },
  });
}
