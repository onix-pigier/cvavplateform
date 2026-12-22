import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { adminRoleLabels, getAdminContext } from "@/lib/admin/context";
import { adminHref } from "@/lib/admin/nav";
import { getPersonRecord } from "@/lib/admin/portal-data";
import { getAssignablePlaces } from "@/lib/admin/staff";
import { Disclosure, PageHeader, Panel } from "@/components/admin/AdminUi";
import { ChosenPerson, PersonPicker } from "@/components/admin/PersonPicker";
import { StaffAccountForm } from "@/components/admin/StaffAccountForm";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";

export const dynamic = "force-dynamic";
const path = "/admin/acces/nouveau";

export default async function NewStaffAccountPage({ searchParams }: { searchParams: Promise<{ role?: string; scopeId?: string; q?: string; personId?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const query = await searchParams;
  const context = await getAdminContext(session, query.role, query.scopeId);
  if (!context) redirect("/espace");
  const { assignment, assignableRoles } = context;
  if (!assignableRoles.length) redirect(adminHref(assignment, "/admin/dashboard"));
  const [person, places] = await Promise.all([query.personId ? getPersonRecord(context, query.personId) : null, getAssignablePlaces(context)]);
  const roles = assignableRoles.map((code) => ({ code, label: adminRoleLabels[code] ?? "Autre rôle", places: places[code] ?? [] }));

  return (
    <ScopedAdminShell context={context}>
      <div className="max-w-3xl">
        <PageHeader title="Créer un compte" back={{ href: adminHref(assignment, "/admin/acces"), label: "Comptes et accès" }} intro="Pour une personne qui gère un lieu ou une section. Elle reçoit un identifiant et un mot de passe provisoire." />
        <div className="grid gap-6">
          {person
            ? <Panel id="personne" title="Membre choisi"><ChosenPerson name={`${person.firstName} ${person.lastName}`} detail={person.memberships.find((membership) => membership.isActive)?.paroisse.name} changeHref={adminHref(assignment, path)} /></Panel>
            : <Panel id="membre" title="La personne est déjà membre ?" intro="Cherchez sa fiche pour ne pas l’enregistrer deux fois."><Disclosure label="Choisir un membre" open={query.q !== undefined}><div className="-mx-5 -mb-5 sm:-mx-7 sm:-mb-7"><PersonPicker context={context} path={path} query={query.q} /></div></Disclosure></Panel>}
          <StaffAccountForm key={person?.id ?? "nouvelle"} assignment={assignment} person={person ? { id: person.id } : undefined} roles={roles} />
        </div>
      </div>
    </ScopedAdminShell>
  );
}
