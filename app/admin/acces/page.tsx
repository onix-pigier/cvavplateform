import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getAdminContext, adminRoleLabels } from "@/lib/admin/context";
import { EmptyState, PageHeader, Panel, rowClass, rowListClass } from "@/components/admin/AdminUi";
import { formatDateTime } from "@/components/admin/format";
import { dangerButtonClass, secondaryButtonClass } from "@/components/portal/form-styles";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { InvitationForm } from "@/components/admin/InvitationForm";
import { inviterAssignment, listInvitableTargets } from "@/lib/google-auth/invitations";
import { invitableRolesFor } from "@/lib/google-auth/policy";
import { RecoveryAccessForm } from "@/components/admin/RecoveryAccessForm";
import { listRecoveryTargets } from "@/lib/recovery-access";
import { RECOVERY_MAX_DAYS } from "@/lib/recovery-policy";
import { revokeInvitationAction, revokeRecoveryAction } from "./actions";

export const dynamic = "force-dynamic";

const roleName = (code: string) => adminRoleLabels[code] ?? "Autre rôle";

function PersonLine({ name, username, detail }: { name: string; username: string; detail?: string }) {
  return <div className="min-w-0"><h3 className="text-[17px] font-bold leading-snug text-marine-950">{name}</h3><p className="text-[15px] leading-6">{[detail, `${detail ? "m" : "M"}atricule ${username}`].filter(Boolean).join(", ")}</p></div>;
}

export default async function AccessPage({ searchParams }: { searchParams: Promise<{ role?: string; scopeId?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const query = await searchParams;
  const assignment = inviterAssignment(session, query.role, query.scopeId);
  if (!assignment) redirect("/admin/dashboard");
  const context = await getAdminContext(session, assignment.roleCode, assignment.scopeId ?? undefined);
  if (!context) redirect("/admin/dashboard");
  const targets = await listInvitableTargets(assignment, session.accountId);
  const invitable = invitableRolesFor(assignment.roleCode).map(roleName);
  const isParishAdmin = assignment.roleCode === "ADMIN_PAROISSE";
  const recoveryTargets = isParishAdmin ? (await listRecoveryTargets(assignment, session.accountId)).filter((target) => !target.googleLinked) : [];

  return (
    <ScopedAdminShell context={context}>
      <PageHeader title="Accès des responsables" intro={`Invitez une personne à se connecter avec son compte Google. Rôles que vous pouvez inviter : ${[...new Set(invitable)].join(", ").toLocaleLowerCase("fr")}.`} />
      <div className="grid gap-6">
        <Panel flush id="invitations" title="Connexion avec Google" intro="La personne doit utiliser exactement l’adresse que vous indiquez ici.">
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

        {isParishAdmin && <Panel flush id="acces-secours" title="Accès de secours des responsables" shape="b" intro={`Pour un responsable sans compte Google. Le code ne permet que de faire l’appel de son équipe, pendant ${RECOVERY_MAX_DAYS} jours au plus. Il s’arrête dès que la personne lie un compte Google. Si votre connexion date de plus de 15 minutes, elle vous sera redemandée.`}>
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
