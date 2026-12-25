import type { Route } from "next";
import type { AdminContext } from "@/lib/admin/context";
import type { AdminNavCounts } from "@/lib/admin/nav-counts";
import type { AdminIconName } from "@/components/admin/AdminIcons";

export type AdminNavItem = { href: Route; path: string; label: string; icon: AdminIconName; count?: number };
export type AdminNavGroup = { title: string | null; items: AdminNavItem[] };
type Assignment = { roleCode: string; scopeId: string | null };

/** Lien interne du panel : garde le rôle et le lieu en cours, que chaque page relit dans l'adresse. */
export function adminHref({ roleCode, scopeId }: Assignment, path: string, params: Record<string, string | number | undefined> = {}): Route {
  const search = new URLSearchParams({ role: roleCode, scopeId: scopeId ?? "" });
  for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== "") search.set(key, String(value));
  const [pathname, hash] = path.split("#");
  return `${pathname}?${search}${hash ? `#${hash}` : ""}` as Route;
}

/** Fichier à télécharger, dans le même rôle et le même lieu que l'écran. */
export function exportHref({ roleCode, scopeId }: Assignment, kind: "membres" | "activites" | "statistiques" | "appel", params: Record<string, string | undefined> = {}): string {
  const search = new URLSearchParams({ role: roleCode, scopeId: scopeId ?? "" });
  for (const [key, value] of Object.entries(params)) if (value) search.set(key, value);
  return `/api/exports/${kind}?${search}`;
}

/** Page d'arrivée d'un rôle : l'accès de secours n'ouvre que les activités. */
export function adminHome(assignment: Assignment): Route {
  return adminHref(assignment, assignment.roleCode === "CHEF_TERRAIN" ? "/admin/activites" : "/admin/dashboard");
}

/** Nom du lieu géré : « Diocèse de Daloa », « Doyenné … », « Paroisse … ». */
export function currentPlace(context: AdminContext): string {
  const { roleCode, scopeId } = context.assignment;
  return context.assignments.find((item) => item.roleCode === roleCode && item.scopeId === scopeId)?.scopeName ?? "Diocèse de Daloa";
}

/** Pages du compte, les mêmes pour tout le monde : menu du panel, espace militant et onglets de /espace. */
export const accountPages = [
  { path: "/espace/profil", label: "Mon profil et ma photo", icon: "user" },
  { path: "/espace/mot-de-passe", label: "Mon mot de passe", icon: "lock" },
  { path: "/espace/appareils", label: "Mes appareils et Google", icon: "key" },
] as const satisfies readonly { path: Route; label: string; icon: AdminIconName }[];
const accountGroup: AdminNavGroup = { title: "Mon compte", items: accountPages.map((page) => ({ ...page, href: page.path })) };

/** Menu selon docs/PANEL_ADMIN.md, section 2. Les droits viennent de getAdminContext. */
export function adminNavigation(context: AdminContext, counts: AdminNavCounts): AdminNavGroup[] {
  const { assignment } = context;
  const { roleCode, scopeType } = assignment;
  const item = (path: string, label: string, icon: AdminIconName, count?: number): AdminNavItem => ({ href: adminHref(assignment, path), path, label, icon, count });
  const activities = item("/admin/activites", "Activités et appel", "calendar");
  if (roleCode === "CHEF_TERRAIN") return [{ title: null, items: [activities] }];

  const home: AdminNavGroup = { title: null, items: [item("/admin/dashboard", "Accueil", "home")] };
  const preRegistrations = item("/admin/pre-inscriptions", "Pré-inscriptions", "inbox", counts.preRegistrations);
  const requests = item("/admin/demandes", "Attestations et cérémonies", "stamp", counts.requests);
  if (roleCode === "CHEF") {
    return [home, { title: "Ma section", items: [
      ...(context.canReadActivities ? [activities] : []),
      ...(context.canReadPeople ? [item("/admin/personnes", "Mes membres", "people")] : []),
      ...(context.canReviewPreRegistrations ? [preRegistrations] : []),
      ...(context.canReadRequests ? [requests] : []),
    ] }, accountGroup];
  }
  return [
    home,
    { title: "Au quotidien", items: [
      ...(context.canReviewPreRegistrations ? [preRegistrations] : []),
      ...(context.canReadRequests ? [requests] : []),
      ...(roleCode === "SUPER_ADMIN" ? [item("/admin/messages", "Messages", "mail", counts.messages)] : []),
      ...(context.canReadActivities ? [activities] : []),
    ] },
    { title: "Le mouvement", items: [
      ...(context.canReadPeople ? [item("/admin/personnes", "Membres", "people")] : []),
      ...(context.canReadOrganisation ? [item("/admin/organisation", scopeType === "DIOCESE" || scopeType === "DOYENNE" ? "Doyennés et paroisses" : "Ma paroisse", "church")] : []),
      ...(context.canEditPublicPage ? [item("/admin/page-publique", "Ma page publique", "globe")] : []),
    ] },
    { title: "Suivi et accès", items: [
      ...(["SUPER_ADMIN", "ADMIN_DOYENNE", "ADMIN_PAROISSE"].includes(roleCode) ? [item("/admin/acces", "Comptes et accès", "key")] : []),
      ...(["SUPER_ADMIN", "ADMIN_PAROISSE"].includes(roleCode) ? [item("/admin/access-requests", "Mots de passe oubliés", "lock", counts.forgottenPasswords)] : []),
      ...(context.canReadPeople || context.canReadActivities ? [item("/admin/statistiques", "Statistiques", "chart")] : []),
      ...(context.canReadAudit ? [item("/admin/audit", "Journal des actions", "journal")] : []),
    ] },
    accountGroup,
  ].filter((group) => group.items.length);
}
