import { createHash, randomInt } from "node:crypto";

// Règles pures de l'accès de secours des chefs (sans base ni cookies), testées
// unitairement. Utilisées par lib/recovery-access.ts, lib/auth.ts et proxy.ts.

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Durée fixe d'une session ouverte par un code de secours (jamais prolongée). */
export const RECOVERY_SESSION_MS = 4 * HOUR;
/** Validité maximale d'un code, et valeur proposée par défaut. */
export const RECOVERY_MAX_DAYS = 30;
export const RECOVERY_DEFAULT_DAYS = 7;
/** La délivrance exige une connexion de moins de 15 minutes. */
export const RECOVERY_REAUTH_MS = 15 * MINUTE;
/** 5 essais par heure et par identifiant ; 20 par heure et par adresse IP. */
export const RECOVERY_WINDOW_MS = HOUR;
export const RECOVERY_LIMITS = { perUsername: 5, perIp: 20 } as const;
export const RECOVERY_REASON_MIN = 10;
export const RECOVERY_REASON_MAX = 300;

/** Rôle réduit qui remplace les rôles CHEF pendant une session de secours. */
export const RECOVERY_ROLE = "CHEF_TERRAIN";

// Sans 0/O, 1/I/L : lisible au téléphone et sur papier. 32 symboles × 12 = 60 bits.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 12;

/** Nouveau code, présenté en trois groupes de quatre (ABCD-EFGH-JKMN). */
export function generateRecoveryCode(): string {
  let raw = "";
  for (let index = 0; index < CODE_LENGTH; index += 1) raw += ALPHABET[randomInt(ALPHABET.length)];
  return raw.match(/.{4}/g)!.join("-");
}

/** Forme canonique d'une saisie : majuscules, sans espaces ni tirets. Null si elle ne peut pas être un code. */
export function normalizeRecoveryCode(input: string): string | null {
  const value = input.toUpperCase().replace(/[\s-]/g, "");
  if (value.length !== CODE_LENGTH) return null;
  for (const char of value) if (!ALPHABET.includes(char)) return null;
  return value;
}

export function hashRecoveryCode(normalized: string): string {
  return createHash("sha256").update(`cvav-recovery:${normalized}`).digest("hex");
}

/** Nombre de jours demandé, borné à 1..30. */
export function recoveryValidityDays(raw: unknown): number {
  const days = Math.trunc(Number(raw));
  if (!Number.isFinite(days) || days < 1) return RECOVERY_DEFAULT_DAYS;
  return Math.min(days, RECOVERY_MAX_DAYS);
}

/** Échéance d'une session de secours : 4 h, sans dépasser la fin de validité du code. */
export function recoverySessionExpiry(now: number, accessExpiresAt: Date): Date {
  return new Date(Math.min(now + RECOVERY_SESSION_MS, accessExpiresAt.getTime()));
}

/** Rôles d'une session de secours : chaque affectation CHEF devient CHEF_TERRAIN sur la même section ; le reste est retiré. */
export function recoveryRoles<T extends { roleCode: string; scopeType: string; scopeId: string | null }>(roles: T[]): T[] {
  return roles
    .filter((role) => role.roleCode === "CHEF" && role.scopeType === "SECTION" && role.scopeId)
    .map((role) => ({ ...role, roleCode: RECOVERY_ROLE }));
}

/** Chemins ouverts à une session de secours : les activités (liste, fiche, appel) et la déconnexion. */
export function isRecoveryPathAllowed(pathname: string): boolean {
  if (pathname === "/admin/activites/nouvelle") return false;
  return pathname === "/admin/activites"
    || pathname.startsWith("/admin/activites/")
    || pathname.startsWith("/api/activities");
}

/** La délivrance est-elle couverte par une authentification assez récente (et pas elle-même un accès de secours) ? */
export function isRecentAuthentication(session: { createdAt: Date; method: string }, now: number): boolean {
  return session.method !== "RECOVERY" && now - session.createdAt.getTime() <= RECOVERY_REAUTH_MS;
}

/**
 * Gel du roster en accès de secours : seulement le jour de l'activité, de 24 h
 * avant son début jusqu'à sa fin, pour ne pas bloquer l'appel sur le terrain.
 */
export const RECOVERY_FREEZE_LEAD_MS = 24 * HOUR;
export function isRecoveryFreezeWindow(activity: { startDate: Date; endDate: Date }, now: number): boolean {
  return now >= activity.startDate.getTime() - RECOVERY_FREEZE_LEAD_MS && now <= activity.endDate.getTime();
}
