import { redirect } from "next/navigation";
import Link from "next/link";
import { getSession } from "@/lib/auth";
import { getAdminContext } from "@/lib/admin/context";
import { adminHref } from "@/lib/admin/nav";
import { requestStatusToDecide } from "@/lib/admin/nav-counts";
import { getCertificateQueue } from "@/lib/admin/portal-data";
import { EmptyState, Notice, PageHeader, Pagination, Panel, rowClass, rowListClass, ScopeInputs } from "@/components/admin/AdminUi";
import { formatDate, requestStatusBadges } from "@/components/admin/format";
import { fieldClass, labelClass, textLinkClass, toolButtonClass } from "@/components/portal/form-styles";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { RequestDecisionActions } from "@/components/requests/RequestDecisionActions";

export const dynamic = "force-dynamic";
const ALL = "TOUTES";

export default async function AdminRequestsPage({ searchParams }: { searchParams: Promise<{ role?: string; scopeId?: string; status?: string; page?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const query = await searchParams;
  const context = await getAdminContext(session, query.role, query.scopeId);
  if (!context) redirect("/espace");
  const { assignment } = context;
  const page = Math.max(1, Number.parseInt(query.page ?? "1", 10) || 1);
  // Sans choix, la page montre ce que le rôle doit décider : le même nombre que dans le menu.
  const toDecide = requestStatusToDecide[assignment.roleCode];
  const status = query.status || toDecide || ALL;
  const result = await getCertificateQueue(context, { status: status === ALL ? undefined : status, page });

  return (
    <ScopedAdminShell context={context}>
      <PageHeader title="Demandes à valider" intro="Attestations demandées par les membres et autorisations d’activité." />
      {!result ? <Notice>Votre rôle ne donne pas accès aux demandes.</Notice> : <>
        <form action="/admin/demandes" className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end">
          <ScopeInputs assignment={assignment} />
          <div className="sm:w-80"><label htmlFor="demandes-etat" className={labelClass}>Afficher</label><select id="demandes-etat" key={status} name="status" defaultValue={status} className={fieldClass()}>
            <option value={ALL}>Toutes les demandes</option>
            <option value="PENDING">En attente de la paroisse{toDecide === "PENDING" ? " (à vous)" : ""}</option>
            <option value="SECTION_APPROVED">En attente du doyenné{toDecide === "SECTION_APPROVED" ? " (à vous)" : ""}</option>
            <option value="DOYENNE_APPROVED">En attente du diocèse{toDecide === "DOYENNE_APPROVED" ? " (à vous)" : ""}</option>
            <option value="APPROVED">Validées</option>
            <option value="ISSUED">Attestations délivrées</option>
            <option value="REJECTED">Refusées</option>
          </select></div>
          <button className={`${toolButtonClass} min-h-12`}>Afficher</button>
        </form>
        <Panel flush id="demandes" title={`${result.total.toLocaleString("fr-FR")} ${result.total > 1 ? "demandes" : "demande"}`}>
          {result.items.length ? <ul className={rowListClass}>{result.items.map((item) => {
            const badge = requestStatusBadges[item.status];
            return <li key={item.id} className={rowClass}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-[17px] font-bold leading-snug text-marine-950">{item.requester.firstName} {item.requester.lastName}</h3>
                  <p className="mt-0.5 text-[15px] leading-6">{item.requestType.name}{item.activity && <> : <Link href={adminHref(assignment, `/admin/activites/${item.activity.id}`)} className={textLinkClass}>{item.activity.name}</Link></>}</p>
                  <p className="text-[15px] leading-6">{[item.requester.memberships[0]?.paroisse.name, `envoyée le ${formatDate(item.createdAt)}`].filter(Boolean).join(", ")}</p>
                </div>
                <span className="flex flex-wrap gap-2">{item.escalated && <StatusBadge tone="danger">En retard</StatusBadge>}<StatusBadge tone={badge.tone}>{badge.label}</StatusBadge></span>
              </div>
              <RequestDecisionActions requestId={item.id} status={item.status} requiredValidationLevel={item.requiredValidationLevel} roleCode={assignment.roleCode} />
            </li>;
          })}</ul> : <EmptyState title={status === toDecide ? "Aucune demande n’attend votre décision" : "Aucune demande dans cette catégorie"}>Choisissez « Toutes les demandes » pour revoir celles déjà traitées.</EmptyState>}
          <Pagination page={page} pageCount={result.pageCount} href={(target) => adminHref(assignment, "/admin/demandes", { status, page: target })} />
        </Panel>
      </>}
    </ScopedAdminShell>
  );
}
