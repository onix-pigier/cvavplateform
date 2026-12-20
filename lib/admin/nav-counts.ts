import "server-only";
import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/auth";
import type { AdminContext } from "@/lib/admin/context";
import { membershipScopeWhere } from "@/lib/admin/portal-data";
import { administeredDeaneryIds, administeredParishIds, isDiocesanArbiter, type RoleScope } from "@/lib/members/pre-registration-review";
import type { Prisma } from "@/lib/generated/prisma/client";

export type AdminNavCounts = { preRegistrations: number; requests: number; forgottenPasswords: number };

/** Étape que le rôle doit lui-même décider : c'est aussi le filtre « État » de /admin/demandes. */
export const requestStatusToDecide: Partial<Record<string, "PENDING" | "SECTION_APPROVED" | "DOYENNE_APPROVED">> = {
  ADMIN_PAROISSE: "PENDING", ADMIN_DOYENNE: "SECTION_APPROVED", SUPER_ADMIN: "DOYENNE_APPROVED",
};

/** Même file que /admin/pre-inscriptions, qui réunit tous les rôles de la session. */
function preRegistrationWhere(roles: RoleScope[]): Prisma.PreRegistrationWhereInput {
  if (isDiocesanArbiter(roles)) return { status: { in: ["PENDING", "IN_REVIEW", "PENDING_PROPOSAL", "ARBITRATION"] } };
  const teamIds = roles.filter((role) => role.roleCode === "CHEF" && role.scopeType === "EQUIPE" && role.scopeId).map((role) => role.scopeId as string);
  return {
    status: { in: ["PENDING", "IN_REVIEW", "PENDING_PROPOSAL"] },
    requestedParish: { OR: [
      { id: { in: administeredParishIds(roles) } },
      { doyenneId: { in: administeredDeaneryIds(roles) } },
      { sections: { some: { teams: { some: { id: { in: teamIds }, isActive: true } } } } },
    ] },
  };
}

/** Même file que /admin/access-requests, sans les demandes clôturées. */
async function forgottenPasswordWhere(roles: RoleScope[]): Promise<Prisma.AccountAccessRequestWhereInput | null> {
  const open = { status: { not: "CLOSED" } };
  if (isDiocesanArbiter(roles)) return open;
  const parishId = administeredParishIds(roles)[0];
  if (!parishId) return null;
  const now = new Date();
  const accounts = await prisma.account.findMany({
    where: {
      status: "ACTIVE",
      person: { status: "ACTIVE", memberships: { some: { paroisseId: parishId, isActive: true, startDate: { lte: now }, OR: [{ endDate: null }, { endDate: { gte: now } }] } } },
    },
    select: { username: true },
  });
  return { ...open, submittedIdentifier: { in: accounts.map(({ username }) => username) } };
}

export async function getAdminNavCounts(context: AdminContext): Promise<AdminNavCounts> {
  const { roleCode } = context.assignment;
  const roles = (await getSession())?.roles ?? [];
  const requestStatus = context.canReadRequests ? requestStatusToDecide[roleCode] : undefined;
  const passwordWhere = roleCode === "SUPER_ADMIN" || roleCode === "ADMIN_PAROISSE" ? await forgottenPasswordWhere(roles) : null;
  const [preRegistrations, requests, forgottenPasswords] = await Promise.all([
    context.canReviewPreRegistrations ? prisma.preRegistration.count({ where: preRegistrationWhere(roles) }) : 0,
    requestStatus ? prisma.certificateRequest.count({ where: { status: requestStatus, requester: { memberships: { some: membershipScopeWhere(context) } } } }) : 0,
    passwordWhere ? prisma.accountAccessRequest.count({ where: passwordWhere }) : 0,
  ]);
  return { preRegistrations, requests, forgottenPasswords };
}
