import type { Prisma } from "@/lib/generated/prisma/client";
import { preRegistrationRecipients } from "@/lib/members/pre-registration-review";

type Parish = { id: string; doyenneId: string };

/** Admin de la paroisse, responsables de ses sections, admin de son doyenné ; le diocèse à défaut ou en arbitrage. */
export async function parishRecipients(tx: Prisma.TransactionClient, parish: Parish, arbitration: boolean) {
  const approvers = await tx.userRole.findMany({
    where: { endDate: null, role: { code: { in: ["ADMIN_PAROISSE", "CHEF", "ADMIN_DOYENNE", "SUPER_ADMIN"] } }, account: { status: "ACTIVE", person: { status: "ACTIVE" } } },
    select: { accountId: true, role: { select: { code: true } }, scopeType: true, scopeId: true },
  });
  const sectionIds = approvers.filter((role) => role.role.code === "CHEF" && role.scopeType === "SECTION" && role.scopeId).map((role) => role.scopeId as string);
  const parishSections = sectionIds.length ? await tx.section.findMany({ where: { id: { in: sectionIds }, paroisseId: parish.id }, select: { id: true } }) : [];
  return preRegistrationRecipients(
    approvers.map((role) => ({ accountId: role.accountId, roleCode: role.role.code, scopeType: role.scopeType, scopeId: role.scopeId })),
    parish, new Set(parishSections.map((section) => section.id)), arbitration,
  );
}

/**
 * Lieux de la paroisse quittée : paroisse, sections, équipes, activités non terminées qui s'y tiennent,
 * et doyenné s'il change.
 */
async function originScopes(tx: Prisma.TransactionClient, origin: Parish, destination: Parish) {
  const [sections, teams] = await Promise.all([
    tx.section.findMany({ where: { paroisseId: origin.id }, select: { id: true } }),
    tx.team.findMany({ where: { section: { paroisseId: origin.id } }, select: { id: true } }),
  ]);
  const sectionIds = sections.map((section) => section.id);
  const teamIds = teams.map((team) => team.id);
  const places = [
    { scopeType: "PAROISSE" as const, scopeId: origin.id },
    { scopeType: "SECTION" as const, scopeId: { in: sectionIds } },
    { scopeType: "EQUIPE" as const, scopeId: { in: teamIds } },
  ];
  const activities = await tx.activity.findMany({ where: { status: { in: ["PLANNED", "ONGOING"] }, OR: places }, select: { id: true, status: true } });
  return {
    teamIds,
    plannedActivityIds: activities.filter((activity) => activity.status === "PLANNED").map((activity) => activity.id),
    scopes: [
      ...places,
      { scopeType: "ACTIVITY" as const, scopeId: { in: activities.map((activity) => activity.id) } },
      ...(origin.doyenneId !== destination.doyenneId ? [{ scopeType: "DOYENNE" as const, scopeId: origin.doyenneId }] : []),
    ],
  };
}

/**
 * Rôle ou mandat encore actif dans la paroisse quittée (voir originScopes).
 * Le changement est refusé tant qu'il en reste : leur retrait passe par l'écran des accès, qui ferme aussi les sessions.
 */
export async function holdsDutiesInParish(tx: Prisma.TransactionClient, personId: string, origin: Parish, destination: Parish) {
  const { scopes } = await originScopes(tx, origin, destination);
  const current = { OR: [{ endDate: null }, { endDate: { gt: new Date() } }] };
  const [role, mandate] = await Promise.all([
    tx.userRole.findFirst({ where: { account: { personId }, AND: [current, { OR: scopes }] }, select: { id: true } }),
    tx.mandate.findFirst({ where: { personId, status: "ACTIVE", AND: [current, { OR: scopes }] }, select: { id: true } }),
  ]);
  return Boolean(role || mandate);
}

/**
 * Clôt l'adhésion quittée et ce qui gardait la fiche visible là-bas : responsabilités d'équipe, ancrages du registre,
 * inscriptions aux activités à venir. Les activités en cours ou terminées gardent la personne (appel, historique).
 */
export async function leaveParish(tx: Prisma.TransactionClient, personId: string, membershipId: string, origin: Parish, destination: Parish) {
  const now = new Date();
  const { teamIds, plannedActivityIds, scopes } = await originScopes(tx, origin, destination);
  await tx.membership.update({ where: { id: membershipId }, data: { isActive: false, endDate: now } });
  await tx.teamLeadership.updateMany({ where: { personId, endedAt: null, teamId: { in: teamIds } }, data: { endedAt: now } });
  await tx.personRegistryEntry.deleteMany({ where: { personId, OR: scopes } });
  await tx.activityParticipant.updateMany({ where: { personId, activityId: { in: plannedActivityIds }, status: { in: ["EXPECTED", "REGISTERED", "CONFIRMED"] } }, data: { status: "WITHDRAWN", withdrawnAt: now } });
}

/** La paroisse quittée est prévenue, sans lien : la fiche sort de son périmètre. */
export async function notifyParishLeft(tx: Prisma.TransactionClient, origin: Parish, message: string) {
  const recipients = await parishRecipients(tx, origin, false);
  if (recipients.size) await tx.notification.createMany({ data: [...recipients].map((accountId) => ({ accountId, type: "PRE_REGISTRATION_TRANSFER_OUT", message, targetLink: null })) });
}
