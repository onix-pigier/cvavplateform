import Link from "next/link";
import type { Route } from "next";
import { AdminIcon, type AdminIconName } from "@/components/admin/AdminIcons";
import { EmptyState, PageHeader, Panel, rowClass, rowListClass } from "@/components/admin/AdminUi";
import { callAction, formatDate, formatDayTime } from "@/components/admin/format";
import { ArrowIcon, CheckIcon } from "@/components/portal/PortalIcons";
import { secondaryButtonClass, textLinkClass, toolButtonClass } from "@/components/portal/form-styles";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";
import type { AdminContext } from "@/lib/admin/context";
import { adminHref, currentPlace } from "@/lib/admin/nav";
import { requestStatusToDecide, type AdminNavCounts } from "@/lib/admin/nav-counts";
import { markNotificationReadAction } from "@/app/admin/dashboard/actions";
import type { listMyUnreadNotifications } from "@/modules/notifications/service";
import type { getDashboardAnalytics, getDashboardRecentAttendance, getDashboardUpcomingActivities } from "@/lib/admin/portal-data";

type Props = {
  context: AdminContext;
  counts: AdminNavCounts;
  analytics: Awaited<ReturnType<typeof getDashboardAnalytics>>;
  upcoming: Awaited<ReturnType<typeof getDashboardUpcomingActivities>>;
  recentAttendance: Awaited<ReturnType<typeof getDashboardRecentAttendance>>;
  notices: Awaited<ReturnType<typeof listMyUnreadNotifications>>;
};

/** Accueil du panel : décisions, prochaines activités, actions courantes, chiffres (docs/PANEL_ADMIN.md, section 3). */
export function ScopedAdminDashboard({ context, counts, analytics, upcoming, recentAttendance, notices }: Props) {
  const { assignment } = context;
  const isChef = assignment.roleCode === "CHEF";
  const isDiocese = assignment.roleCode === "SUPER_ADMIN";
  const isParish = assignment.scopeType === "PAROISSE";
  const href = (path: string, params?: Record<string, string>) => adminHref(assignment, path, params);

  const decisions = [
    { count: counts.preRegistrations, one: "pré-inscription", many: "pré-inscriptions", detail: isChef ? "Proposez leur entrée dans la section" : "Vérifiez l’identité et la paroisse", href: href("/admin/pre-inscriptions") },
    { count: counts.requests, one: "demande à valider", many: "demandes à valider", detail: isDiocese ? "Attestations, cérémonies et autorisations d’activité" : "Autorisations d’activité", href: adminHref(assignment, "/admin/demandes", { status: requestStatusToDecide[assignment.roleCode] }) },
    { count: analytics?.pendingGradeProposals ?? 0, one: "proposition de grade", many: "propositions de grade", detail: "Envoyées par les responsables", href: href("/admin/propositions/grades") },
    { count: counts.forgottenPasswords, one: "mot de passe oublié", many: "mots de passe oubliés", detail: "Vérifiez la personne, puis donnez un nouveau mot de passe", href: href("/admin/access-requests") },
    { count: counts.messages, one: "message reçu", many: "messages reçus", detail: "Envoyés depuis le formulaire de contact du site", href: href("/admin/messages") },
  ].filter((item) => item.count > 0);

  const actions: { href: Route; label: string; icon: AdminIconName }[] = [
    ...(context.canRegisterMember ? [{ href: href("/admin/personnes/nouvelle"), label: "Inscrire un membre", icon: "user" as const }] : []),
    ...(isDiocese && context.assignableRoles.length ? [{ href: href("/admin/acces/nouveau"), label: "Créer un compte", icon: "key" as const }] : []),
    ...(isDiocese && context.canReadRequests ? [{ href: href("/admin/demandes"), label: "Demandes à valider", icon: "stamp" as const }] : []),
    ...(!isDiocese && context.canCreateActivity ? [{ href: href("/admin/activites/nouvelle"), label: "Planifier une activité", icon: "calendar" as const }] : []),
  ];

  const figures = [
    ...(analytics && context.canReadPeople ? [{ value: analytics.activeMembers, label: isChef ? "membres dans ma section" : "membres actifs", href: href("/admin/personnes", { membership: "ACTIVE" }) }] : []),
    ...(analytics && context.canReadOrganisation ? [isParish
      ? { value: analytics.teams, label: analytics.teams > 1 ? "équipes dans la paroisse" : "équipe dans la paroisse", href: href("/admin/organisation") }
      : { value: analytics.activeParishes, label: "paroisses", href: href("/admin/organisation") }] : []),
    ...(analytics && context.canReadActivities ? [{ value: analytics.activityCount, label: "activités sur 90 jours", href: href("/admin/activites") }] : []),
  ];

  return (
    <ScopedAdminShell context={context}>
      <PageHeader title={`Bonjour, ${context.userName}`} intro={`${context.roleLabel}, ${currentPlace(context)}.`} />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.65fr)_minmax(17rem,1fr)]">
        <div className="grid min-w-0 gap-6">
          {decisions.length ? (
            <section aria-labelledby="a-traiter" className="forme-d overflow-hidden bg-ciel-200 shadow-pose">
              <h2 id="a-traiter" className="px-5 pb-3 pt-5 text-[21px] font-extrabold leading-tight tracking-[-0.02em] text-marine-950 sm:px-7 sm:pt-6">À traiter</h2>
              <ul className="divide-y divide-marine-900/15 border-t border-marine-900/15">
                {decisions.map((item) => (
                  <li key={item.one}>
                    <Link href={item.href} className="flex min-h-16 items-center gap-4 px-5 py-4 transition-colors hover:bg-ciel-100 focus-visible:-outline-offset-4 sm:px-7">
                      <span className="min-w-12 text-center text-[30px] font-extrabold tabular-nums leading-none text-marine-950">{item.count}</span>
                      <span className="min-w-0 flex-1"><span className="block text-[17px] font-bold leading-tight text-marine-950">{item.count > 1 ? item.many : item.one}</span><span className="mt-0.5 block text-[15px] leading-snug">{item.detail}</span></span>
                      <ArrowIcon className="h-6 w-6 shrink-0" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <section aria-labelledby="a-traiter" className="forme-d flex items-center gap-4 bg-white/70 px-5 py-5 shadow-pose sm:px-7">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-feuille-700 text-sable-50"><CheckIcon /></span>
              <div><h2 id="a-traiter" className="text-[17px] font-bold text-marine-950">Rien n’attend votre décision</h2><p className="text-[15px] leading-6">Les nouvelles demandes s’afficheront ici.</p></div>
            </section>
          )}

          {notices.length > 0 && (
            <Panel flush title="Avis" id="avis">
              <ul className={rowListClass}>
                {notices.map((notice) => (
                  <li key={notice.id} className={`${rowClass} flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between`}>
                    <div className="min-w-0">
                      <p id={`avis-${notice.id}`} className="text-[17px] leading-snug text-marine-950">{notice.message}</p>
                      <p className="mt-0.5 text-[15px] leading-6"><time dateTime={notice.createdAt.toISOString()}>{formatDate(notice.createdAt)}</time>{notice.targetLink?.startsWith("/admin") && <> · <Link href={href(notice.targetLink)} className={textLinkClass}>Ouvrir</Link></>}</p>
                    </div>
                    <form action={markNotificationReadAction} className="shrink-0 self-start sm:self-center">
                      <input type="hidden" name="notificationId" value={notice.id} />
                      <button type="submit" aria-describedby={`avis-${notice.id}`} className={secondaryButtonClass}>C’est noté</button>
                    </form>
                  </li>
                ))}
              </ul>
            </Panel>
          )}

          {context.canReadActivities && (
            <Panel flush title="Prochaines activités" id="prochaines-activites" action={<Link href={href("/admin/activites")} className={`inline-flex min-h-11 items-center text-[15px] ${textLinkClass}`}>Toutes les activités</Link>}>
              {upcoming.length ? (
                <ul className={rowListClass}>
                  {upcoming.map((activity) => {
                    const call = callAction(activity);
                    return (
                      <li key={activity.id} className={`${rowClass} flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between`}>
                        <div className="min-w-0">
                          <p className="text-[17px] font-bold leading-snug text-marine-950">{activity.name}</p>
                          <p className="mt-0.5 text-[15px] leading-6"><time dateTime={activity.startDate.toISOString()} className="first-letter:uppercase">{formatDayTime(activity.startDate)}</time>{activity.location ? ` · ${activity.location}` : ""}{!activity.authorized && " · Pas encore autorisée"}</p>
                        </div>
                        <Link href={href(`/admin/activites/${activity.id}`)} className={`shrink-0 self-start sm:self-center ${call.now ? toolButtonClass : secondaryButtonClass}`}>{call.label}<span className="sr-only"> : {activity.name}</span></Link>
                      </li>
                    );
                  })}
                </ul>
              ) : <EmptyState title="Aucune activité à venir" action={context.canCreateActivity && <Link href={href("/admin/activites/nouvelle")} className={toolButtonClass}>Planifier une activité</Link>}>{context.canCreateActivity ? "Planifiez la prochaine réunion ou sortie : l’appel se fera ensuite depuis cette page." : "Les activités planifiées s’afficheront ici."}</EmptyState>}
              {recentAttendance && <p className="border-t border-marine-900/10 px-5 py-4 text-[15px] leading-6 sm:px-7">Dernier appel : <Link href={href(`/admin/activites/${recentAttendance.id}`)} className={textLinkClass}>{recentAttendance.name}</Link>, le {formatDate(recentAttendance.startDate)}. {recentAttendance.present} présent{recentAttendance.present > 1 ? "s" : ""} sur {recentAttendance._count.presences} pointé{recentAttendance._count.presences > 1 ? "s" : ""}.</p>}
            </Panel>
          )}
        </div>

        <div className="grid min-w-0 gap-6 md:grid-cols-2 xl:grid-cols-1">
          {actions.length > 0 && (
            <Panel title="Actions courantes" id="actions-courantes" shape="b">
              <ul className="grid gap-2">{actions.map((item, index) => <li key={item.label}><Link href={item.href} className={`w-full !justify-start ${index === 0 ? toolButtonClass : secondaryButtonClass}`}><AdminIcon name={item.icon} />{item.label}</Link></li>)}</ul>
            </Panel>
          )}
          {figures.length > 0 && (
            <Panel flush title="En chiffres" id="en-chiffres" shape="c">
              <ul className={rowListClass}>
                {figures.map((item) => (
                  <li key={item.label}><Link href={item.href} className="flex min-h-14 items-baseline gap-3 px-5 py-3 transition-colors hover:bg-sable-100 focus-visible:-outline-offset-4 sm:px-7"><span className="min-w-12 text-[21px] font-extrabold tabular-nums text-marine-950">{item.value.toLocaleString("fr-FR")}</span><span className="text-[15px] underline decoration-marine-900/30 underline-offset-4">{item.label}</span></Link></li>
                ))}
                {analytics && <li><Link href={href("/admin/statistiques")} className={`flex min-h-12 items-center px-5 text-[15px] focus-visible:-outline-offset-4 sm:px-7 ${textLinkClass}`}>Voir les statistiques</Link></li>}
              </ul>
            </Panel>
          )}
        </div>
      </div>
    </ScopedAdminShell>
  );
}
