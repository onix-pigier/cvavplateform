import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getAdminContext } from "@/lib/admin/context";
import { scopeLabel } from "@/lib/admin/territory";
import { getActivityRegistry, getDashboardAnalytics, parsePeriod } from "@/lib/admin/portal-data";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";
import { AdminAnalyticsSection } from "@/components/dashboard/AdminAnalyticsSection";
import Link from "next/link";
import type { Route } from "next";
import { authorize } from "@/lib/rbac/authorize";
import { StatusBadge, type BadgeTone } from "@/components/dashboard/StatusBadge";

export const dynamic = "force-dynamic";

type Badge = { label: string; tone: BadgeTone };
type RegistryActivity = NonNullable<Awaited<ReturnType<typeof getActivityRegistry>>>["items"][number];

function activityStatusBadge(status: string): Badge {
  if (status === "COMPLETED") return { label: "Terminée", tone: "neutral" };
  if (status === "ONGOING") return { label: "En cours", tone: "positive" };
  if (status === "ARCHIVED") return { label: "Archivée", tone: "neutral" };
  return { label: "Planifiée", tone: "info" };
}

function authorizationBadge(activity: { authorizationRequired: boolean; authorizingRequest: { status: string } | null; authorizationRequests: Array<{ status: string }> }): Badge {
  if (!activity.authorizationRequired) return { label: "Non requise", tone: "neutral" };
  if (activity.authorizingRequest?.status === "APPROVED") return { label: "Accordée", tone: "positive" };
  const latest = activity.authorizationRequests[0]?.status;
  if (latest === "REJECTED") return { label: "Refusée", tone: "danger" };
  return latest ? { label: "En attente", tone: "warning" } : { label: "À demander", tone: "warning" };
}

/** Valeurs d'affichage d'une activité, partagées par la carte mobile et la ligne de table. */
function activityView(activity: RegistryActivity, roleQuery: string) {
  const presences = activity._count.presences;
  return {
    href: `/admin/activites/${activity.id}?${roleQuery}` as Route,
    status: activityStatusBadge(activity.status),
    authorization: authorizationBadge(activity),
    presenceLabel: `${presences} pointé${presences === 1 ? "" : "s"}`,
    location: activity.location ?? "Lieu non renseigné",
  };
}

export default async function AdminActivitiesPage({ searchParams }: { searchParams: Promise<{ role?: string; scopeId?: string; period?: string; from?: string; to?: string; page?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const query = await searchParams;
  const context = await getAdminContext(session, query.role, query.scopeId);
  if (!context) redirect("/espace");
  const period = parsePeriod(new URLSearchParams(Object.entries(query).filter((entry): entry is [string, string] => typeof entry[1] === "string")));
  const page = Math.max(1, Number.parseInt(query.page ?? "1", 10) || 1);
  const [result, analytics] = await Promise.all([getActivityRegistry(context, period, page), getDashboardAnalytics(context, period)]);
  const canCreateActivity = context.assignment.scopeId ? (await authorize({ resourceCode: "ACTIVITE", actionCode: "CREATE", targetScopeType: context.assignment.scopeType, targetScopeId: context.assignment.scopeId })).allowed : false;
  const roleQuery = `role=${encodeURIComponent(context.assignment.roleCode)}&scopeId=${encodeURIComponent(context.assignment.scopeId ?? "")}`;
  const periodQuery = `period=${period.value}${query.from ? `&from=${encodeURIComponent(query.from)}` : ""}${query.to ? `&to=${encodeURIComponent(query.to)}` : ""}`;
  const nextUrl = `/admin/activites?${roleQuery}&${periodQuery}&page=${page + 1}`;
  const rows = (result?.items ?? []).map((activity) => ({ activity, view: activityView(activity, roleQuery) }));
  const previousUrl = `/admin/activites?${roleQuery}&${periodQuery}&page=${Math.max(1, page - 1)}`;
  return <ScopedAdminShell roleCode={context.assignment.roleCode} roleLabel={context.roleLabel} scopeLabel={scopeLabel(context.assignment.scopeType)} userName={context.userName} scopeId={context.assignment.scopeId} canCreateMilitants={context.canCreateMilitants} canReviewPreRegistrations={context.canReviewPreRegistrations} canReadOrganisation={context.canReadOrganisation} canReadPeople={context.canReadPeople} canReadActivities={context.canReadActivities} canReadRequests={context.canReadRequests} canReadAudit={context.canReadAudit}>
    <div className="mx-auto max-w-[1500px]"><header className="border-b border-outline-variant pb-5"><p className="text-xs font-semibold uppercase tracking-[0.15em] text-secondary">Vie du mouvement · {scopeLabel(context.assignment.scopeType)}</p><h1 className="mt-2 font-display-lg text-display-lg text-primary">Activités et présences</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-on-surface-variant">Consultation des activités déclarées dans votre périmètre. Les présences indiquées correspondent aux saisies disponibles.</p></header>
      {!result ? <p className="mt-6 rounded-2xl border border-error/30 bg-error-container/40 p-5 text-sm text-on-error-container">Vous n’avez pas l’autorisation de consulter ces activités.</p> : <>{analytics && <AdminAnalyticsSection period={period} points={analytics.monthly} roleCode={context.assignment.roleCode} scopeId={context.assignment.scopeId} />}
        <section className="mt-7 overflow-hidden rounded-2xl border border-outline-variant bg-surface-container-lowest"><div className="flex flex-wrap items-end justify-between gap-3 border-b border-outline-variant p-5"><div><h2 id="registre-activites" className="font-title-lg text-title-lg text-primary">Registre des activités</h2><p className="mt-1 text-sm text-on-surface-variant">{result.total.toLocaleString("fr-FR")} activité{result.total === 1 ? "" : "s"} · {period.label}</p></div>{canCreateActivity && <Link href={`/admin/activites/nouvelle?${roleQuery}` as Route} className="inline-flex min-h-11 items-center justify-center rounded-full bg-primary px-5 text-sm font-semibold text-on-primary hover:bg-primary/90">Planifier une activité</Link>}</div>
        {result.items.length ? <>
          <ul className="divide-y divide-outline-variant lg:hidden">{rows.map(({ activity, view }) => <li key={activity.id} className="p-5">
            <Link href={view.href} className="block text-balance font-semibold text-primary hover:underline">{activity.name}</Link>
            <p className="mt-1 text-sm text-on-surface-variant">{activity.activityType.name} · {activity.startDate.toLocaleDateString("fr-FR")}</p>
            <p className="mt-0.5 text-sm text-on-surface-variant">{view.location}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2"><StatusBadge tone={view.status.tone}>{view.status.label}</StatusBadge><StatusBadge tone={view.authorization.tone}>Autorisation : {view.authorization.label}</StatusBadge></div>
            <p className="mt-3 text-sm tabular-nums text-on-surface-variant">{view.presenceLabel}</p>
          </li>)}</ul>
          <div className="hidden overflow-x-auto lg:block" role="region" aria-labelledby="registre-activites" tabIndex={0}><table className="w-full min-w-[880px] text-left text-sm"><thead className="bg-surface-container-low text-xs uppercase tracking-wide text-on-surface-variant"><tr><th className="px-5 py-3">Activité</th><th className="px-5 py-3">Type</th><th className="px-5 py-3">Date</th><th className="px-5 py-3">Lieu</th><th className="px-5 py-3">Statut</th><th className="px-5 py-3">Autorisation</th><th className="px-5 py-3">Pointage</th></tr></thead><tbody className="divide-y divide-outline-variant">{rows.map(({ activity, view }) => <tr key={activity.id}><td className="px-5 py-4"><Link href={view.href} className="font-semibold text-primary hover:underline">{activity.name}</Link></td><td className="px-5 py-4">{activity.activityType.name}</td><td className="px-5 py-4 tabular-nums">{activity.startDate.toLocaleDateString("fr-FR")}</td><td className="px-5 py-4">{view.location}</td><td className="px-5 py-4"><StatusBadge tone={view.status.tone}>{view.status.label}</StatusBadge></td><td className="px-5 py-4"><StatusBadge tone={view.authorization.tone}>{view.authorization.label}</StatusBadge></td><td className="px-5 py-4 tabular-nums"><Link href={view.href} className="font-medium text-primary hover:underline">{view.presenceLabel} · ouvrir</Link></td></tr>)}</tbody></table></div>
        </> : <div className="p-8"><h3 className="font-semibold text-primary">Aucune activité sur cette période</h3><p className="mt-2 text-sm text-on-surface-variant">Aucune activité n’a été enregistrée dans le périmètre sélectionné.</p>{canCreateActivity && <Link href={`/admin/activites/nouvelle?${roleQuery}` as Route} className="mt-4 inline-flex min-h-11 items-center rounded-full bg-primary px-5 text-sm font-semibold text-on-primary">Planifier la première activité</Link>}</div>}
        <footer className="flex justify-between gap-3 border-t border-outline-variant p-4 text-sm">{page > 1 ? <a href={previousUrl} className="rounded-full border border-outline px-4 py-2 font-medium text-primary">Précédent</a> : <span />}{result.page < result.pageCount && <a href={nextUrl} className="rounded-full border border-outline px-4 py-2 font-medium text-primary">Suivant</a>}</footer></section></>}
    </div>
  </ScopedAdminShell>;
}
