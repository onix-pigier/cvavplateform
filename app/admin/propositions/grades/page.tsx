import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getAdminContext } from "@/lib/admin/context";
import { adminHome, adminHref } from "@/lib/admin/nav";
import { prisma } from "@/lib/prisma";
import { EmptyState, PageHeader, Panel, rowClass, rowListClass } from "@/components/admin/AdminUi";
import { formatDate } from "@/components/admin/format";
import { textLinkClass } from "@/components/portal/form-styles";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";
import { GradeProposalDecision } from "@/components/registration/GradeProposalDecision";

export const dynamic = "force-dynamic";

export default async function GradeProposalsPage({ searchParams }: { searchParams: Promise<{ role?: string; scopeId?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const query = await searchParams;
  const context = await getAdminContext(session, query.role, query.scopeId);
  if (!context || context.assignment.roleCode !== "ADMIN_PAROISSE" || context.assignment.scopeType !== "PAROISSE" || !context.assignment.scopeId || !context.canReadPeople) redirect("/espace");
  const { assignment } = context;
  const parishId = context.assignment.scopeId;
  const proposals = await prisma.gradeProposal.findMany({
    where: { status: "PENDING", person: { memberships: { some: { paroisseId: parishId, isActive: true, endDate: null } } } },
    orderBy: { createdAt: "asc" },
    include: { grade: { select: { name: true } }, proposedBy: { select: { person: { select: { firstName: true, lastName: true } } } }, person: { select: { id: true, firstName: true, lastName: true, memberships: { where: { paroisseId: parishId, isActive: true, endDate: null }, take: 1, include: { team: { select: { name: true } }, section: { select: { name: true } } } } } } },
  });
  return (
    <ScopedAdminShell context={context}>
      <PageHeader title="Propositions de grade" back={{ href: adminHome(assignment), label: "Accueil" }} intro="Les responsables proposent, vous décidez pour la paroisse." />
      <Panel flush>
        {proposals.length ? <ul className={rowListClass}>{proposals.map((proposal) => {
          const membership = proposal.person.memberships[0];
          return <li key={proposal.id} className={`${rowClass} grid gap-4`}>
            <div>
              <h2 className="text-[17px] leading-snug text-marine-950"><Link href={adminHref(assignment, `/admin/personnes/${proposal.person.id}`)} className={textLinkClass}>{proposal.person.firstName} {proposal.person.lastName}</Link> : grade <strong>{proposal.grade.name}</strong></h2>
              <p className="mt-1 text-[15px] leading-6">{[membership?.section.name, membership?.team?.name].filter(Boolean).join(", ")}. Proposé par {proposal.proposedBy.person.firstName} {proposal.proposedBy.person.lastName} le {formatDate(proposal.createdAt)}.</p>
            </div>
            <GradeProposalDecision proposalId={proposal.id} parishId={parishId} />
          </li>;
        })}</ul> : <EmptyState title="Aucune proposition en attente">Les propositions des responsables arrivent ici et sur votre accueil.</EmptyState>}
      </Panel>
    </ScopedAdminShell>
  );
}
