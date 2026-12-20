import type { ReactNode } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getAdminContext } from "@/lib/admin/context";
import { adminHref } from "@/lib/admin/nav";
import { getPersonRegistry } from "@/lib/admin/portal-data";
import { AdminIcon } from "@/components/admin/AdminIcons";
import { EmptyState, Notice, PageHeader, Pagination, Panel, rowClass, rowListClass, ScopeInputs } from "@/components/admin/AdminUi";
import { leadershipLabel, personStatusBadges } from "@/components/admin/format";
import { PersonAvatar } from "@/components/admin/PersonAvatar";
import { fieldClass, labelClass, secondaryButtonClass, textLinkClass, toolButtonClass } from "@/components/portal/form-styles";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";
import { StatusBadge } from "@/components/dashboard/StatusBadge";

export const dynamic = "force-dynamic";
type Query = { role?: string; scopeId?: string; q?: string; membership?: string; fonction?: string; grade?: string; qualification?: string; access?: string; status?: string; page?: string };
type Person = NonNullable<Awaited<ReturnType<typeof getPersonRegistry>>>["people"][number];

/** Ce qu'une ligne montre, au téléphone comme dans le tableau. */
function personView(person: Person) {
  const membership = person.memberships[0];
  const { account } = person;
  return {
    place: membership?.paroisse.name ?? null,
    team: membership ? [membership.section.name, membership.team?.name].filter(Boolean).join(" · ") : null,
    functions: [...person.mandatesHeld.map((entry) => entry.fonction.label), ...person.teamLeaderships.map((entry) => leadershipLabel(entry.role))].join(", "),
    grade: [person.gradeHistory[0]?.grade.name, person.chefQualifications[0]?.code].filter(Boolean).join(" · "),
    account: !account ? "Aucun" : account.status !== "ACTIVE" ? "Suspendu" : account.userRoles.length ? "Actif" : "Sans rôle",
  };
}

function Select({ name, label, value, children }: { name: string; label: string; value?: string; children: ReactNode }) {
  return <div className="min-w-0"><label htmlFor={`filtre-${name}`} className={labelClass}>{label}</label><select id={`filtre-${name}`} name={name} defaultValue={value ?? ""} className={fieldClass()}>{children}</select></div>;
}

export default async function AdminPeoplePage({ searchParams }: { searchParams: Promise<Query> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const query = await searchParams;
  const context = await getAdminContext(session, query.role, query.scopeId);
  if (!context) redirect("/espace");
  const { assignment } = context;
  const page = Math.max(1, Number.parseInt(query.page ?? "1", 10) || 1);
  const filters = { q: query.q, membership: query.membership, fonction: query.fonction, grade: query.grade, qualification: query.qualification, access: query.access, status: query.status };
  const { q, ...otherFilters } = filters;
  const result = await getPersonRegistry(context, { query: q, ...otherFilters, page });
  const filtered = Object.values(filters).some(Boolean);
  const moreFilters = [query.membership, query.grade, query.qualification, query.status].filter(Boolean).length;
  const personHref = (id: string) => adminHref(assignment, `/admin/personnes/${encodeURIComponent(id)}`);
  const createLink = context.canCreatePerson && <Link href={adminHref(assignment, "/admin/personnes/nouvelle")} className={toolButtonClass}><AdminIcon name="plus" />Ajouter un membre</Link>;

  return (
    <ScopedAdminShell context={context}>
      <PageHeader title={assignment.roleCode === "CHEF" ? "Mes membres" : "Membres"} intro="Ouvrez une fiche pour voir les coordonnées, la fonction et le compte de connexion." action={createLink} />
      {!result ? <Notice>Votre rôle ne donne pas accès aux membres.</Notice> : <>
        <form action="/admin/personnes" className="mb-6">
          <ScopeInputs assignment={assignment} />
          <div className="grid gap-4 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)]">
            <div className="min-w-0"><label htmlFor="filtre-q" className={labelClass}>Nom, téléphone ou identifiant</label><input id="filtre-q" name="q" defaultValue={query.q} maxLength={80} autoComplete="off" className={fieldClass()} /></div>
            <Select name="fonction" label="Fonction" value={query.fonction}><option value="">Toutes</option><option value="CHEF_EQUIPE">Responsable ou assistant d’une équipe</option>{result.fonctions.map((item) => <option key={item.code} value={item.code}>{item.code === "CHEF_SECTION" ? `${item.label} d’une section` : item.label}</option>)}<option value="NONE">Sans fonction</option></Select>
            <Select name="access" label="Compte de connexion" value={query.access}><option value="">Tous</option><option value="ACTIVE">Compte actif</option><option value="SUSPENDED">Compte suspendu</option><option value="NONE">Aucun compte</option></Select>
          </div>
          <details open={moreFilters > 0} className="group mt-3">
            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 text-[15px] font-semibold text-marine-950 [&::-webkit-details-marker]:hidden"><AdminIcon name="chevron" className="h-5 w-5 transition-transform group-open:rotate-180" />Plus de filtres{moreFilters ? ` (${moreFilters})` : ""}</summary>
            <div className="mt-2 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Select name="membership" label="Paroisse et équipe" value={query.membership}><option value="">Tous</option><option value="ACTIVE">Dans une paroisse</option><option value="NONE">Sans paroisse</option></Select>
              <Select name="grade" label="Grade" value={query.grade}><option value="">Tous</option>{result.grades.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}</Select>
              <Select name="qualification" label="Formation de responsable" value={query.qualification}><option value="">Toutes</option>{result.qualifications.map((code) => <option key={code} value={code}>{code}</option>)}<option value="NONE">Aucune</option></Select>
              <Select name="status" label="État de la fiche" value={query.status}><option value="">Tous</option><option value="ACTIVE">Actif</option><option value="SUSPENDED">Suspendu</option><option value="ARCHIVED">Archivé</option></Select>
            </div>
          </details>
          <div className="mt-4 flex flex-wrap gap-2"><button className={toolButtonClass}>Afficher les membres</button>{filtered && <Link href={adminHref(assignment, "/admin/personnes")} className={secondaryButtonClass}>Effacer les filtres</Link>}</div>
        </form>

        <Panel flush id="liste-membres" title={`${result.total.toLocaleString("fr-FR")} ${result.total > 1 ? "membres" : "membre"}`}>
          {result.people.length ? <>
            <ul className={`${rowListClass} lg:hidden`}>{result.people.map((person) => {
              const view = personView(person);
              return <li key={person.id}><Link href={personHref(person.id)} className={`${rowClass} flex items-start gap-3 transition-colors hover:bg-sable-100 focus-visible:-outline-offset-4`}>
                <PersonAvatar firstName={person.firstName} lastName={person.lastName} />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="text-[17px] font-bold leading-snug text-marine-950">{person.firstName} {person.lastName}</span>{person.status !== "ACTIVE" && <StatusBadge tone={personStatusBadges[person.status].tone}>{personStatusBadges[person.status].label}</StatusBadge>}</span>
                  <span className="mt-0.5 block text-[15px] leading-6">{[view.place ?? "Sans paroisse", view.team].filter(Boolean).join(" · ")}</span>
                  {(view.functions || view.grade) && <span className="block text-[15px] leading-6">{[view.functions, view.grade].filter(Boolean).join(" · ")}</span>}
                  <span className="block text-[14px] leading-6">Compte : {view.account.toLocaleLowerCase("fr")}</span>
                </span>
              </Link></li>;
            })}</ul>
            <table className="hidden w-full border-t border-marine-900/10 text-left text-[15px] lg:table">
              <thead><tr className="text-[14px] text-marine-700"><th className="py-3 pl-7 pr-4 font-medium">Membre</th><th className="px-4 py-3 font-medium">Paroisse et équipe</th><th className="px-4 py-3 font-medium">Fonction</th><th className="px-4 py-3 font-medium">Grade</th><th className="py-3 pl-4 pr-7 font-medium">Compte</th></tr></thead>
              <tbody className="divide-y divide-marine-900/10 border-t border-marine-900/10">{result.people.map((person) => {
                const view = personView(person);
                return <tr key={person.id} className="hover:bg-sable-100">
                  <td className="py-3 pl-7 pr-4"><span className="flex items-center gap-3"><PersonAvatar firstName={person.firstName} lastName={person.lastName} /><span className="min-w-0"><Link href={personHref(person.id)} className={textLinkClass}>{person.firstName} {person.lastName}</Link>{person.status !== "ACTIVE" && <span className="mt-1 block"><StatusBadge tone={personStatusBadges[person.status].tone}>{personStatusBadges[person.status].label}</StatusBadge></span>}</span></span></td>
                  <td className="px-4 py-3">{view.place ?? "Sans paroisse"}{view.team && <span className="block text-[14px]">{view.team}</span>}</td>
                  <td className="px-4 py-3">{view.functions || "Aucune"}</td>
                  <td className="px-4 py-3">{view.grade || "Non renseigné"}</td>
                  <td className="whitespace-nowrap py-3 pl-4 pr-7">{view.account}</td>
                </tr>;
              })}</tbody>
            </table>
            <Pagination page={result.page} pageCount={result.pageCount} href={(target) => adminHref(assignment, "/admin/personnes", { ...filters, page: target })} />
          </> : filtered
            ? <EmptyState title="Aucun membre ne correspond">Vérifiez l’orthographe, ou retirez un filtre.</EmptyState>
            : <EmptyState title="Aucun membre enregistré" action={createLink}>{context.canCreatePerson ? "Ajoutez un premier membre, ou validez une pré-inscription." : "Les membres apparaîtront ici dès leur inscription."}</EmptyState>}
        </Panel>
      </>}
    </ScopedAdminShell>
  );
}
