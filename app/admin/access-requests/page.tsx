import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { updateAccessRequest } from "./actions";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";
import { getAdminContext } from "@/lib/admin/context";
import { TemporarySecretAction } from "@/components/admin/TemporarySecretAction";
import { EmptyState, PageHeader, Panel, rowClass, rowListClass } from "@/components/admin/AdminUi";
import { formatDateTime } from "@/components/admin/format";
import { secondaryButtonClass } from "@/components/portal/form-styles";
import { StatusBadge, type BadgeTone } from "@/components/dashboard/StatusBadge";

const badges: Record<string, { label: string; tone: BadgeTone }> = {
  NEW: { label: "Nouvelle", tone: "warning" },
  IN_REVIEW: { label: "En vérification", tone: "info" },
  TICKET_CREATED: { label: "Transmise à l’assistance", tone: "info" },
  CLOSED: { label: "Terminée", tone: "neutral" },
};

function StatusButton({ id, status, children }: { id: string; status: string; children: string }) {
  return <form action={updateAccessRequest}><input type="hidden" name="id" value={id} /><input type="hidden" name="status" value={status} /><button className={secondaryButtonClass}>{children}</button></form>;
}

export default async function AccessRequestsPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  const accessRole = session.roles.find((role) => role.roleCode === "SUPER_ADMIN" && role.scopeType === "DIOCESE")
    ?? session.roles.find((role) => role.roleCode === "ADMIN_PAROISSE" && role.scopeType === "PAROISSE" && role.scopeId);
  if (!accessRole) redirect("/admin/dashboard");
  const context = await getAdminContext(session, accessRole.roleCode, accessRole.scopeId ?? undefined);
  if (!context) redirect("/admin/dashboard");
  const isDiocesanAdmin = accessRole.roleCode === "SUPER_ADMIN";
  const now = new Date();
  const eligibleAccounts = await prisma.account.findMany({
    where: {
      status: "ACTIVE",
      person: { status: "ACTIVE", memberships: { some: { ...(isDiocesanAdmin ? {} : { paroisseId: accessRole.scopeId! }), isActive: true, startDate: { lte: now }, OR: [{ endDate: null }, { endDate: { gte: now } }] } } },
    },
    select: { username: true },
  });
  const eligibleUsernames = new Set(eligibleAccounts.map(({ username }) => username));
  const requests = await prisma.accountAccessRequest.findMany({
    where: isDiocesanAdmin ? undefined : { submittedIdentifier: { in: [...eligibleUsernames] } },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  const open = requests.filter((request) => request.status !== "CLOSED");
  const closed = requests.filter((request) => request.status === "CLOSED");

  return (
    <ScopedAdminShell context={context}>
      <PageHeader title="Mots de passe oubliés" intro="Appelez la personne pour vérifier que la demande vient d’elle. Le nouveau mot de passe remplace l’ancien et ferme ses connexions en cours." />
      <div className="grid gap-6">
        <Panel flush id="demandes-ouvertes" title="À traiter">
          {open.length ? <ul className={rowListClass}>{open.map((request) => {
            const eligible = eligibleUsernames.has(request.submittedIdentifier);
            const badge = badges[request.status] ?? { label: "À vérifier", tone: "neutral" as const };
            return <li key={request.id} id={request.id} className={`${rowClass} grid gap-4`}>
              <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><h3 className="break-words text-[17px] font-bold text-marine-950">{request.submittedIdentifier}</h3><p className="text-[15px] leading-6">Demande du <time dateTime={request.createdAt.toISOString()}>{formatDateTime(request.createdAt)}</time></p></div><StatusBadge tone={badge.tone}>{badge.label}</StatusBadge></div>
              {eligible ? <TemporarySecretAction requestId={request.id} /> : <p className="text-[15px] leading-6">Aucun compte actif ne porte cet identifiant. Vérifiez-le avec la personne, puis terminez la demande.</p>}
              <div className="flex flex-wrap gap-2">
                {request.status === "NEW" && <StatusButton id={request.id} status="IN_REVIEW">Je m’en occupe</StatusButton>}
                {request.status !== "TICKET_CREATED" && <StatusButton id={request.id} status="TICKET_CREATED">Transmise à l’assistance</StatusButton>}
                <StatusButton id={request.id} status="CLOSED">Terminer sans changer</StatusButton>
              </div>
            </li>;
          })}</ul> : <EmptyState title="Aucune demande en attente">Quand un membre oublie son mot de passe, sa demande arrive ici.</EmptyState>}
        </Panel>
        {closed.length > 0 && <Panel flush id="demandes-terminees" title="Terminées" shape="b"><ul className={rowListClass}>{closed.map((request) => <li key={request.id} id={request.id} className={`${rowClass} flex flex-wrap justify-between gap-2 text-[15px]`}><strong className="break-words text-marine-950">{request.submittedIdentifier}</strong><time dateTime={request.createdAt.toISOString()}>{formatDateTime(request.createdAt)}</time></li>)}</ul></Panel>}
      </div>
    </ScopedAdminShell>
  );
}
