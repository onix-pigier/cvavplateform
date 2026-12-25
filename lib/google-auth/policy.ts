// Règles pures de la connexion Google (sans base ni réseau), testées unitairement.
// Référence : docs/CADRAGE_V1.md, section 4.

export const GOOGLE_PROVIDER = "google";
export const GOOGLE_ISSUERS = ["https://accounts.google.com", "accounts.google.com"] as const;
export const INVITATION_TTL_MS = 72 * 60 * 60 * 1000;
export const OAUTH_COOKIE_TTL_S = 10 * 60;

/** Rôles d'encadrement : Google obligatoire dès que le compte est lié (ou quand le diocèse l'impose). */
export const STAFF_ROLES = new Set([
  "SUPER_ADMIN",
  "ADMIN_DOYENNE",
  "ADMIN_PAROISSE",
  "AUMONIER_DIOCESE",
  "AUMONIER_DOYENNE",
  "AUMONIER_PAROISSE",
]);

/** Qui peut nommer et inviter qui (cadrage, « Qui nomme qui »). Jamais soi-même, jamais un niveau égal ou supérieur. */
export const INVITABLE_ROLES: Record<string, readonly string[]> = {
  SUPER_ADMIN: ["ADMIN_DOYENNE", "ADMIN_PAROISSE", "CHEF", "AUMONIER_DIOCESE", "AUMONIER_DOYENNE", "AUMONIER_PAROISSE"],
  ADMIN_DOYENNE: ["ADMIN_PAROISSE", "AUMONIER_PAROISSE"],
  ADMIN_PAROISSE: ["CHEF"],
};

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function emailDomain(email: string): string | null {
  const at = email.lastIndexOf("@");
  return at > 0 && at < email.length - 1 ? normalizeEmail(email.slice(at + 1)) : null;
}

/** Domaines saisis par l'administrateur (un par ligne ; espaces, virgules et « @ » tolérés). null : saisie invalide. */
export function parseDomains(raw: string): string[] | null {
  const domains = [...new Set(raw.toLowerCase().split(/[\s,;]+/).map((item) => item.replace(/^@/, "")).filter(Boolean))];
  const valid = domains.length <= 20 && domains.every((item) => item.length <= 253 && /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(item));
  return valid ? domains : null;
}

export function isStaff(roles: { roleCode: string }[]): boolean {
  return roles.some((role) => STAFF_ROLES.has(role.roleCode));
}

/** Rôles qu'un compte portant `inviterRoleCode` peut inviter. */
export function invitableRolesFor(inviterRoleCode: string): readonly string[] {
  return INVITABLE_ROLES[inviterRoleCode] ?? [];
}

/** Niveau attendu du rôle qui nomme : une affectation incohérente ne donne aucune autorité. */
export const INVITER_SCOPES: Record<string, string> = { SUPER_ADMIN: "DIOCESE", ADMIN_DOYENNE: "DOYENNE", ADMIN_PAROISSE: "PAROISSE" };

/** Rôles attribuables par une affectation précise. */
export function assignableRolesFor(assignment: { roleCode: string; scopeType: string; scopeId: string | null }): string[] {
  return INVITER_SCOPES[assignment.roleCode] === assignment.scopeType && assignment.scopeId ? [...invitableRolesFor(assignment.roleCode)] : [];
}

/** Rôles sans pouvoir d'encadrement : ils n'empêchent jamais une invitation. */
const NON_STAFF_ROLES = new Set(["MILITANT", "PARRAIN_MARRAINE"]);

/**
 * Lier un compte Google donne accès à TOUS les rôles du compte. L'invitant doit
 * donc être au-dessus de chacun d'eux, pas seulement de celui qu'il invite.
 */
export function outranksRole(inviterRoleCode: string, roleCode: string): boolean {
  if (NON_STAFF_ROLES.has(roleCode)) return true;
  return invitableRolesFor(inviterRoleCode).some((code) => code === roleCode || outranksRole(code, roleCode));
}

/**
 * Restriction de domaine : ne s'applique que si des domaines sont configurés
 * ET que le compte porte l'un des rôles visés. CHEF n'est jamais visé.
 */
export function isGoogleDomainAllowed(
  email: string,
  roles: { roleCode: string }[],
  settings: { allowedGoogleDomains: string[]; googleDomainRoles: string[] } | null,
): boolean {
  if (!settings || settings.allowedGoogleDomains.length === 0) return true;
  const restricted = roles.some((role) => role.roleCode !== "CHEF" && settings.googleDomainRoles.includes(role.roleCode));
  if (!restricted) return true;
  const domain = emailDomain(email);
  return domain !== null && settings.allowedGoogleDomains.map(normalizeEmail).includes(domain);
}

/**
 * Le mot de passe est refusé à l'encadrement et aux chefs liés à Google. Le
 * réglage diocésain le refuse à tout l'encadrement, jamais aux chefs : un chef
 * sans Google garde son mot de passe ou son accès de secours.
 */
export function isPasswordLoginBlocked(roles: { roleCode: string }[], hasGoogleIdentity: boolean, staffPasswordLoginDisabled: boolean): boolean {
  const chef = roles.some((role) => role.roleCode === "CHEF");
  if (!isStaff(roles) && !chef) return false;
  if (hasGoogleIdentity) return true;
  return isStaff(roles) && staffPasswordLoginDisabled;
}

export interface GoogleClaims {
  iss?: unknown;
  aud?: unknown;
  exp?: unknown;
  sub?: unknown;
  email?: unknown;
  email_verified?: unknown;
  nonce?: unknown;
}

export type ClaimsCheck =
  | { ok: true; subject: string; email: string }
  | { ok: false; reason: "ISSUER" | "AUDIENCE" | "EXPIRED" | "NONCE" | "SUBJECT" | "EMAIL_NOT_VERIFIED" };

/** Contrôles applicatifs après vérification cryptographique de la signature (jose). */
export function checkGoogleClaims(claims: GoogleClaims, expected: { clientId: string; nonce: string; nowSeconds: number }): ClaimsCheck {
  if (typeof claims.iss !== "string" || !(GOOGLE_ISSUERS as readonly string[]).includes(claims.iss)) return { ok: false, reason: "ISSUER" };
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(expected.clientId)) return { ok: false, reason: "AUDIENCE" };
  if (typeof claims.exp !== "number" || claims.exp <= expected.nowSeconds) return { ok: false, reason: "EXPIRED" };
  if (typeof claims.nonce !== "string" || claims.nonce.length === 0 || claims.nonce !== expected.nonce) return { ok: false, reason: "NONCE" };
  if (typeof claims.sub !== "string" || claims.sub.length === 0) return { ok: false, reason: "SUBJECT" };
  if (claims.email_verified !== true || typeof claims.email !== "string") return { ok: false, reason: "EMAIL_NOT_VERIFIED" };
  return { ok: true, subject: claims.sub, email: normalizeEmail(claims.email) };
}

/** Messages affichés sur /login, sans révéler si un compte existe. */
export const GOOGLE_LOGIN_ERRORS: Record<string, string> = {
  "google-indisponible": "La connexion Google n'est pas configurée sur ce serveur. Utilisez votre identifiant ou contactez l'administrateur.",
  "google-refuse": "La connexion Google n'a pas abouti. Réessayez.",
  "google-inconnu": "Ce compte Google n'est lié à aucun compte CV-AV. Demandez une invitation à votre responsable.",
  "google-domaine": "Ce compte Google n'est pas autorisé pour votre fonction. Utilisez l'adresse demandée par le diocèse.",
  "invitation-invalide": "Cette invitation n'est plus valable (déjà utilisée, expirée ou annulée). Demandez-en une nouvelle.",
  "invitation-email": "L'adresse Google choisie ne correspond pas à l'invitation. Reprenez avec l'adresse indiquée par votre responsable.",
  "google-deja-lie": "Ce compte Google est déjà lié à un autre compte CV-AV.",
  "compte-inactif": "Ce compte n'est pas actif. Contactez votre administrateur.",
  "trop-de-tentatives": "Trop de tentatives. Réessayez dans quelques minutes.",
};
