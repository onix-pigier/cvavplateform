import { createHash } from "node:crypto";

// Règles pures des sessions (sans accès à la base ni aux cookies), testées
// unitairement. Utilisées par lib/auth.ts.

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Encadrement : 12 h d'inactivité, 7 jours au plus. Militants : 7 jours d'inactivité, 30 jours au plus. */
export const STAFF_IDLE_MS = 12 * HOUR;
export const STAFF_ABSOLUTE_MS = 7 * DAY;
export const MEMBER_IDLE_MS = 7 * DAY;
export const MEMBER_ABSOLUTE_MS = 30 * DAY;
export const PASSWORD_CHANGE_MS = 15 * MINUTE;
/** lastSeenAt n'est réécrit qu'au-delà de cet intervalle, pour limiter les écritures. */
export const TOUCH_INTERVAL_MS = 5 * MINUTE;

const MEMBER_ONLY_ROLES = new Set(["MILITANT", "PARRAIN_MARRAINE"]);

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Résumé lisible du navigateur, sans identifiant ni IP. */
export function describeDevice(userAgent: string | null): string | null {
  if (!userAgent) return null;
  const browser = /Edg\//.test(userAgent) ? "Edge"
    : /OPR\/|Opera/.test(userAgent) ? "Opera"
    : /SamsungBrowser/.test(userAgent) ? "Samsung Internet"
    : /Chrome\//.test(userAgent) ? "Chrome"
    : /Firefox\//.test(userAgent) ? "Firefox"
    : /Safari\//.test(userAgent) ? "Safari"
    : "Navigateur";
  const system = /Android/.test(userAgent) ? "Android"
    : /iPhone|iPad|iPod/.test(userAgent) ? "iOS"
    : /Windows/.test(userAgent) ? "Windows"
    : /Mac OS X/.test(userAgent) ? "macOS"
    : /Linux/.test(userAgent) ? "Linux"
    : null;
  return system ? `${browser} sur ${system}` : browser;
}

export function sessionLifetimes(roles: { roleCode: string }[]) {
  const memberOnly = roles.length > 0 && roles.every((role) => MEMBER_ONLY_ROLES.has(role.roleCode));
  return memberOnly
    ? { idleMs: MEMBER_IDLE_MS, absoluteMs: MEMBER_ABSOLUTE_MS }
    : { idleMs: STAFF_IDLE_MS, absoluteMs: STAFF_ABSOLUTE_MS };
}

