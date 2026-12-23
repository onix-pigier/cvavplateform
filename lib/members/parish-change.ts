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
 * Rôle ou mandat encore actif dans la paroisse quittée (paroisse, sections, équipes, et doyenné s'il change).
 * Le changement est refusé tant qu'il en reste : leur retrait passe par l'écran des accès, qui ferme aussi les sessions.
 */
export async function holdsDutiesInParish(tx: Prisma.TransactionClient, personId: string, origin: Parish, destination: Parish) {
  const [sections, teams] = await Promise.all([
    tx.section.findMany({ where: { paroisseId: origin.id }, select: { id: true } }),
    tx.team.findMany({ where: { section: { paroisseId: origin.id } }, select: { id: true } }),
  ]);
  const scopes: Prisma.UserRoleWhereInput[] = [
    { scopeType: "PAROISSE", scopeId: origin.id },
    { scopeType: "SECTION", scopeId: { in: sections.map((section) => section.id) } },
    { scopeType: "EQUIPE", scopeId: { in: teams.map((team) => team.id) } },
    ...(origin.doyenneId !== destination.doyenneId ? [{ scopeType: "DOYENNE" as const, scopeId: origin.doyenneId }] : []),
  ];
  const current = { OR: [{ endDate: null }, { endDate: { gt: new Date() } }] };
  const [role, mandate] = await Promise.all([
    tx.userRole.findFirst({ where: { account: { personId }, AND: [current, { OR: scopes }] }, select: { id: true } }),
    tx.mandate.findFirst({ where: { personId, status: "ACTIVE", AND: [current, { OR: scopes as Prisma.MandateWhereInput[] }] }, select: { id: true } }),
  ]);
  return Boolean(role || mandate);
}

/** La paroisse quittée est prévenue, sans lien : la fiche sort de son périmètre. */
export async function notifyParishLeft(tx: Prisma.TransactionClient, origin: Parish, message: string) {
  const recipients = await parishRecipients(tx, origin, false);
  if (recipients.size) await tx.notification.createMany({ data: [...recipients].map((accountId) => ({ accountId, type: "PRE_REGISTRATION_TRANSFER_OUT", message, targetLink: null })) });
}
