import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getSession } from "@/lib/auth";
import { getAdminContext } from "@/lib/admin/context";
import { scopeLabel } from "@/lib/admin/territory";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";
import { ActivityRosterManager } from "@/components/dashboard/ActivityRosterManager";
import { AttendanceSheet } from "@/components/dashboard/AttendanceSheet";
import { ActivityAuthorizationResubmission } from "@/components/dashboard/ActivityAuthorizationResubmission";
import { getActivityRoster, listActivityPresences, ActivitiesForbiddenError, ActivitiesValidationError } from "@/modules/activities/service";

export const dynamic = "force-dynamic";

const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long" });
const timeFormat = new Intl.DateTimeFormat("fr-FR", { timeStyle: "short" });

/** « 20 décembre 2026 · 09:00 – 11:00 », ou deux dates complètes si l'activité dure plusieurs jours. */
function formatActivityPeriod(start: Date, end: Date) {
  const startDay = dateFormat.format(start);
  const endDay = dateFormat.format(end);
  if (startDay === endDay) return `${startDay} · ${timeFormat.format(start)} – ${timeFormat.format(end)}`;
  return `${startDay} · ${timeFormat.format(start)} – ${endDay} · ${timeFormat.format(end)}`;
}

export default async function ActivityAttendancePage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ role?: string; scopeId?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const context = await getAdminContext(session, query.role, query.scopeId);
  if (!context) redirect("/espace");
  let roster;
  try {
    roster = await getActivityRoster(id);
  } catch (error) {
    if (error instanceof ActivitiesForbiddenError || error instanceof ActivitiesValidationError) notFound();
    throw error;
  }
  const showAttendance = roster.activity.rosterStatus === "FROZEN"
    || roster.activity.rosterStatus === "CLOSED"
    || (roster.activity.rosterStatus === null && roster.activity.rosterMode === null);
  const attendance = showAttendance ? await listActivityPresences(id) : null;
  const returnTo = `role=${encodeURIComponent(context.assignment.roleCode)}&scopeId=${encodeURIComponent(context.assignment.scopeId ?? "")}`;
  const period = formatActivityPeriod(roster.activity.startDate, roster.activity.endDate);

  return <ScopedAdminShell roleCode={context.assignment.roleCode} roleLabel={context.roleLabel} scopeLabel={scopeLabel(context.assignment.scopeType)} userName={context.userName} scopeId={context.assignment.scopeId} canCreateMilitants={context.canCreateMilitants} canReviewPreRegistrations={context.canReviewPreRegistrations} canReadOrganisation={context.canReadOrganisation} canReadPeople={context.canReadPeople} canReadActivities={context.canReadActivities} canReadRequests={context.canReadRequests} canReadAudit={context.canReadAudit}>
    <div className="mx-auto max-w-5xl"><Link href={`/admin/activites?${returnTo}`} className="text-sm font-semibold text-primary hover:underline">← Registre des activités</Link>
      <header className="mt-5 rounded-3xl bg-primary p-6 text-on-primary sm:p-8"><p className="text-xs font-semibold uppercase tracking-[0.15em] text-primary-fixed">{roster.activity.activityType.name} · {scopeLabel(roster.activity.scopeType)}</p><h1 className="mt-3 max-w-3xl text-balance font-display-lg text-display-lg-mobile sm:text-display-lg">{roster.activity.name}</h1><p className="mt-3 text-sm text-primary-fixed">{period}{roster.activity.location ? ` · ${roster.activity.location}` : ""}</p><p className="mt-1 text-sm text-primary-fixed">Périmètre : {scopeLabel(context.assignment.scopeType)}</p></header>
      {attendance ? <AttendanceSheet
        activityId={id}
        initialMembers={attendance.members}
        canRecord={attendance.canRecord}
        closed={attendance.activity.rosterStatus === "CLOSED"}
        expected={attendance.expected}
        legacyReadOnly={attendance.legacyReadOnly}
      /> : <ActivityRosterManager activity={roster.activity} authorizationPending={roster.authorizationPending} rosterUnavailable={Boolean("rosterUnavailable" in roster && roster.rosterUnavailable)} candidates={roster.candidates} participants={roster.participants} freezeOnly={session.authMethod === "RECOVERY"} />}
      {roster.activity.authorizationRequired && roster.activity.responsible?.id === session.personId && <ActivityAuthorizationResubmission activity={roster.activity} requests={roster.activity.authorizationRequests} />}
    </div>
  </ScopedAdminShell>;
}
