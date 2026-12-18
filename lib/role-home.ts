// Destinations après authentification (connexion, premier mot de passe, /espace).
// Fonctions pures : partagées par les actions d'authentification et les tests unitaires.

const ADMIN_ROLE_CODES = new Set(["SUPER_ADMIN", "ADMIN_DOYENNE", "ADMIN_PAROISSE", "CHEF", "AUMONIER_DIOCESE", "AUMONIER_DOYENNE", "AUMONIER_PAROISSE"]);

/** Espace de travail d'un rôle donné (utilisé aussi par le sélecteur de /espace). */
export function roleDestination(roleCode: string, scopeId: string | null) {
  if (roleCode === "MILITANT") return "/militant/dashboard";
  if (roleCode === "PARRAIN_MARRAINE") return "/espace/profil";
  return `/admin/dashboard?role=${encodeURIComponent(roleCode)}&scopeId=${encodeURIComponent(scopeId ?? "")}`;
}

export function roleHomePath(roles: { roleCode: string; scopeId: string | null }[]) {
  // Plusieurs rôles : l'espace /espace laisse choisir le contexte.
  if (roles.length !== 1) return "/espace";
  const [role] = roles;
  if (role && (role.roleCode === "MILITANT" || ADMIN_ROLE_CODES.has(role.roleCode))) return roleDestination(role.roleCode, role.scopeId);
  return "/espace";
}

const NEXT_PATH_PREFIXES = ["/admin", "/militant", "/espace"];
const PARSE_BASE = "https://cvav.invalid";

/**
 * Valeur ?next= acceptable après connexion, ou null. La vérification porte sur
 * le chemin NORMALISÉ (`/.//x`, `/a/..//x`, `/%2e//x` deviennent `//x`) et
 * n'admet que les espaces internes connus.
 */
export function safeNextPath(raw: string | null | undefined): string | null {
  if (!raw || raw.includes("\\")) return null;
  let url: URL;
  try {
    url = new URL(raw, PARSE_BASE);
  } catch {
    return null;
  }
  const path = url.pathname;
  if (url.origin !== PARSE_BASE || path.startsWith("//") || path.includes("\\")) return null;
  if (!NEXT_PATH_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) return null;
  return `${path}${url.search}${url.hash}`;
}
