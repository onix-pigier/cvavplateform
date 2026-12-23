import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getAdminContext } from "@/lib/admin/context";
import { getDashboardAnalytics, getDashboardRecentAttendance, getDashboardUpcomingActivities, parsePeriod } from "@/lib/admin/portal-data";
import { adminHome } from "@/lib/admin/nav";
import { ScopedAdminDashboard } from "@/components/dashboard/ScopedAdminDashboard";
import { getNavCounts } from "@/components/dashboard/ScopedAdminShell";
import { listMyUnreadNotifications } from "@/modules/notifications/service";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage({ searchParams }: { searchParams: Promise<{ role?: string; scopeId?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const query = await searchParams;
  const context = await getAdminContext(session, query.role, query.scopeId);
  if (!context) redirect("/espace");
  if (context.assignment.roleCode === "CHEF_TERRAIN") redirect(adminHome(context.assignment));

  const [counts, analytics, upcoming, recentAttendance, notices] = await Promise.all([
    getNavCounts(context),
    getDashboardAnalytics(context, parsePeriod(new URLSearchParams())),
    getDashboardUpcomingActivities(context),
    context.assignment.roleCode === "CHEF" ? getDashboardRecentAttendance(context) : null,
    listMyUnreadNotifications(),
  ]);
  return <ScopedAdminDashboard context={context} counts={counts} analytics={analytics} upcoming={upcoming} recentAttendance={recentAttendance} notices={notices} />;
}
