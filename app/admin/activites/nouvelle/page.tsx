import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getAdminContext } from "@/lib/admin/context";
import { adminHref, currentPlace } from "@/lib/admin/nav";
import { prisma } from "@/lib/prisma";
import { Notice, PageHeader } from "@/components/admin/AdminUi";
import { ActivityCreateForm } from "@/components/dashboard/ActivityCreateForm";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";

export const dynamic = "force-dynamic";

export default async function NewActivityPage({ searchParams }: { searchParams: Promise<{ role?: string; scopeId?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const query = await searchParams;
  const context = await getAdminContext(session, query.role, query.scopeId);
  if (!context) redirect("/espace");
  const { scopeType, scopeId } = context.assignment;
  const allowed = context.canCreateActivity && Boolean(scopeId);
  const types = allowed ? await prisma.activityType.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, requiresValidation: true, requiresAuthorization: true, defaultRosterMode: true } }) : [];
  const listHref = adminHref(context.assignment, "/admin/activites");

  return (
    <ScopedAdminShell context={context}>
      <div className="max-w-3xl">
        <PageHeader title="Planifier une activité" back={{ href: listHref, label: "Activités et appel" }} intro={allowed ? `Pour : ${currentPlace(context)}.` : undefined} />
        {allowed ? <ActivityCreateForm types={types} scopeType={scopeType} scopeId={scopeId!} returnTo={listHref.split("?")[1]!} /> : <Notice>Votre rôle ne permet pas de planifier une activité ici.</Notice>}
      </div>
    </ScopedAdminShell>
  );
}
