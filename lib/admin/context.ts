import "server-only";
import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/auth";
import { getMilitantCreationTargets } from "@/lib/members/militant-creation-targets";
import { getParishIdsForScope, getScopeName } from "@/lib/admin/territory";
import { authorize } from "@/lib/rbac/authorize";

export const adminRoleLabels: Record<string, string> = {
  SUPER_ADMIN: "Administrateur diocésain", ADMIN_DOYENNE: "Administrateur de doyenné", ADMIN_PAROISSE: "Administrateur paroissial",
  CHEF: "Responsable", CHEF_TERRAIN: "Responsable · accès de secours", AUMONIER_DIOCESE: "Aumônier diocésain", AUMONIER_DOYENNE: "Aumônier de doyenné",
  AUMONIER_PAROISSE: "Aumônier paroissial", PARRAIN_MARRAINE: "Parrain ou marraine",
};
export const adminRoleCodes = Object.keys(adminRoleLabels);

export async function getAdminContext(session: SessionPayload, requestedRole?: string, requestedScopeId?: string) {
  const assignments = session.roles.filter((role) => adminRoleCodes.includes(role.roleCode));
  const assignment = requestedRole
    ? assignments.find((role) => role.roleCode === requestedRole && (requestedScopeId === undefined || role.scopeId === (requestedScopeId || null)))
    : assignments[0];
  if (!assignment) return null;
  const describedAssignments = await Promise.all(assignments.map(async ({ roleCode, scopeType, scopeId }) => ({
    roleCode, roleLabel: adminRoleLabels[roleCode]!, scopeId, scopeName: await getScopeName(scopeType, scopeId),
  })));
  if (assignment.roleCode === "CHEF_TERRAIN") return recoveryContext(session, assignment, describedAssignments);
  const isDiocesanAdmin = assignment.roleCode === "SUPER_ADMIN" && assignment.scopeType === "DIOCESE" && Boolean(assignment.scopeId);
  const canOnOrganisation = async (actionCode: "CREATE" | "UPDATE") => isDiocesanAdmin
    && (await authorize({ resourceCode: "ORGANISATION", actionCode, targetScopeType: "DIOCESE", targetScopeId: assignment.scopeId! })).allowed;
  const [createOrganisation, updateOrganisation, parishIds, account, creationTargets, readOrganisation, readPeople, createPerson, updatePerson, manageMembership, createMandate, revokeMandate, createTeamLeadership, revokeTeamLeadership, readActivities, createActivity, readRequests] = await Promise.all([
    canOnOrganisation("CREATE"),
    canOnOrganisation("UPDATE"),
    getParishIdsForScope(assignment.scopeType, assignment.scopeId),
    prisma.account.findUnique({ where: { id: session.accountId }, select: { person: { select: { firstName: true, lastName: true } } } }),
    getMilitantCreationTargets(session),
    authorize({ resourceCode: "ORGANISATION", actionCode: "READ", targetScopeType: assignment.scopeType, targetScopeId: assignment.scopeId ?? "" }),
    authorize({ resourceCode: "PERSONNE", actionCode: "READ", targetScopeType: assignment.scopeType, targetScopeId: assignment.scopeId ?? "" }),
    authorize({ resourceCode: "PERSONNE", actionCode: "CREATE", targetScopeType: assignment.scopeType, targetScopeId: assignment.scopeId ?? "" }),
    authorize({ resourceCode: "PERSONNE", actionCode: "UPDATE", targetScopeType: assignment.scopeType, targetScopeId: assignment.scopeId ?? "" }),
    authorize({ resourceCode: "APPARTENANCE", actionCode: "CREATE", targetScopeType: assignment.scopeType, targetScopeId: assignment.scopeId ?? "" }),
    authorize({ resourceCode: "MANDAT", actionCode: "CREATE", targetScopeType: assignment.scopeType, targetScopeId: assignment.scopeId ?? "" }),
    authorize({ resourceCode: "MANDAT", actionCode: "REVOKE", targetScopeType: assignment.scopeType, targetScopeId: assignment.scopeId ?? "" }),
    authorize({ resourceCode: "RESPONSABILITE_EQUIPE", actionCode: "CREATE", targetScopeType: assignment.scopeType, targetScopeId: assignment.scopeId ?? "" }),
    authorize({ resourceCode: "RESPONSABILITE_EQUIPE", actionCode: "REVOKE", targetScopeType: assignment.scopeType, targetScopeId: assignment.scopeId ?? "" }),
    authorize({ resourceCode: "ACTIVITE", actionCode: "READ", targetScopeType: assignment.scopeType, targetScopeId: assignment.scopeId ?? "" }),
    authorize({ resourceCode: "ACTIVITE", actionCode: "CREATE", targetScopeType: assignment.scopeType, targetScopeId: assignment.scopeId ?? "" }),
    authorize({ resourceCode: "DEMANDE", actionCode: "READ", targetScopeType: assignment.scopeType, targetScopeId: assignment.scopeId ?? "" }),
  ]);
  return {
    assignment,
    assignments: describedAssignments,
    parishIds,
    userName: [account?.person.firstName, account?.person.lastName].filter(Boolean).join(" ") || session.username,
    roleLabel: adminRoleLabels[assignment.roleCode] ?? "Espace responsable",
    canCreateMilitants: creationTargets.length > 0,
    canCreatePerson: createPerson.allowed,
    canUpdateIdentity: ["SUPER_ADMIN", "ADMIN_DOYENNE", "ADMIN_PAROISSE"].includes(assignment.roleCode) && updatePerson.allowed,
    canManageMembership: manageMembership.allowed,
    canCreateMandate: createMandate.allowed,
    canEndMandate: revokeMandate.allowed,
    canManageTeamLeadership: assignment.roleCode === "ADMIN_PAROISSE" && createTeamLeadership.allowed && revokeTeamLeadership.allowed,
    canReadOrganisation: readOrganisation.allowed,
    canManageOrganisation: createOrganisation && updateOrganisation,
    canReadPeople: readPeople.allowed,
    canReadActivities: readActivities.allowed,
    canCreateActivity: createActivity.allowed,
    canReadRequests: readRequests.allowed,
    canReadAudit: assignment.roleCode === "SUPER_ADMIN" && assignment.scopeType === "DIOCESE",
    canReviewPreRegistrations: isDiocesanAdmin
      || (assignment.roleCode === "ADMIN_PAROISSE" && assignment.scopeType === "PAROISSE" && Boolean(assignment.scopeId))
      || (assignment.roleCode === "ADMIN_DOYENNE" && assignment.scopeType === "DOYENNE" && Boolean(assignment.scopeId))
      || (assignment.roleCode === "CHEF" && assignment.scopeType === "EQUIPE" && Boolean(assignment.scopeId)),
  };
}

export type AdminContext = NonNullable<Awaited<ReturnType<typeof getAdminContext>>>;

/**
 * Accès de secours : seul le droit de lecture des activités est interrogé.
 * Les autres droits sont faux par construction (rôle CHEF_TERRAIN), ce qui
 * évite une douzaine de contrôles, et autant de lignes d'audit, par page.
 */
async function recoveryContext(session: SessionPayload, assignment: SessionPayload["roles"][number], assignments: { roleCode: string; roleLabel: string; scopeId: string | null; scopeName: string }[]) {
  const [parishIds, account, readActivities] = await Promise.all([
    getParishIdsForScope(assignment.scopeType, assignment.scopeId),
    prisma.account.findUnique({ where: { id: session.accountId }, select: { person: { select: { firstName: true, lastName: true } } } }),
    authorize({ resourceCode: "ACTIVITE", actionCode: "READ", targetScopeType: assignment.scopeType, targetScopeId: assignment.scopeId ?? "" }),
  ]);
  return {
    assignment,
    assignments,
    parishIds,
    userName: [account?.person.firstName, account?.person.lastName].filter(Boolean).join(" ") || session.username,
    roleLabel: adminRoleLabels.CHEF_TERRAIN!,
    canCreateMilitants: false,
    canCreatePerson: false,
    canUpdateIdentity: false,
    canManageMembership: false,
    canCreateMandate: false,
    canEndMandate: false,
    canManageTeamLeadership: false,
    canReadOrganisation: false,
    canManageOrganisation: false,
    canReadPeople: false,
    canReadActivities: readActivities.allowed,
    canCreateActivity: false,
    canReadRequests: false,
    canReadAudit: false,
    canReviewPreRegistrations: false,
  };
}
