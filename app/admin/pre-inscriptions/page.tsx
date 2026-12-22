import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PreRegistrationQueue } from "@/components/registration/PreRegistrationQueue";
import { ScopedAdminShell } from "@/components/dashboard/ScopedAdminShell";
import { getAdminContext } from "@/lib/admin/context";
import { PageHeader } from "@/components/admin/AdminUi";
import { deaneryLabel } from "@/components/admin/format";
import { normalizePhoneDigits } from "@/lib/members/pre-registration-matching";
import { administeredDeaneryIds, administeredParishIds, isDiocesanArbiter } from "@/lib/members/pre-registration-review";

export const dynamic = "force-dynamic";

export default async function PreRegistrationPage({ searchParams }: { searchParams: Promise<{ role?: string; scopeId?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const isSuperAdmin = isDiocesanArbiter(session.roles);
  // Un admin de doyenné décide comme l'admin paroisse, pour les seules paroisses de son doyenné.
  const deaneryIds = administeredDeaneryIds(session.roles);
  const deaneryParishes = deaneryIds.length ? await prisma.paroisse.findMany({ where: { doyenneId: { in: deaneryIds } }, select: { id: true } }) : [];
  const adminParishIds = [...new Set([...administeredParishIds(session.roles), ...deaneryParishes.map((parish) => parish.id)])];
  const chefSectionIds = session.roles.filter((role) => role.roleCode === "CHEF" && role.scopeType === "SECTION" && role.scopeId).map((role) => role.scopeId as string);
  const isChef = chefSectionIds.length > 0;
  const chefSections = isChef ? await prisma.section.findMany({ where: { id: { in: chefSectionIds }, isActive: true }, select: { paroisseId: true } }) : [];
  const parishIds = [...new Set([...adminParishIds, ...chefSections.map((section) => section.paroisseId)])];
  if (!isSuperAdmin && !parishIds.length) redirect("/espace");
  const { role, scopeId } = await searchParams;
  const context = await getAdminContext(session, role, scopeId);
  if (!context) redirect("/espace");

  const requests = await prisma.preRegistration.findMany({
    where: {
      status: { in: isSuperAdmin ? ["PENDING", "IN_REVIEW", "PENDING_PROPOSAL", "ARBITRATION"] : ["PENDING", "IN_REVIEW", "PENDING_PROPOSAL"] },
      ...(isSuperAdmin ? {} : { requestedParishId: { in: parishIds } }),
    },
    include: {
      requestedParish: { select: { id: true, name: true, doyenne: { select: { name: true } } } },
      originParish: { select: { name: true, doyenne: { select: { name: true } } } },
    },
    orderBy: [{ status: "asc" }, { createdAt: "asc" }],
  });
  const arbitrationCandidates = new Map(await Promise.all(requests
    .filter((request) => isSuperAdmin && request.status === "ARBITRATION" && request.kind === "NEW_MEMBER")
    .map(async (request) => {
      const candidates = await prisma.person.findMany({
        where: { id: { in: (await prisma.$queryRaw<{ id: string }[]>`
          SELECT p.id
          FROM persons p
          WHERE p.status = 'ACTIVE'
            AND (
              (LOWER(p."firstName") = LOWER(${request.firstName}) AND LOWER(p."lastName") = LOWER(${request.lastName}) AND p."birthDate" = ${request.birthDate.toISOString().slice(0, 10)}::date)
              OR (${request.phone.replace(/\D/g, "").length >= 8} AND CASE WHEN regexp_replace(COALESCE(p.phone, ''), '[^0-9]', '', 'g') LIKE '00%'
                THEN substring(regexp_replace(COALESCE(p.phone, ''), '[^0-9]', '', 'g') FROM 3)
                ELSE regexp_replace(COALESCE(p.phone, ''), '[^0-9]', '', 'g') END = ${request.phone.replace(/\D/g, "").replace(/^00/, "")})
              OR (${Boolean(request.email)} AND LOWER(COALESCE(p.email, '')) = LOWER(${request.email ?? ""}))
            )
          LIMIT 20
        `).map((candidate) => candidate.id) } },
        include: { account: { select: { username: true } }, memberships: { where: { isActive: true }, include: { paroisse: { select: { name: true } } } } },
      });
      return [request.id, candidates.map((person) => ({
        id: person.id,
        label: `${person.firstName} ${person.lastName}`,
        matchReason: person.firstName.trim().toLocaleLowerCase("fr-FR") === request.firstName.trim().toLocaleLowerCase("fr-FR") && person.lastName.trim().toLocaleLowerCase("fr-FR") === request.lastName.trim().toLocaleLowerCase("fr-FR") && person.birthDate.toISOString().slice(0, 10) === request.birthDate.toISOString().slice(0, 10) ? "même nom et même naissance" : normalizePhoneDigits(person.phone) === normalizePhoneDigits(request.phone) ? "même téléphone" : "même e-mail",
        parish: person.memberships.map((membership) => membership.paroisse.name).join(", ") || "Sans paroisse",
        memberNumber: person.account?.username ?? "Sans compte",
        maskedPhone: person.phone ? `•••• ${person.phone.replace(/\D/g, "").slice(-4)}` : "Téléphone non renseigné",
      }))] as const;
    })));
  const targetParishIds = [...new Set(requests.map((request) => request.requestedParishId))];
  const sections = await prisma.section.findMany({
    where: { paroisseId: { in: targetParishIds }, isActive: true },
    include: { teams: { where: { isActive: true }, select: { id: true, name: true } } },
    orderBy: { name: "asc" },
  });
  const sectionOptions = sections.map((section) => ({ id: section.id, parishId: section.paroisseId, name: section.name, teams: section.teams }));

  return <ScopedAdminShell context={context}>
      <PageHeader title="Pré-inscriptions" intro={isSuperAdmin || adminParishIds.length ? "Vérifiez l’identité de la personne, choisissez sa section, puis approuvez ou refusez." : "Proposez l’entrée de la personne dans la section : la paroisse prend ensuite la décision."} action={<p className="text-[17px] font-bold tabular-nums text-marine-950">{requests.length} dossier{requests.length === 1 ? "" : "s"} à examiner</p>} />
      <PreRegistrationQueue requests={requests.map((request) => ({
        id: request.id, referenceCode: request.referenceCode, kind: request.kind, status: request.status,
        matchedPersonId: request.matchedPersonId,
        arbitrationCandidates: arbitrationCandidates.get(request.id) ?? [],
        proposalSectionId: request.proposalSectionId, proposalTeamId: request.proposalTeamId, proposalNote: request.proposalDecisionNote,
        firstName: request.firstName, lastName: request.lastName, birthDate: request.birthDate.toISOString().slice(0, 10), sex: request.sex,
        phone: request.phone, email: request.email, guardianFirstName: request.guardianFirstName, guardianLastName: request.guardianLastName,
        guardianPhone: request.guardianPhone, guardianRelationship: request.guardianRelationship,
        originParish: request.originParish?.name ?? null, originDeanery: request.originParish ? deaneryLabel(request.originParish.doyenne.name) : null, originMemberNumber: request.originMemberNumber,
        requestedParishId: request.requestedParishId, requestedParish: request.requestedParish.name,
        doyenne: deaneryLabel(request.requestedParish.doyenne.name), possibleDuplicate: request.possibleDuplicate,
        createdAt: request.createdAt.toISOString(),
      }))} sections={sectionOptions} isSuperAdmin={isSuperAdmin} adminParishIds={adminParishIds} isChef={isChef} />
  </ScopedAdminShell>;
}
