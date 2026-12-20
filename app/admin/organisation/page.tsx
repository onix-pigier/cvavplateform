import Link from "next/link";
import type { Route } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getAdminContext, type AdminContext } from "@/lib/admin/context";
import { getDeaneryHeadcounts, getParishDetail } from "@/lib/admin/headcounts";
import { adminHref } from "@/lib/admin/nav";
import { scopedDeaneryWhere } from "@/lib/admin/territory";
import { matchesDirectoryQuery, plural, stripDeaneryPrefix } from "@/lib/portal/directory";
import { confidenceLabels } from "@/components/portal/ConfidenceBadge";
import { fieldClass, labelClass, secondaryButtonClass, textLinkClass, toolButtonClass } from "@/components/portal/form-styles";
import { ArrowIcon } from "@/components/portal/PortalIcons";
import { AdminIcon } from "@/components/admin/AdminIcons";
import { EmptyState, Fact, Notice, PageHeader, Panel, rowClass, rowListClass, ScopeInputs } from "@/components/admin/AdminUi";
import { deaneryLabel } from "@/components/admin/format";
import { countedMembersHref, HeadcountFigures } from "@/components/admin/Headcount";
import { DeaneryForm, ParishForm } from "@/components/admin/OrganisationForms";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";

export const dynamic = "force-dynamic";

type Query = { role?: string; scopeId?: string; q?: string; ouvert?: string; ajout?: string; modifier?: string };
const parishSelect = { id: true, name: true, address: true, villeId: true, doyenneId: true, ville: { select: { name: true } } } as const;

export default async function AdminOrganisationPage({ searchParams }: { searchParams: Promise<Query> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const query = await searchParams;
  const context = await getAdminContext(session, query.role, query.scopeId);
  if (!context) redirect("/espace");
  if (!context.canReadOrganisation) return (
    <ScopedAdminShell context={context}>
      <PageHeader title="Doyennés et paroisses" />
      <Notice>Votre rôle ne donne pas accès à cette liste. Les paroisses sont aussi présentées sur le <Link href="/paroisses" className={textLinkClass}>portail public</Link>.</Notice>
    </ScopedAdminShell>
  );
  return ["DIOCESE", "DOYENNE"].includes(context.assignment.scopeType)
    ? <Territory context={context} query={query} />
    : <MyParish context={context} />;
}

async function Territory({ context, query }: { context: AdminContext; query: Query }) {
  const { assignment, canManageOrganisation } = context;
  const [deaneries, headcounts] = await Promise.all([
    prisma.doyenne.findMany({
      where: scopedDeaneryWhere(context), orderBy: { name: "asc" },
      select: { id: true, name: true, paroisses: { where: { id: { in: context.parishIds }, isActive: true }, orderBy: { name: "asc" }, select: parishSelect } },
    }),
    getDeaneryHeadcounts(context),
  ]);
  const headcountById = new Map(headcounts.deaneries.map((deanery) => [deanery.id, deanery.headcount]));
  const parishCount = deaneries.reduce((sum, deanery) => sum + deanery.paroisses.length, 0);
  const search = query.q?.trim() ?? "";
  // Avec une recherche, les paroisses trouvées s'ouvrent directement depuis la liste.
  const shown = deaneries
    .map((deanery) => ({ ...deanery, found: search ? deanery.paroisses.filter((parish) => matchesDirectoryQuery(search, { parish: parish.name, ville: parish.ville.name, doyenne: "" })) : [] }))
    .filter((deanery) => !search || deanery.found.length || matchesDirectoryQuery(search, { parish: "", ville: "", doyenne: deanery.name }));
  const href = (params: Record<string, string> = {}): Route => adminHref(assignment, "/admin/organisation", { q: search, ...params });
  const closeHref = deaneries.some((deanery) => deanery.id === query.ouvert) ? adminHref(assignment, `/admin/organisation/doyennes/${query.ouvert}`) : href();

  return (
    <ScopedAdminShell context={context}>
      <PageHeader
        title="Doyennés et paroisses"
        intro={`${plural(deaneries.length, "doyenné")}, ${plural(parishCount, "paroisse")}. Ouvrez un doyenné pour voir ses paroisses.`}
        action={canManageOrganisation && <><Link href={href({ ajout: "paroisse" })} className={toolButtonClass}><AdminIcon name="plus" />Ajouter une paroisse</Link><Link href={href({ ajout: "doyenne" })} className={secondaryButtonClass}><AdminIcon name="plus" />Ajouter un doyenné</Link></>}
      />

      {canManageOrganisation && <OrganisationEditor query={query} deaneries={deaneries} closeHref={closeHref} />}

      {deaneries.length > 1 && <Panel className="mb-6" shape="d" id="effectif" title="Effectif">
        <HeadcountFigures headcount={headcounts.total} placeName="ensemble des doyennés" href={context.canReadPeople ? (branch) => countedMembersHref(assignment, {}, branch) : undefined} />
      </Panel>}

      <form action="/admin/organisation" className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end">
        <ScopeInputs assignment={assignment} />
        <div className="min-w-0 flex-1 sm:max-w-md"><label htmlFor="filtre-lieux" className={labelClass}>Filtrer la liste</label><input id="filtre-lieux" name="q" defaultValue={search} maxLength={80} autoComplete="off" placeholder="Paroisse, ville ou doyenné" className={fieldClass()} /></div>
        <div className="flex gap-2"><button className={`${toolButtonClass} min-h-12`}>Filtrer</button>{search && <Link href={adminHref(assignment, "/admin/organisation")} className={`${secondaryButtonClass} min-h-12`}>Tout afficher</Link>}</div>
      </form>

      <Panel flush id="doyennes" title={plural(shown.length, "doyenné")}>
        {shown.length ? <ul className={rowListClass}>{shown.map((deanery) => {
          const headcount = headcountById.get(deanery.id);
          const label = deaneryLabel(deanery.name);
          return <li key={deanery.id}>
            <Link href={adminHref(assignment, `/admin/organisation/doyennes/${deanery.id}`)} className="flex min-h-16 items-center gap-4 px-5 pb-2 pt-4 transition-colors hover:bg-sable-100 focus-visible:-outline-offset-4 sm:px-7">
              <div className="min-w-0 flex-1"><h3 className="text-[19px] font-extrabold leading-tight tracking-[-0.02em] text-marine-950">{label}</h3><p className="text-[15px] leading-6">{plural(deanery.paroisses.length, "paroisse")}</p></div>
              {headcount && <span className="shrink-0 text-right"><strong className="block text-[24px] font-extrabold leading-none tabular-nums text-marine-950">{headcount.total.toLocaleString("fr-FR")}</strong><span className="text-[14px]">{headcount.total > 1 ? "membres" : "membre"}</span></span>}
              <ArrowIcon className="h-5 w-5 shrink-0" />
            </Link>
            {headcount && headcount.total > 0 && <div className="px-5 pb-3 sm:px-7"><HeadcountFigures hideTotal headcount={headcount} placeName={label} href={context.canReadPeople ? (branch) => countedMembersHref(assignment, { deaneryId: deanery.id }, branch) : undefined} /></div>}
            {deanery.found.length > 0 && <ul aria-label={`Paroisses trouvées, ${label}`} className="border-t border-marine-900/10 bg-sable-100/60 px-5 py-2 sm:px-7">{deanery.found.map((parish) => <li key={parish.id} className="flex flex-wrap items-center gap-x-5">
              <Link href={adminHref(assignment, `/admin/organisation/paroisses/${parish.id}`)} className={`inline-flex min-h-11 items-center text-[15px] ${textLinkClass}`}>{parish.name}</Link><span className="text-[15px]">{parish.ville.name}</span>
            </li>)}</ul>}
          </li>;
        })}</ul> : <EmptyState title={search ? "Aucun lieu ne correspond au filtre" : "Aucun doyenné enregistré"}>{search ? "Essayez avec un seul mot, ou affichez toute la liste." : canManageOrganisation ? "Commencez par ajouter un doyenné, puis ses paroisses." : "Contactez l’administration diocésaine."}</EmptyState>}
      </Panel>
    </ScopedAdminShell>
  );
}

/** Formulaire ouvert par l'adresse (`ajout`, `modifier`, doyenné d'origine dans `ouvert`) : une place fixe, donc le message de réussite reste visible. */
async function OrganisationEditor({ query, deaneries, closeHref }: { query: Query; deaneries: { id: string; name: string; paroisses: { id: string; name: string; doyenneId: string; villeId: string; address: string | null }[] }[]; closeHref: Route }) {
  const deanery = deaneries.find((item) => item.id === query.modifier);
  const parish = deaneries.flatMap((item) => item.paroisses).find((item) => item.id === query.modifier);
  if (query.ajout === "doyenne" || deanery) return (
    <Panel className="mb-6" shape="b" id="edition" title={deanery ? "Corriger le nom du doyenné" : "Ajouter un doyenné"}>
      <DeaneryForm key={deanery?.id ?? "nouveau"} deanery={deanery && { id: deanery.id, name: stripDeaneryPrefix(deanery.name) }} closeHref={closeHref} />
    </Panel>
  );
  if (query.ajout !== "paroisse" && !parish) return null;
  const towns = await prisma.ville.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true } });
  return (
    <Panel className="mb-6" shape="b" id="edition" title={parish ? `Corriger la paroisse ${parish.name}` : "Ajouter une paroisse"}>
      <ParishForm key={parish?.id ?? `nouvelle-${query.ouvert ?? ""}`} parish={parish} doyenneId={deaneries.some((item) => item.id === query.ouvert) ? query.ouvert : undefined} deaneries={deaneries.map((item) => ({ id: item.id, name: deaneryLabel(item.name) }))} towns={towns} closeHref={closeHref} />
    </Panel>
  );
}

async function MyParish({ context }: { context: AdminContext }) {
  const parish = await prisma.paroisse.findFirst({
    where: { id: { in: context.parishIds }, isActive: true },
    select: { ...parishSelect, confidence: true, doyenne: { select: { name: true } }, sections: { where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, teams: { where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } } } } },
  });
  const detail = parish && await getParishDetail(context, parish.id);
  return (
    <ScopedAdminShell context={context}>
      <PageHeader title="Ma paroisse" />
      {!parish ? <Panel flush><EmptyState title="Votre paroisse n’est pas disponible">Elle n’est plus active dans l’annuaire. Contactez l’administration diocésaine.</EmptyState></Panel> : (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <Panel id="paroisse" title={parish.name}>
            <dl className="grid gap-4 sm:grid-cols-2">
              <Fact label="Doyenné">{deaneryLabel(parish.doyenne.name)}</Fact>
              <Fact label="Ville ou village">{parish.ville.name}</Fact>
              <Fact label="Adresse">{parish.address ?? "Non renseignée"}</Fact>
              <Fact label="Annuaire public">{confidenceLabels[parish.confidence]}</Fact>
            </dl>
            <p className="mt-5 text-[15px] leading-6">Pour corriger ces informations, contactez l’administration diocésaine.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {context.canReadPeople && <Link href={adminHref(context.assignment, "/admin/personnes")} className={toolButtonClass}>Voir les membres</Link>}
              <Link href={`/paroisses/${parish.id}`} className={secondaryButtonClass}>Page publique</Link>
            </div>
          </Panel>
          <div className="grid min-w-0 gap-6">
          {detail && <Panel shape="d" id="effectif" title="Effectif" action={<Link href={adminHref(context.assignment, `/admin/organisation/paroisses/${parish.id}`)} className={`inline-flex min-h-11 items-center text-[15px] ${textLinkClass}`}>Les membres par branche</Link>}>
            <HeadcountFigures headcount={detail.headcount} placeName={parish.name} href={context.canReadPeople ? (branch) => countedMembersHref(context.assignment, { parishId: parish.id }, branch) : undefined} />
          </Panel>}
          <Panel flush shape="c" id="sections" title="Section et équipes">
            {parish.sections.length ? <ul className={rowListClass}>{parish.sections.map((section) => <li key={section.id} className={rowClass}><h3 className="text-[17px] font-bold text-marine-950">{section.name}</h3><p className="mt-0.5 text-[15px] leading-6">{section.teams.map((team) => team.name).join(", ") || "Aucune équipe enregistrée"}</p></li>)}</ul> : <EmptyState title="Contactez l’administration diocésaine">Votre section CV-AV n’apparaît pas encore ici.</EmptyState>}
          </Panel>
          </div>
        </div>
      )}
    </ScopedAdminShell>
  );
}
