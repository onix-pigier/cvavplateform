import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getAdminContext } from "@/lib/admin/context";
import { getParishDetail } from "@/lib/admin/headcounts";
import { adminHref } from "@/lib/admin/nav";
import { getPersonRegistry } from "@/lib/admin/portal-data";
import { AdminIcon } from "@/components/admin/AdminIcons";
import { EmptyState, PageHeader, Pagination, Panel, rowListClass } from "@/components/admin/AdminUi";
import { deaneryLabel } from "@/components/admin/format";
import { countedMembersHref, HeadcountFigures, headcountBranches } from "@/components/admin/Headcount";
import { PersonAvatar } from "@/components/admin/PersonAvatar";
import { secondaryButtonClass, toolButtonClass } from "@/components/portal/form-styles";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";

export const dynamic = "force-dynamic";
type Query = { role?: string; scopeId?: string; branche?: string; page?: string };

export default async function ParishPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Query> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const context = await getAdminContext(session, query.role, query.scopeId);
  if (!context) redirect("/espace");
  if (!context.canReadOrganisation) notFound();
  const parish = await getParishDetail(context, id);
  if (!parish) notFound();

  const { assignment, canReadPeople } = context;
  const path = `/admin/organisation/paroisses/${parish.id}`;
  const seesDeanery = ["DIOCESE", "DOYENNE"].includes(assignment.scopeType);
  const page = Math.max(1, Number.parseInt(query.page ?? "1", 10) || 1);
  // Chaque branche a ses pages ; l'adresse dit laquelle est feuilletée.
  const groups = !canReadPeople ? [] : await Promise.all(headcountBranches(parish.headcount).filter((branch) => branch.count > 0).map(async (branch) => ({
    ...branch,
    members: await getPersonRegistry(context, { parishId: parish.id, branch: branch.code, membership: "ACTIVE", status: "ACTIVE", page: branch.code === query.branche ? page : 1, pageSize: 10 }),
  })));

  return (
    <ScopedAdminShell context={context}>
      <PageHeader title={parish.name} intro={`${parish.city}, ${deaneryLabel(parish.deanery.name)}.`}
        back={seesDeanery ? { href: adminHref(assignment, `/admin/organisation/doyennes/${parish.deanery.id}`), label: deaneryLabel(parish.deanery.name) } : { href: adminHref(assignment, "/admin/organisation"), label: "Ma paroisse" }}
        action={<>
          {context.canRegisterMember && <Link href={adminHref(assignment, "/admin/personnes/nouvelle", { parishId: parish.id })} className={toolButtonClass}><AdminIcon name="plus" />Inscrire un membre</Link>}
          {context.canManageOrganisation && <Link href={adminHref(assignment, "/admin/organisation", { modifier: parish.id, ouvert: parish.deanery.id })} className={secondaryButtonClass}>Corriger<span className="sr-only"> {parish.name}</span></Link>}
          {context.canEditPublicPage && <Link href={adminHref(assignment, "/admin/page-publique", { type: "PAROISSE", lieu: parish.id })} className={secondaryButtonClass}>Modifier la page publique</Link>}
          <Link href={`/paroisses/${parish.id}`} className={secondaryButtonClass}>Voir la page publique</Link>
        </>} />
      <div className="grid gap-6">
        <Panel shape="d" id="effectif" title="Effectif">
          <HeadcountFigures headcount={parish.headcount} placeName={parish.name} href={canReadPeople ? (branch) => countedMembersHref(assignment, { parishId: parish.id }, branch) : undefined} />
        </Panel>
        {groups.map(({ code, name, count, members }, index) => members && (
          <Panel key={code} flush className="scroll-mt-28" shape={(["a", "b", "c"] as const)[index % 3]} id={`branche-${code}`} title={`${name} (${count.toLocaleString("fr-FR")})`}>
            <ul className={rowListClass}>{members.people.map((person) => <li key={person.id}>
              <Link href={adminHref(assignment, `/admin/personnes/${person.id}`)} className="flex min-h-16 items-center gap-3 px-5 py-3 transition-colors hover:bg-sable-100 focus-visible:-outline-offset-4 sm:px-7">
                <PersonAvatar firstName={person.firstName} lastName={person.lastName} />
                <span className="min-w-0"><span className="block text-[17px] font-bold leading-snug text-marine-950">{person.firstName} {person.lastName}</span>{person.memberships[0]?.team && <span className="block text-[15px] leading-6">{person.memberships[0].team.name}</span>}</span>
              </Link>
            </li>)}</ul>
            <Pagination page={members.page} pageCount={members.pageCount} href={(target) => adminHref(assignment, `${path}#branche-${code}`, { branche: code, page: target })} />
          </Panel>
        ))}
        {canReadPeople && !groups.length && <Panel flush><EmptyState title="Aucun membre dans cette paroisse">{context.canRegisterMember ? "Inscrivez un premier membre, ou validez une pré-inscription." : "Les membres apparaîtront ici dès leur inscription."}</EmptyState></Panel>}
      </div>
    </ScopedAdminShell>
  );
}
