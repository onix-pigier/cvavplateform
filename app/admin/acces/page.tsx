import Link from "next/link";
import type { Route } from "next";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getAdminContext, adminRoleLabels } from "@/lib/admin/context";
import { adminHref } from "@/lib/admin/nav";
import { listStaff } from "@/lib/admin/staff";
import { AdminIcon } from "@/components/admin/AdminIcons";
import { EmptyState, PageHeader, Panel, rowClass, rowListClass, ScopeInputs } from "@/components/admin/AdminUi";
import { formatDateTime } from "@/components/admin/format";
import { dangerButtonClass, fieldClass, labelClass, secondaryButtonClass, textLinkClass, toolButtonClass } from "@/components/portal/form-styles";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { RemoveStaffRole } from "@/components/admin/RemoveStaffRole";
import { GoogleSettingsForm } from "@/components/admin/GoogleSettingsForm";
import { InvitationForm } from "@/components/admin/InvitationForm";
import { inviterAssignment, listInvitableTargets } from "@/lib/google-auth/invitations";
import { STAFF_ROLES } from "@/lib/google-auth/policy";
import { getGoogleSettings } from "@/lib/google-auth/settings";
import { RecoveryAccessForm } from "@/components/admin/RecoveryAccessForm";
import { listRecoveryTargets } from "@/lib/recovery-access";
import { RECOVERY_MAX_DAYS } from "@/lib/recovery-policy";
import { revokeInvitationAction, revokeRecoveryAction } from "./actions";

export const dynamic = "force-dynamic";

const roleName = (code: string) => adminRoleLabels[code] ?? "Autre rôle";

function PersonLine({ name, username, detail, href }: { name: string; username: string; detail?: string; href?: Route }) {
  return <div className="min-w-0"><h3 className="text-[17px] font-bold leading-snug text-marine-950">{href ? <Link href={href} className={textLinkClass}>{name}</Link> : name}</h3>{detail && <p className="text-[15px] leading-6">{detail}</p>}<p className="text-[15px] leading-6">Identifiant {username}</p></div>;
}

export default async function AccessPage({ searchParams }: { searchParams: Promise<{ role?: string; scopeId?: string; q?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const query = await searchParams;
  const assignment = inviterAssignment(session, query.role, query.scopeId);
  if (!assignment) redirect("/admin/dashboard");
  const context = await getAdminContext(session, assignment.roleCode, assignment.scopeId ?? undefined);
  if (!context) redirect("/admin/dashboard");
  const search = query.q?.trim() ?? "";
  const [staff, targets] = await Promise.all([listStaff(context, search), listInvitableTargets(assignment, session.accountId)]);
  const googleSettings = context.isDiocesanAdmin ? await getGoogleSettings(assignment.scopeId!) : null;
  const isParishAdmin = assignment.roleCode === "ADMIN_PAROISSE";
  const recoveryTargets = isParishAdmin ? (await listRecoveryTargets(assignment, session.accountId)).filter((target) => !target.googleLinked) : [];

  return (
    <ScopedAdminShell context={context}>
      <PageHeader title="Comptes et accès" intro="Les personnes qui gèrent un lieu ou une section, et leur façon de se connecter." action={context.assignableRoles.length > 0 && <Link href={adminHref(assignment, "/admin/acces/nouveau")} className={toolButtonClass}><AdminIcon name="plus" />Créer un compte</Link>} />
      <div className="grid gap-6">
        <Panel flush id="encadrement" title="Encadrement" shape="d">
          <form action="/admin/acces" className="flex flex-col gap-3 px-5 pb-5 sm:flex-row sm:items-end sm:px-7">
            <ScopeInputs assignment={assignment} />
            <div className="min-w-0 flex-1 sm:max-w-md"><label htmlFor="filtre-encadrement" className={labelClass}>Chercher une personne</label><input id="filtre-encadrement" name="q" defaultValue={search} maxLength={80} autoComplete="off" className={fieldClass()} /></div>
            <div className="flex gap-2"><button className={`${toolButtonClass} min-h-12`}>Chercher</button>{search && <Link href={adminHref(assignment, "/admin/acces")} className={`${secondaryButtonClass} min-h-12`}>Tout afficher</Link>}</div>
          </form>
          {staff.length ? <ul className={`${rowListClass} !border-t`}>{staff.map((row) => <li key={row.userRoleId} className={`${rowClass} flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between`}>
            <PersonLine name={row.name} username={row.username} detail={`${roleName(row.roleCode)}, ${row.place}`} href={context.canReadPeople ? adminHref(assignment, `/admin/personnes/${row.personId}`) : undefined} />
            {row.canRemove && <div className="shrink-0"><RemoveStaffRole assignment={assignment} userRoleId={row.userRoleId} name={row.name} role={roleName(row.roleCode)} /></div>}
          </li>)}</ul> : <div className="border-t border-marine-900/10"><EmptyState title={search ? "Personne ne correspond" : "Aucun compte d’encadrement"}>{search ? "Vérifiez l’orthographe, ou affichez toute la liste." : "Créez un premier compte pour une personne qui gère un lieu ou une section."}</EmptyState></div>}
        </Panel>

        <Panel flush id="invitations" title="Connexion avec Google" intro="La personne doit utiliser exactement l’adresse que vous indiquez ici. Si votre connexion date de plus de 15 minutes, elle vous sera redemandée.">
          {targets.length === 0
            ? <EmptyState title="Personne à inviter">Une personne apparaît ici quand elle a un compte et un rôle de responsable.</EmptyState>
            : <ul className={rowListClass}>{targets.map((target) => <li key={target.accountId} className={`${rowClass} grid gap-4`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <PersonLine name={target.name} username={target.username} detail={[...new Set(target.roles.map((role) => roleName(role.roleCode)))].join(", ")} />
                <StatusBadge tone={target.googleEmail ? "positive" : target.pendingInvitation ? "info" : "neutral"}>{target.googleEmail ? "Google lié" : target.pendingInvitation ? "Invitation envoyée" : "À inviter"}</StatusBadge>
              </div>
              {target.googleEmail
                ? <p className="break-all text-[15px]">Se connecte avec {target.googleEmail}</p>
                : <>
                  {target.pendingInvitation && <div className="flex flex-wrap items-center gap-3 text-[15px] leading-6">
                    <span className="min-w-0 break-words">Invitation pour {target.pendingInvitation.email}, valable jusqu’au {formatDateTime(target.pendingInvitation.expiresAt)}.</span>
                    <form action={revokeInvitationAction}>
                      <input type="hidden" name="accountId" value={target.accountId} />
                      <input type="hidden" name="role" value={assignment.roleCode} />
                      <input type="hidden" name="scopeId" value={assignment.scopeId ?? ""} />
                      <button type="submit" className={secondaryButtonClass}>Annuler l’invitation</button>
                    </form>
                  </div>}
                  <InvitationForm accountId={target.accountId} name={target.name} role={assignment.roleCode} scopeId={assignment.scopeId ?? ""} />
                </>}
            </li>)}</ul>}
        </Panel>

        {googleSettings && <Panel id="reglages-connexion" title="Règles de connexion" shape="b" intro="Pour tout l’encadrement du diocèse. Les responsables de section et les militants ne sont jamais concernés.">
          <GoogleSettingsForm assignment={assignment} settings={googleSettings} roles={[...STAFF_ROLES].map((code) => ({ code, label: roleName(code) }))} />
        </Panel>}

        {isParishAdmin && <Panel flush id="acces-secours" title="Accès de secours des responsables" shape="b" intro={`Pour un responsable sans compte Google. Le code ne permet que de faire l’appel de sa section, pendant ${RECOVERY_MAX_DAYS} jours au plus. Il s’arrête dès que la personne lie un compte Google. Si votre connexion date de plus de 15 minutes, elle vous sera redemandée.`}>
          {recoveryTargets.length === 0
            ? <EmptyState title="Aucun responsable sans compte Google">Il n’y a pas de code à délivrer dans votre paroisse.</EmptyState>
            : <ul className={rowListClass}>{recoveryTargets.map((target) => <li key={target.accountId} className={`${rowClass} grid gap-4`}>
              <PersonLine name={target.name} username={target.username} />
              {target.activeAccess && <div className="flex flex-wrap items-center gap-3 text-[15px] leading-6">
                <span>Code valable jusqu’au {formatDateTime(target.activeAccess.expiresAt)}, {target.activeAccess.lastUsedAt ? `utilisé le ${formatDateTime(target.activeAccess.lastUsedAt)}` : "jamais utilisé"}. Motif : {target.activeAccess.reason}</span>
                <form action={revokeRecoveryAction}>
                  <input type="hidden" name="accountId" value={target.accountId} />
                  <input type="hidden" name="scopeId" value={assignment.scopeId ?? ""} />
                  <button type="submit" className={dangerButtonClass}>Révoquer le code</button>
                </form>
              </div>}
              <RecoveryAccessForm accountId={target.accountId} name={target.name} scopeId={assignment.scopeId ?? ""} replaces={Boolean(target.activeAccess)} />
            </li>)}</ul>}
        </Panel>}
      </div>
    </ScopedAdminShell>
  );
}
