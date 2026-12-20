import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getAdminContext } from "@/lib/admin/context";
import { adminHref, currentPlace } from "@/lib/admin/nav";
import { PageHeader } from "@/components/admin/AdminUi";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";
import { CreatePersonForm } from "@/components/registration/CreatePersonForm";

export const dynamic = "force-dynamic";

export default async function NewPersonPage({ searchParams }: { searchParams: Promise<{ role?: string; scopeId?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const query = await searchParams;
  const context = await getAdminContext(session, query.role, query.scopeId);
  if (!context) redirect("/espace");
  const { scopeType, scopeId } = context.assignment;
  const listHref = adminHref(context.assignment, "/admin/personnes");
  if (!context.canCreatePerson || !scopeId) redirect(listHref);

  return (
    <ScopedAdminShell context={context}>
      <div className="max-w-3xl">
        <PageHeader title="Ajouter un membre" back={{ href: listHref, label: "Membres" }} intro="Enregistrez d’abord son identité. Sa paroisse, son équipe et sa fonction s’ajoutent ensuite depuis sa fiche." />
        <CreatePersonForm scopeType={scopeType} scopeId={scopeId} scopeName={currentPlace(context)} listHref={listHref} />
      </div>
    </ScopedAdminShell>
  );
}
