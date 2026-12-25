import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getAdminContext } from "@/lib/admin/context";
import { getDeaneryDetail } from "@/lib/admin/headcounts";
import { adminHref } from "@/lib/admin/nav";
import { plural } from "@/lib/portal/directory";
import { AdminIcon } from "@/components/admin/AdminIcons";
import { EmptyState, PageHeader, Panel, rowListClass } from "@/components/admin/AdminUi";
import { deaneryLabel } from "@/components/admin/format";
import { countedMembersHref, HeadcountFigures } from "@/components/admin/Headcount";
import { ArrowIcon } from "@/components/portal/PortalIcons";
import { secondaryButtonClass, toolButtonClass } from "@/components/portal/form-styles";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";

export const dynamic = "force-dynamic";

export default async function DeaneryPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ role?: string; scopeId?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const context = await getAdminContext(session, query.role, query.scopeId);
  if (!context) redirect("/espace");
  if (!context.canReadOrganisation) notFound();
  const deanery = await getDeaneryDetail(context, id);
  if (!deanery) notFound();

  const { assignment } = context;
  const name = deaneryLabel(deanery.name);
  const edit = (params: Record<string, string>) => adminHref(assignment, "/admin/organisation", { ...params, ouvert: deanery.id });
  return (
    <ScopedAdminShell context={context}>
      <PageHeader title={name} back={{ href: adminHref(assignment, "/admin/organisation"), label: "Doyennés et paroisses" }}
        action={<>
          {context.canManageOrganisation && <><Link href={edit({ ajout: "paroisse" })} className={toolButtonClass}><AdminIcon name="plus" />Ajouter une paroisse ici</Link><Link href={edit({ modifier: deanery.id })} className={secondaryButtonClass}>Corriger le nom</Link></>}
          {context.canEditPublicPage && <Link href={adminHref(assignment, "/admin/page-publique", { type: "DOYENNE", lieu: deanery.id })} className={secondaryButtonClass}>Modifier la page publique</Link>}
        </>} />
      <div className="grid gap-6">
        <Panel shape="d" id="effectif" title="Effectif">
          <HeadcountFigures headcount={deanery.headcount} placeName={name} href={context.canReadPeople ? (branch) => countedMembersHref(assignment, { deaneryId: deanery.id }, branch) : undefined} />
        </Panel>
        <Panel flush id="paroisses" title={plural(deanery.parishes.length, "paroisse")}>
          {deanery.parishes.length ? <ul className={rowListClass}>{deanery.parishes.map((parish) => <li key={parish.id}>
            <Link href={adminHref(assignment, `/admin/organisation/paroisses/${parish.id}`)} className="flex min-h-16 items-center gap-4 px-5 pb-2 pt-4 transition-colors hover:bg-sable-100 focus-visible:-outline-offset-4 sm:px-7">
              <div className="min-w-0 flex-1"><h3 className="text-[17px] font-bold leading-snug text-marine-950">{parish.name}</h3><p className="text-[15px] leading-6">{parish.city}</p></div>
              <span className="shrink-0 text-right"><strong className="block text-[21px] font-extrabold leading-none tabular-nums text-marine-950">{parish.headcount.total.toLocaleString("fr-FR")}</strong><span className="text-[14px]">{parish.headcount.total > 1 ? "membres" : "membre"}</span></span>
              <ArrowIcon className="h-5 w-5 shrink-0" />
            </Link>
            {parish.headcount.total > 0 && <div className="px-5 pb-3 sm:px-7"><HeadcountFigures hideTotal headcount={parish.headcount} placeName={parish.name} href={context.canReadPeople ? (branch) => countedMembersHref(assignment, { parishId: parish.id }, branch) : undefined} /></div>}
          </li>)}</ul> : <EmptyState title="Aucune paroisse dans ce doyenné">{context.canManageOrganisation ? "Ajoutez une paroisse, ou corrigez une paroisse existante pour la rattacher à ce doyenné." : null}</EmptyState>}
        </Panel>
      </div>
    </ScopedAdminShell>
  );
}
