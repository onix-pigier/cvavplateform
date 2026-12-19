import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getAdminContext, adminRoleLabels } from "@/lib/admin/context";
import { scopeLabel } from "@/lib/admin/territory";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";
import { InvitationForm } from "@/components/admin/InvitationForm";
import { inviterAssignment, listInvitableTargets } from "@/lib/google-auth/invitations";
import { invitableRolesFor } from "@/lib/google-auth/policy";
import { RecoveryAccessForm } from "@/components/admin/RecoveryAccessForm";
import { listRecoveryTargets } from "@/lib/recovery-access";
import { RECOVERY_MAX_DAYS } from "@/lib/recovery-policy";
import { revokeInvitationAction, revokeRecoveryAction } from "./actions";

export const dynamic = "force-dynamic";

const dateFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Abidjan" });

export default async function AccessPage({ searchParams }: { searchParams: Promise<{ role?: string; scopeId?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const query = await searchParams;
  const assignment = inviterAssignment(session, query.role, query.scopeId);
  if (!assignment) redirect("/admin/dashboard");
  const context = await getAdminContext(session, assignment.roleCode, assignment.scopeId ?? undefined);
  if (!context) redirect("/admin/dashboard");
  const targets = await listInvitableTargets(assignment, session.accountId);
  const invitable = invitableRolesFor(assignment.roleCode).map((code) => adminRoleLabels[code] ?? code);
  const recoveryTargets = assignment.roleCode === "ADMIN_PAROISSE" ? (await listRecoveryTargets(assignment, session.accountId)).filter((target) => !target.googleLinked) : [];

  return (
    <ScopedAdminShell roleCode={context.assignment.roleCode} roleLabel={context.roleLabel} scopeLabel={scopeLabel(context.assignment.scopeType)} userName={context.userName} scopeId={context.assignment.scopeId} canCreateMilitants={context.canCreateMilitants} canReviewPreRegistrations={context.canReviewPreRegistrations} canReadOrganisation={context.canReadOrganisation} canReadPeople={context.canReadPeople} canReadActivities={context.canReadActivities} canReadRequests={context.canReadRequests} canReadAudit={context.canReadAudit}>
      <div className="mx-auto max-w-5xl">
        <Link href="/admin/dashboard" className="text-sm font-semibold text-primary hover:underline">← Administration</Link>
        <h1 className="mt-6 font-headline-lg text-headline-lg text-primary">Accès des responsables</h1>
        <p className="mt-3 max-w-2xl leading-7 text-on-surface-variant">Invitez un responsable de votre périmètre à lier son compte Google. Vous pouvez inviter : {invitable.join(", ")}. L’adresse Google utilisée devra être exactement celle de l’invitation.</p>

        {targets.length === 0
          ? <p className="mt-8 rounded-2xl border border-outline-variant bg-surface-container-lowest p-6 text-on-surface-variant">Aucun responsable à inviter dans votre périmètre. Les rôles s’attribuent d’abord depuis la fiche de la personne.</p>
          : <ul className="mt-8 divide-y divide-outline-variant overflow-hidden rounded-2xl border border-outline-variant bg-surface-container-lowest">
            {targets.map((target) => <li key={target.accountId} className="grid gap-3 p-4 sm:px-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-semibold text-primary">{target.name} <span className="text-xs font-normal text-on-surface-variant">· {target.username}</span></p>
                <p className="text-xs text-on-surface-variant">{target.roles.map((role) => adminRoleLabels[role.roleCode] ?? role.roleCode).join(" · ")}</p>
              </div>
              {target.googleEmail
                ? <p className="text-sm text-on-surface-variant">Google lié : {target.googleEmail}</p>
                : <>
                  {target.pendingInvitation && <div className="flex flex-wrap items-center gap-3 text-sm text-on-surface-variant">
                    <span>Invitation en attente pour {target.pendingInvitation.email}, jusqu’au {dateFormat.format(target.pendingInvitation.expiresAt)}.</span>
                    <form action={revokeInvitationAction}>
                      <input type="hidden" name="accountId" value={target.accountId} />
                      <input type="hidden" name="role" value={assignment.roleCode} />
                      <input type="hidden" name="scopeId" value={assignment.scopeId ?? ""} />
                      <button type="submit" className="min-h-10 rounded-full border border-outline px-4 text-sm font-semibold text-primary hover:bg-surface-container-low">Annuler l’invitation</button>
                    </form>
                  </div>}
                  <InvitationForm accountId={target.accountId} name={target.name} role={assignment.roleCode} scopeId={assignment.scopeId ?? ""} />
                </>}
            </li>)}
          </ul>}

        {assignment.roleCode === "ADMIN_PAROISSE" && <section aria-labelledby="acces-secours" className="mt-12">
          <h2 id="acces-secours" className="font-title-lg text-title-lg text-primary">Accès de secours des responsables de section</h2>
          <p className="mt-2 max-w-2xl leading-7 text-on-surface-variant">Pour un responsable de section de votre paroisse qui n’a pas de compte Google. Le code permet seulement l’appel des activités de son équipe, par sessions de 4 heures, pendant {RECOVERY_MAX_DAYS} jours au plus. Délivrance, connexions et pointages sont journalisés ; le code est révoqué dès que la personne lie un compte Google. Une connexion de moins de 15 minutes est demandée pour délivrer un code.</p>
          {recoveryTargets.length === 0
            ? <p className="mt-6 rounded-2xl border border-outline-variant bg-surface-container-lowest p-6 text-on-surface-variant">Aucun responsable de section sans compte Google dans votre paroisse.</p>
            : <ul className="mt-6 divide-y divide-outline-variant overflow-hidden rounded-2xl border border-outline-variant bg-surface-container-lowest">
              {recoveryTargets.map((target) => <li key={target.accountId} className="grid gap-3 p-4 sm:px-5">
                <p className="font-semibold text-primary">{target.name} <span className="text-xs font-normal text-on-surface-variant">· {target.username}</span></p>
                {target.activeAccess && <div className="flex flex-wrap items-center gap-3 text-sm text-on-surface-variant">
                  <span>Code actif jusqu’au {dateFormat.format(target.activeAccess.expiresAt)} · {target.activeAccess.lastUsedAt ? `dernière connexion le ${dateFormat.format(target.activeAccess.lastUsedAt)}` : "jamais utilisé"} · motif : {target.activeAccess.reason}</span>
                  <form action={revokeRecoveryAction}>
                    <input type="hidden" name="accountId" value={target.accountId} />
                    <input type="hidden" name="scopeId" value={assignment.scopeId ?? ""} />
                    <button type="submit" className="min-h-10 rounded-full border border-error px-4 text-sm font-semibold text-error hover:bg-error-container/60">Révoquer le code</button>
                  </form>
                </div>}
                <RecoveryAccessForm accountId={target.accountId} name={target.name} scopeId={assignment.scopeId ?? ""} replaces={Boolean(target.activeAccess)} />
              </li>)}
            </ul>}
        </section>}
      </div>
    </ScopedAdminShell>
  );
}
