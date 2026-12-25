import { redirect } from "next/navigation";
import Link from "next/link";
import { getSession } from "@/lib/auth";
import { getAdminContext } from "@/lib/admin/context";
import { adminHref, currentPlace, exportHref } from "@/lib/admin/nav";
import { getDashboardAnalytics, parsePeriod } from "@/lib/admin/portal-data";
import { plural } from "@/lib/portal/directory";
import { Notice, PageHeader, Panel } from "@/components/admin/AdminUi";
import { deaneryLabel } from "@/components/admin/format";
import { ExportLink } from "@/components/admin/ExportLink";
import { PeriodForm } from "@/components/admin/PeriodForm";
import { textLinkClass } from "@/components/portal/form-styles";
import { AdminAnalyticsSection } from "@/components/dashboard/AdminAnalyticsSection";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";

export const dynamic = "force-dynamic";

export default async function AdminStatisticsPage({ searchParams }: { searchParams: Promise<{ role?: string; scopeId?: string; period?: string; from?: string; to?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const query = await searchParams;
  const context = await getAdminContext(session, query.role, query.scopeId);
  if (!context) redirect("/espace");
  const { assignment } = context;
  const period = parsePeriod(new URLSearchParams(Object.entries(query).filter((entry): entry is [string, string] => typeof entry[1] === "string")));
  const analytics = await getDashboardAnalytics(context, period);
  const iso = (date: Date) => date.toISOString().slice(0, 10);
  const maxMembers = Math.max(1, ...(analytics?.deaneryBreakdown ?? []).map((item) => item.members));

  return (
    <ScopedAdminShell context={context}>
      <PageHeader title="Statistiques" intro={`${currentPlace(context)}. Les chiffres viennent des membres, activités et appels enregistrés.`} action={analytics && <ExportLink href={exportHref(assignment, "statistiques", { period: query.period, from: query.from, to: query.to })} />} />
      {!analytics ? <Notice>Votre rôle ne donne pas accès aux statistiques.</Notice> : (
        <div className="grid gap-6">
          <Panel id="aujourdhui" title="Aujourd’hui">
            <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-3">
              {[
                { label: "Membres actifs", value: analytics.activeMembers, note: analytics.allMembers > analytics.activeMembers ? `${(analytics.allMembers - analytics.activeMembers).toLocaleString("fr-FR")} autres suspendus ou archivés` : null },
                { label: "Équipes", value: analytics.teams, note: null },
                { label: "Paroisses", value: analytics.activeParishes, note: null },
              ].map((item) => <div key={item.label} className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-marine-900/10 pb-3 sm:block sm:border-0 sm:pb-0"><dt className="text-[15px]">{item.label}</dt><dd className="text-[26px] font-extrabold tabular-nums leading-tight text-marine-950">{item.value.toLocaleString("fr-FR")}</dd>{item.note && <dd className="w-full text-[14px]">{item.note}</dd>}</div>)}
            </dl>
          </Panel>
          <PeriodForm key={`${period.value}-${iso(period.from)}`} assignment={assignment} value={period.value} from={iso(period.from)} to={iso(period.to)} />
          <AdminAnalyticsSection points={analytics.series} />
          {analytics.deaneryBreakdown.length > 1 && (
            <Panel id="par-doyenne" title="Membres par doyenné">
              <ul className="grid gap-4">{analytics.deaneryBreakdown.map((item) => (
                <li key={item.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 sm:grid-cols-[minmax(0,18rem)_minmax(0,1fr)_3rem]">
                  <span className="min-w-0 text-[15px]">{context.canReadOrganisation ? <Link href={adminHref(assignment, `/admin/organisation#doyenne-${item.id}`, { ouvert: item.id })} className={textLinkClass}>{deaneryLabel(item.name)}</Link> : <strong>{deaneryLabel(item.name)}</strong>}<span className="block text-[14px]">{plural(item.parishes, "paroisse")}</span></span>
                  <span className="text-right text-[17px] font-extrabold tabular-nums text-marine-950 sm:order-last">{item.members.toLocaleString("fr-FR")}<span className="sr-only"> membres</span></span>
                  <span aria-hidden="true" className="col-span-2 h-3 rounded-full bg-marine-900/10 sm:col-span-1"><span className="block h-full rounded-full bg-marine-900" style={{ width: `${(item.members / maxMembers) * 100}%` }} /></span>
                </li>
              ))}</ul>
            </Panel>
          )}
        </div>
      )}
    </ScopedAdminShell>
  );
}
