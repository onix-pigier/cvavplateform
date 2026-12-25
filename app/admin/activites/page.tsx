import { redirect } from "next/navigation";
import Link from "next/link";
import { getSession } from "@/lib/auth";
import { getAdminContext } from "@/lib/admin/context";
import { adminHref, exportHref } from "@/lib/admin/nav";
import { getActivityRegistry, getDashboardUpcomingActivities, parsePeriod } from "@/lib/admin/portal-data";
import { plural } from "@/lib/portal/directory";
import { EmptyState, Notice, PageHeader, Pagination, Panel, rowClass, rowListClass } from "@/components/admin/AdminUi";
import { callAction, formatDate, formatDayTime } from "@/components/admin/format";
import { ExportLink } from "@/components/admin/ExportLink";
import { PeriodForm } from "@/components/admin/PeriodForm";
import { secondaryButtonClass, textLinkClass, toolButtonClass } from "@/components/portal/form-styles";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";
import { StatusBadge, type BadgeTone } from "@/components/dashboard/StatusBadge";

export const dynamic = "force-dynamic";

type Badge = { label: string; tone: BadgeTone };
type RegistryActivity = NonNullable<Awaited<ReturnType<typeof getActivityRegistry>>>["items"][number];

function activityStatusBadge(activity: RegistryActivity, now: Date): Badge {
  if (activity.status === "COMPLETED") return { label: "Terminée", tone: "neutral" };
  if (activity.status === "ONGOING") return { label: "En cours", tone: "positive" };
  if (activity.status === "ARCHIVED") return { label: "Archivée", tone: "neutral" };
  return activity.endDate < now ? { label: "Date passée", tone: "neutral" } : { label: "Planifiée", tone: "info" };
}

/** Rien à signaler si aucune autorisation n'est demandée ou si elle est accordée. */
function authorizationBadge(activity: RegistryActivity): Badge | null {
  if (!activity.authorizationRequired || activity.authorizingRequest?.status === "APPROVED") return null;
  const latest = activity.authorizationRequests[0]?.status;
  if (latest === "REJECTED") return { label: "Autorisation refusée", tone: "danger" };
  return { label: latest ? "Autorisation en attente" : "Autorisation à demander", tone: "warning" };
}

export default async function AdminActivitiesPage({ searchParams }: { searchParams: Promise<{ role?: string; scopeId?: string; period?: string; from?: string; to?: string; page?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const query = await searchParams;
  const context = await getAdminContext(session, query.role, query.scopeId);
  if (!context) redirect("/espace");
  const { assignment } = context;
  const period = parsePeriod(new URLSearchParams(Object.entries(query).filter((entry): entry is [string, string] => typeof entry[1] === "string")));
  const page = Math.max(1, Number.parseInt(query.page ?? "1", 10) || 1);
  const now = new Date();
  const [result, allUpcoming] = await Promise.all([getActivityRegistry(context, period, page), getDashboardUpcomingActivities(context, now, 20)]);
  // La liste par période s'arrête aujourd'hui : ce qui vient ensuite est présenté avant elle, sans doublon.
  const upcoming = allUpcoming.filter((activity) => activity.startDate > period.to || activity.startDate < period.from);
  const activityHref = (id: string) => adminHref(assignment, `/admin/activites/${id}`);
  const rows = (result?.items ?? []).map((activity) => ({ activity, badges: [activityStatusBadge(activity, now), authorizationBadge(activity)].filter((badge): badge is Badge => badge !== null) }));
  const iso = (date: Date) => date.toISOString().slice(0, 10);

  return (
    <ScopedAdminShell context={context}>
      <PageHeader title="Activités et appel" intro="Ouvrez une activité pour inscrire les participants ou faire l’appel." action={context.canCreateActivity && <Link href={adminHref(assignment, "/admin/activites/nouvelle")} className={toolButtonClass}>Planifier une activité</Link>} />
      {!result ? <Notice>Votre rôle ne donne pas accès aux activités.</Notice> : (
        <div className="grid gap-6">
          {page === 1 && (
            <Panel flush id="activites-a-venir" title="À venir" shape="d">
              {upcoming.length ? <ul className={rowListClass}>{upcoming.map((activity) => { const call = callAction(activity); return (
                <li key={activity.id} className={`${rowClass} flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between`}>
                  <div className="min-w-0"><p className="text-[17px] font-bold leading-snug text-marine-950">{activity.name}</p><p className="mt-0.5 text-[15px] leading-6">{activity.activityType.name}, {formatDayTime(activity.startDate)}{activity.location ? ` · ${activity.location}` : ""}{!activity.authorized && " · Pas encore autorisée"}</p></div>
                  <Link href={activityHref(activity.id)} className={`shrink-0 self-start sm:self-center ${call.now ? toolButtonClass : secondaryButtonClass}`}>{call.label}<span className="sr-only"> : {activity.name}</span></Link>
                </li>
              ); })}</ul> : <EmptyState title="Aucune activité après aujourd’hui">{context.canCreateActivity ? "Planifiez la prochaine réunion ou sortie." : "Les activités planifiées s’afficheront ici."}</EmptyState>}
            </Panel>
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between"><PeriodForm key={`${period.value}-${iso(period.from)}`} assignment={assignment} value={period.value} from={iso(period.from)} to={iso(period.to)} />{result.total > 0 && <ExportLink href={exportHref(assignment, "activites", { period: query.period, from: query.from, to: query.to })} />}</div>

          <Panel flush id="activites-periode" title={period.value === "custom" ? `Du ${formatDate(period.from)} au ${formatDate(period.to)}` : period.label} intro={`${result.total.toLocaleString("fr-FR")} ${result.total > 1 ? "activités" : "activité"}, la plus récente en premier.`}>
            {rows.length ? <>
              <ul className={`${rowListClass} lg:hidden`}>{rows.map(({ activity, badges }) => (
                <li key={activity.id} className={rowClass}>
                  <Link href={activityHref(activity.id)} className={`inline-flex min-h-11 items-center text-[17px] leading-snug ${textLinkClass}`}>{activity.name}</Link>
                  <p className="text-[15px] leading-6">{activity.activityType.name}, le {formatDate(activity.startDate)}{activity.location ? ` · ${activity.location}` : ""}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">{badges.map((badge) => <StatusBadge key={badge.label} tone={badge.tone}>{badge.label}</StatusBadge>)}<span className="text-[15px] tabular-nums">{plural(activity._count.presences, "pointé")}</span></div>
                </li>
              ))}</ul>
              <table className="hidden w-full border-t border-marine-900/10 text-left text-[15px] lg:table">
                <thead><tr className="text-[14px] text-marine-700"><th className="py-3 pl-7 pr-4 font-medium">Activité</th><th className="px-4 py-3 font-medium">Date et lieu</th><th className="px-4 py-3 font-medium">État</th><th className="py-3 pl-4 pr-7 text-right font-medium">Pointés</th></tr></thead>
                <tbody className="divide-y divide-marine-900/10 border-t border-marine-900/10">{rows.map(({ activity, badges }) => (
                  <tr key={activity.id} className="align-top hover:bg-sable-100">
                    <td className="py-4 pl-7 pr-4"><Link href={activityHref(activity.id)} className={textLinkClass}>{activity.name}</Link><span className="mt-0.5 block">{activity.activityType.name}</span></td>
                    <td className="px-4 py-4">{formatDate(activity.startDate)}<span className="mt-0.5 block">{activity.location ?? "Lieu non renseigné"}</span></td>
                    <td className="px-4 py-4"><span className="flex flex-col items-start gap-1.5">{badges.map((badge) => <StatusBadge key={badge.label} tone={badge.tone}>{badge.label}</StatusBadge>)}</span></td>
                    <td className="py-4 pl-4 pr-7 text-right font-bold tabular-nums text-marine-950">{activity._count.presences}</td>
                  </tr>
                ))}</tbody>
              </table>
            </> : <EmptyState title="Aucune activité sur cette période">Choisissez une période plus longue.</EmptyState>}
            <Pagination page={page} pageCount={result.pageCount} href={(target) => adminHref(assignment, "/admin/activites", { period: period.value, from: query.from, to: query.to, page: target })} />
          </Panel>
        </div>
      )}
    </ScopedAdminShell>
  );
}
