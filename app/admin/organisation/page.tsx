import Link from "next/link";
import type { Route } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getAdminContext, type AdminContext } from "@/lib/admin/context";
import { adminHref } from "@/lib/admin/nav";
import { scopedDeaneryWhere } from "@/lib/admin/territory";
import { matchesDirectoryQuery, plural, stripDeaneryPrefix } from "@/lib/portal/directory";
import { confidenceDotClass, confidenceLabels } from "@/components/portal/ConfidenceBadge";
import { fieldClass, labelClass, secondaryButtonClass, textLinkClass, toolButtonClass } from "@/components/portal/form-styles";
import { AdminIcon } from "@/components/admin/AdminIcons";
import { EmptyState, Fact, Notice, PageHeader, Panel, rowClass, rowListClass, ScopeInputs } from "@/components/admin/AdminUi";
import { deaneryLabel, formatDate } from "@/components/admin/format";
import { DeaneryForm, ParishForm } from "@/components/admin/OrganisationForms";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";

export const dynamic = "force-dynamic";

type Query = { role?: string; scopeId?: string; q?: string; ouvert?: string; ajout?: string; modifier?: string };
const parishSelect = { id: true, name: true, address: true, villeId: true, doyenneId: true, confidence: true, source: true, sourceDate: true, ville: { select: { name: true } } } as const;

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
  const deaneries = await prisma.doyenne.findMany({
    where: scopedDeaneryWhere(context), orderBy: { name: "asc" },
    select: { id: true, name: true, paroisses: { where: { id: { in: context.parishIds }, isActive: true }, orderBy: { name: "asc" }, select: parishSelect } },
  });
  const parishCount = deaneries.reduce((sum, deanery) => sum + deanery.paroisses.length, 0);
  const search = query.q?.trim() ?? "";
  const shown = deaneries
    .map((deanery) => ({ ...deanery, paroisses: deanery.paroisses.filter((parish) => matchesDirectoryQuery(search, { parish: parish.name, ville: parish.ville.name, doyenne: deanery.name })) }))
    .filter((deanery) => !search || deanery.paroisses.length || matchesDirectoryQuery(search, { parish: "", ville: "", doyenne: deanery.name }));
  const isOpen = (deanery: typeof shown[number]) => Boolean(search) || deaneries.length <= 2 || deanery.id === query.ouvert || deanery.paroisses.some((parish) => parish.id === query.ouvert);
  const href = (params: Record<string, string> = {}): Route => adminHref(assignment, "/admin/organisation", { q: search, ...params });

  return (
    <ScopedAdminShell context={context}>
      <PageHeader
        title="Doyennés et paroisses"
        intro={`${plural(deaneries.length, "doyenné")}, ${plural(parishCount, "paroisse")}. Ces informations sont celles de l’annuaire public.`}
        action={canManageOrganisation && <><Link href={href({ ajout: "paroisse" })} className={toolButtonClass}><AdminIcon name="plus" />Ajouter une paroisse</Link><Link href={href({ ajout: "doyenne" })} className={secondaryButtonClass}><AdminIcon name="plus" />Ajouter un doyenné</Link></>}
      />

      {canManageOrganisation && <OrganisationEditor query={query} deaneries={deaneries} closeHref={href(query.ouvert ? { ouvert: query.ouvert } : {})} />}

      <form action="/admin/organisation" className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end">
        <ScopeInputs assignment={assignment} />
        <div className="min-w-0 flex-1 sm:max-w-md"><label htmlFor="filtre-lieux" className={labelClass}>Filtrer la liste</label><input id="filtre-lieux" name="q" defaultValue={search} maxLength={80} autoComplete="off" placeholder="Paroisse, ville ou doyenné" className={fieldClass()} /></div>
        <div className="flex gap-2"><button className={`${toolButtonClass} min-h-12`}>Filtrer</button>{search && <Link href={adminHref(assignment, "/admin/organisation")} className={`${secondaryButtonClass} min-h-12`}>Tout afficher</Link>}</div>
      </form>

      {shown.length ? (
        <div className="grid gap-4">
          {shown.map((deanery) => (
            <details key={`${deanery.id}-${isOpen(deanery)}`} id={`doyenne-${deanery.id}`} open={isOpen(deanery)} className="group forme-a scroll-mt-28 overflow-hidden bg-white/70 shadow-pose">
              <summary className="flex min-h-16 cursor-pointer list-none items-center gap-3 px-5 py-4 transition-colors hover:bg-sable-100 focus-visible:-outline-offset-4 sm:px-7 [&::-webkit-details-marker]:hidden">
                <h2 className="min-w-0 flex-1 text-[19px] font-extrabold leading-tight tracking-[-0.02em] text-marine-950">{deaneryLabel(deanery.name)}</h2>
                <span className="shrink-0 text-[15px] tabular-nums">{plural(deanery.paroisses.length, "paroisse")}</span>
                <AdminIcon name="chevron" className="h-6 w-6 transition-transform group-open:rotate-180" />
              </summary>
              {canManageOrganisation && <div className="flex flex-wrap gap-2 border-t border-marine-900/10 px-5 py-4 sm:px-7"><Link href={href({ ajout: "paroisse", ouvert: deanery.id })} className={secondaryButtonClass}><AdminIcon name="plus" />Ajouter une paroisse ici</Link><Link href={href({ modifier: deanery.id, ouvert: deanery.id })} className={secondaryButtonClass}>Corriger le nom</Link></div>}
              {deanery.paroisses.length ? (
                <ul className={`${rowListClass} !border-t`}>
                  {deanery.paroisses.map((parish) => (
                    <li key={parish.id} id={`parish-${parish.id}`} className={`${rowClass} flex scroll-mt-28 flex-col gap-2 target:bg-ciel-100 md:flex-row md:items-center md:gap-6`}>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-[17px] font-bold leading-snug text-marine-950">{parish.name}</h3>
                        <p className="text-[15px] leading-6">{[parish.ville.name, parish.address].filter(Boolean).join(" · ")}</p>
                      </div>
                      <p className="flex items-center gap-2 text-[14px] md:w-56"><span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${confidenceDotClass[parish.confidence]}`} /><span>{confidenceLabels[parish.confidence]}{parish.source && <span className="sr-only">, source : {parish.source}{parish.sourceDate ? `, ${formatDate(parish.sourceDate)}` : ""}</span>}</span></p>
                      <p className="flex gap-5 text-[15px]">
                        <Link href={`/paroisses/${parish.id}`} className={`inline-flex min-h-11 items-center ${textLinkClass}`}>Page publique<span className="sr-only"> de {parish.name}</span></Link>
                        {canManageOrganisation && <Link href={href({ modifier: parish.id, ouvert: deanery.id })} className={`inline-flex min-h-11 items-center ${textLinkClass}`}>Corriger<span className="sr-only"> {parish.name}</span></Link>}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : <div className="border-t border-marine-900/10"><EmptyState title={search ? "Aucune paroisse ne correspond au filtre" : "Aucune paroisse dans ce doyenné"}>{canManageOrganisation && !search ? "Ajoutez une paroisse, ou corrigez une paroisse existante pour la rattacher à ce doyenné." : null}</EmptyState></div>}
            </details>
          ))}
        </div>
      ) : <Panel flush><EmptyState title={search ? "Aucun lieu ne correspond au filtre" : "Aucun doyenné enregistré"}>{search ? "Essayez avec un seul mot, ou affichez toute la liste." : canManageOrganisation ? "Commencez par ajouter un doyenné, puis ses paroisses." : "Contactez l’administration diocésaine."}</EmptyState></Panel>}
    </ScopedAdminShell>
  );
}

/** Formulaire ouvert par l'adresse (`ajout`, `modifier`) : une place fixe, donc le message de réussite reste visible. */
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
    select: { ...parishSelect, doyenne: { select: { name: true } }, sections: { where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true, teams: { where: { isActive: true }, orderBy: { name: "asc" }, select: { id: true, name: true } } } } },
  });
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
          <Panel flush shape="c" id="sections" title="Sections et équipes">
            {parish.sections.length ? <ul className={rowListClass}>{parish.sections.map((section) => <li key={section.id} className={rowClass}><h3 className="text-[17px] font-bold text-marine-950">{section.name}</h3><p className="mt-0.5 text-[15px] leading-6">{section.teams.map((team) => team.name).join(", ") || "Aucune équipe enregistrée"}</p></li>)}</ul> : <EmptyState title="Contactez l’administration diocésaine">Votre section CV-AV n’apparaît pas encore ici.</EmptyState>}
          </Panel>
        </div>
      )}
    </ScopedAdminShell>
  );
}
