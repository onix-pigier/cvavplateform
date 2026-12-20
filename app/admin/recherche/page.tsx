import { redirect } from "next/navigation";
import Link from "next/link";
import type { Route } from "next";
import { getSession } from "@/lib/auth";
import { getAdminContext } from "@/lib/admin/context";
import { adminHome, adminHref } from "@/lib/admin/nav";
import { searchAdmin, type AdminSearchHit } from "@/lib/admin/search";
import { ArrowIcon } from "@/components/portal/PortalIcons";
import { textLinkClass } from "@/components/portal/form-styles";
import { EmptyState, PageHeader, Panel, rowListClass } from "@/components/admin/AdminUi";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";

export const dynamic = "force-dynamic";

export default async function AdminSearchPage({ searchParams }: { searchParams: Promise<{ role?: string; scopeId?: string; q?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const params = await searchParams;
  const context = await getAdminContext(session, params.role, params.scopeId);
  if (!context) redirect("/espace");
  const { assignment } = context;
  if (assignment.roleCode === "CHEF_TERRAIN") redirect(adminHome(assignment));

  const query = params.q?.trim().slice(0, 80) ?? "";
  const results = await searchAdmin(context, query);
  type Group = { title: string; hits: AdminSearchHit[]; href: (id: string) => Route; more?: { href: Route; label: string } };
  const allGroups: Group[] = [
    { title: "Membres", hits: results.people, href: (id) => adminHref(assignment, `/admin/personnes/${id}`), more: { href: adminHref(assignment, "/admin/personnes", { q: query }), label: "Voir dans la liste des membres" } },
    { title: "Paroisses", hits: results.parishes, href: (id) => adminHref(assignment, `/admin/organisation#parish-${id}`, { ouvert: id }) },
    { title: "Doyennés", hits: results.deaneries, href: (id) => adminHref(assignment, `/admin/organisation#doyenne-${id}`, { ouvert: id }) },
    { title: "Activités", hits: results.activities, href: (id) => adminHref(assignment, `/admin/activites/${id}`) },
  ];
  const groups = allGroups.filter((group) => group.hits.length);

  return (
    <ScopedAdminShell context={context} query={query}>
      <PageHeader title={query ? `Résultats pour « ${query} »` : "Rechercher"} intro={query.length < 2 ? "Écrivez au moins deux lettres dans le champ de recherche en haut de la page." : undefined} />
      {query.length >= 2 && !groups.length && (
        <Panel flush>
          <EmptyState title="Aucun résultat">Vérifiez l’orthographe, ou essayez avec un seul mot : un nom de famille, une ville, un numéro de téléphone. Seuls les membres et les lieux que vous gérez sont affichés.</EmptyState>
        </Panel>
      )}
      <div className="grid gap-6">
        {groups.map((group, index) => (
          <Panel key={group.title} flush id={`resultats-${index}`} title={group.title} shape={(["a", "b", "c", "d"] as const)[index]} action={group.more && <Link href={group.more.href} className={`inline-flex min-h-11 items-center text-[15px] ${textLinkClass}`}>{group.more.label}</Link>}>
            <ul className={rowListClass}>
              {group.hits.map((hit) => (
                <li key={hit.id}>
                  <Link href={group.href(hit.id)} className="flex min-h-16 items-center gap-4 px-5 py-3 transition-colors hover:bg-sable-100 focus-visible:-outline-offset-4 sm:px-7">
                    <span className="min-w-0 flex-1"><span className="block text-[17px] font-bold leading-snug text-marine-950">{hit.title}</span><span className="block text-[15px] leading-snug">{hit.detail}</span></span>
                    <ArrowIcon className="h-5 w-5 shrink-0" />
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        ))}
      </div>
    </ScopedAdminShell>
  );
}
