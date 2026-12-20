import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getAdminContext } from "@/lib/admin/context";
import { adminHref } from "@/lib/admin/nav";
import { getPersonRecord, getRequestTypes } from "@/lib/admin/portal-data";
import { PageHeader, Panel } from "@/components/admin/AdminUi";
import { ChosenPerson, PersonPicker } from "@/components/admin/PersonPicker";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";
import { CreateRequestForm } from "@/components/requests/CreateRequestForm";

export const dynamic = "force-dynamic";
const path = "/admin/demandes/nouvelle";

export default async function NewRequestPage({ searchParams }: { searchParams: Promise<{ role?: string; scopeId?: string; q?: string; personId?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const query = await searchParams;
  const context = await getAdminContext(session, query.role, query.scopeId);
  if (!context) redirect("/espace");
  const { assignment } = context;
  const listHref = adminHref(assignment, "/admin/demandes");
  if (!context.canCreateRequest) redirect(listHref);
  const [person, types] = await Promise.all([query.personId ? getPersonRecord(context, query.personId) : null, getRequestTypes()]);

  return (
    <ScopedAdminShell context={context}>
      <div className="max-w-3xl">
        <PageHeader title="Nouvelle demande" back={{ href: listHref, label: "Attestations et cérémonies" }} intro="Le diocèse reçoit la demande et décide. Sa réponse s’affiche dans vos demandes." />
        {person ? <div className="grid gap-6">
          <Panel id="personne" title="Pour qui ?"><ChosenPerson name={`${person.firstName} ${person.lastName}`} detail={person.memberships.find((membership) => membership.isActive)?.paroisse.name} changeHref={adminHref(assignment, path)} /></Panel>
          <Panel id="demande" title="La demande" shape="c"><CreateRequestForm assignment={assignment} beneficiary={{ id: person.id, name: `${person.firstName} ${person.lastName}` }} types={types} /></Panel>
        </div> : <Panel flush id="personne" title="Pour qui ?" intro="Choisissez le membre concerné."><PersonPicker context={context} path={path} query={query.q} membersOnly /></Panel>}
      </div>
    </ScopedAdminShell>
  );
}
