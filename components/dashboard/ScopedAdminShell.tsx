import { cache, type ReactNode } from "react";
import { AdminFrame } from "@/components/dashboard/AdminFrame";
import type { AdminContext } from "@/lib/admin/context";
import { adminNavigation, currentPlace } from "@/lib/admin/nav";
import { getAdminNavCounts } from "@/lib/admin/nav-counts";

/** Compteurs lus une seule fois par requête, partagés par le menu et l'accueil. */
export const getNavCounts = cache(getAdminNavCounts);

/** Cadre commun du panel : seul ce qui s'affiche part vers le navigateur. */
export async function ScopedAdminShell({ context, query, children }: { context: AdminContext; query?: string; children: ReactNode }) {
  const { assignment: { roleCode, scopeId }, assignments, userName, roleLabel } = context;
  const groups = adminNavigation(context, await getNavCounts(context));
  return <AdminFrame query={query} frame={{ assignment: { roleCode, scopeId }, assignments, userName, roleLabel, place: currentPlace(context), groups }}>{children}</AdminFrame>;
}
