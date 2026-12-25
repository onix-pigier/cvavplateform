import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getAdminContext } from "@/lib/admin/context";
import { adminHref, exportHref } from "@/lib/admin/nav";
import { getScopeName } from "@/lib/admin/territory";
import { Fact, PageHeader } from "@/components/admin/AdminUi";
import { ExportLink } from "@/components/admin/ExportLink";
import { formatPeriod } from "@/components/admin/format";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";
import { ActivityRosterManager } from "@/components/dashboard/ActivityRosterManager";
import { AttendanceSheet } from "@/components/dashboard/AttendanceSheet";
import { ActivityAuthorizationResubmission } from "@/components/dashboard/ActivityAuthorizationResubmission";
import { getActivityRoster, listActivityPresences, ActivitiesForbiddenError, ActivitiesValidationError } from "@/modules/activities/service";

export const dynamic = "force-dynamic";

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
  const { activity } = roster;
  const showAttendance = activity.rosterStatus === "FROZEN"
    || activity.rosterStatus === "CLOSED"
    || (activity.rosterStatus === null && activity.rosterMode === null);
  const [attendance, place] = await Promise.all([
    showAttendance ? listActivityPresences(id) : null,
    getScopeName(activity.scopeType, activity.scopeId),
  ]);

  return (
    <ScopedAdminShell context={context}>
      <div className="max-w-5xl">
        <PageHeader title={activity.name} back={{ href: adminHref(context.assignment, "/admin/activites"), label: "Activités et appel" }} action={attendance && attendance.members.length > 0 && session.authMethod !== "RECOVERY" && <ExportLink href={exportHref(context.assignment, "appel", { id })} label="Exporter la feuille d’appel" />}>
          <dl className="mt-5 grid gap-x-8 gap-y-3 border-t border-marine-900/15 pt-4 sm:grid-cols-2 lg:grid-cols-4">
            <Fact label="Type">{activity.activityType.name}</Fact>
            <Fact label="Quand">{formatPeriod(activity.startDate, activity.endDate)}</Fact>
            <Fact label="Lieu">{activity.location ?? "Non renseigné"}</Fact>
            <Fact label="Pour">{place}</Fact>
          </dl>
        </PageHeader>
        <div className="grid gap-6">
          {attendance ? <AttendanceSheet
            activityId={id}
            initialMembers={attendance.members}
            canRecord={attendance.canRecord}
            closed={attendance.activity.rosterStatus === "CLOSED"}
            expected={attendance.expected}
            legacyReadOnly={attendance.legacyReadOnly}
          /> : <ActivityRosterManager activity={activity} authorizationPending={roster.authorizationPending} authorizationRefused={activity.authorizationRequests[0]?.status === "REJECTED"} rosterUnavailable={Boolean("rosterUnavailable" in roster && roster.rosterUnavailable)} candidates={roster.candidates} participants={roster.participants} freezeOnly={session.authMethod === "RECOVERY"} />}
          {activity.authorizationRequired && activity.responsible?.id === session.personId && <ActivityAuthorizationResubmission activity={activity} requests={activity.authorizationRequests} />}
        </div>
      </div>
    </ScopedAdminShell>
  );
}
