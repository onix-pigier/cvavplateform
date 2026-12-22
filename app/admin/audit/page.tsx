import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getAdminContext } from "@/lib/admin/context";
import { adminHref } from "@/lib/admin/nav";
import { AUDIT_CHECKS, getAuditRegistry } from "@/lib/admin/portal-data";
import { EmptyState, Notice, PageHeader, Pagination, Panel, rowListClass, ScopeInputs } from "@/components/admin/AdminUi";
import { auditActionGroups, auditActionLabel, auditEntityLabel, isAuditAction } from "@/components/admin/audit-labels";
import { formatDateTime } from "@/components/admin/format";
import { fieldClass, labelClass, textLinkClass, toolButtonClass } from "@/components/portal/form-styles";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";

export const dynamic = "force-dynamic";

export default async function AdminAuditPage({ searchParams }: { searchParams: Promise<{ role?: string; scopeId?: string; q?: string; from?: string; to?: string; page?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const query = await searchParams;
  const context = await getAdminContext(session, query.role, query.scopeId);
  if (!context) redirect("/espace");
  const parseDate = (value?: string, endOfDay = false) => {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
    const date = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : undefined;
  };
  const from = parseDate(query.from);
  const to = parseDate(query.to, true);
  const page = Math.max(1, Number.parseInt(query.page ?? "1", 10) || 1);
  const result = await getAuditRegistry(context, { query: query.q, from, to, page });
  const { assignment } = context;
  const filtered = Boolean(query.q || from || to);

  return (
    <ScopedAdminShell context={context}>
      <PageHeader title="Journal des actions" intro="Qui a fait quoi, et quand." />
      {!result ? <Notice>Le journal est réservé à l’administration diocésaine.</Notice> : <>
        <form className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_12rem_12rem_auto] xl:items-end">
          <ScopeInputs assignment={assignment} />
          <div className="min-w-0 sm:col-span-2 xl:col-span-1"><label htmlFor="journal-action" className={labelClass}>Action</label><select id="journal-action" key={query.q} name="q" defaultValue={query.q ?? ""} className={fieldClass()}>
            <option value="">Toutes les actions</option>
            {query.q && query.q !== AUDIT_CHECKS && !isAuditAction(query.q) && <option value={query.q}>Un seul dossier</option>}
            {auditActionGroups.map((group) => <optgroup key={group.label} label={group.label}>{group.options.map((option) => <option key={option.value} value={option.value}>{option.text}</option>)}</optgroup>)}
            <option value={AUDIT_CHECKS}>Droits vérifiés par le logiciel</option>
          </select></div>
          <div className="min-w-0"><label htmlFor="journal-du" className={labelClass}>Du</label><input id="journal-du" type="date" name="from" defaultValue={query.from} className={fieldClass()} /></div>
          <div className="min-w-0"><label htmlFor="journal-au" className={labelClass}>Au</label><input id="journal-au" type="date" name="to" defaultValue={query.to} className={fieldClass()} /></div>
          <div className="flex flex-wrap items-center gap-4"><button className={`${toolButtonClass} min-h-12`}>Filtrer</button>{filtered && <Link href={adminHref(assignment, "/admin/audit")} className={textLinkClass}>Tout afficher</Link>}</div>
        </form>
        <Panel flush id="journal" title={`${result.total.toLocaleString("fr-FR")} ${result.total > 1 ? "actions" : "action"}`}>
          {result.items.length ? <ul className={rowListClass}>{result.items.map((entry) => (
            <li key={entry.id} className="grid gap-x-5 gap-y-1 px-5 py-4 text-[15px] leading-6 sm:px-7 lg:grid-cols-[11rem_minmax(0,1fr)_minmax(0,1.6fr)_12rem] lg:items-center">
              <time dateTime={entry.timestamp.toISOString()} className="tabular-nums">{formatDateTime(entry.timestamp)}</time>
              <span className="min-w-0 break-words">{entry.account?.person ? `${entry.account.person.firstName} ${entry.account.person.lastName}` : "Compte inconnu ou plateforme"}</span>
              <strong className="min-w-0 break-words text-marine-950">{auditActionLabel(entry.action, query.q === AUDIT_CHECKS)}</strong>
              <Link href={adminHref(assignment, "/admin/audit", { q: entry.entityId })} className={textLinkClass} title="Voir toutes les actions sur ce dossier">{auditEntityLabel(entry.entityType)}<span className="sr-only">, voir toutes les actions sur ce dossier</span></Link>
            </li>
          ))}</ul> : <EmptyState title="Aucune action trouvée">Changez l’action ou les dates.</EmptyState>}
          <Pagination page={result.page} pageCount={result.pageCount} href={(target) => adminHref(assignment, "/admin/audit", { q: query.q, from: query.from, to: query.to, page: target })} />
        </Panel>
      </>}
    </ScopedAdminShell>
  );
}
