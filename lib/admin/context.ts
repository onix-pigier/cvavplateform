import "server-only";
import { prisma } from "@/lib/prisma";
import type { SessionPayload } from "@/lib/auth";
import { getParishIdsForScope, getScopeName } from "@/lib/admin/territory";
import { authorize } from "@/lib/rbac/authorize";
import { assignableRolesFor } from "@/lib/google-auth/policy";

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
  const [createOrganisation, updateOrganisation, parishIds, account, createMilitant, readOrganisation, readPeople, createPerson, updatePerson, manageMembership, createMandate, revokeMandate, readActivities, createActivity, readRequests, createRequest] = await Promise.all([
    canOnOrganisation("CREATE"),
    canOnOrganisation("UPDATE"),
    getParishIdsForScope(assignment.scopeType, assignment.scopeId),
    prisma.account.findUnique({ where: { id: session.accountId }, select: { person: { select: { firstName: true, lastName: true } } } }),
    authorize({ resourceCode: "UTILISATEUR", actionCode: "CREATE", targetScopeType: assignment.scopeType, targetScopeId: assignment.scopeId ?? "", targetRoleCode: "MILITANT" }),
    authorize({ resourceCode: "ORGANISATION", actionCode: "READ", targetScopeType: assignment.scopeType, targetScopeId: assignment.scopeId ?? "" }),
    authorize({ resourceCode: "PERSONNE", actionCode: "READ", targetScopeType: assignment.scopeType, targetScopeId: assignment.scopeId ?? "" }),
    authorize({ resourceCode: "PERSONNE", actionCode: "CREATE", targetScopeType: assignment.scopeType, targetScopeId: assignment.scopeId ?? "" }),
    authorize({ resourceCode: "PERSONNE", actionCode: "UPDATE", targetScopeType: assignment.scopeType, targetScopeId: assignment.scopeId ?? "" }),
    authorize({ resourceCode: "APPARTENANCE", actionCode: "CREATE", targetScopeType: assignment.scopeType, targetScopeId: assignment.scopeId ?? "" }),
    authorize({ resourceCode: "MANDAT", actionCode: "CREATE", targetScopeType: assignment.scopeType, targetScopeId: assignment.scopeId ?? "" }),
    authorize({ resourceCode: "MANDAT", actionCode: "REVOKE", targetScopeType: assignment.scopeType, targetScopeId: assignment.scopeId ?? "" }),
    authorize({ resourceCode: "ACTIVITE", actionCode: "READ", targetScopeType: assignment.scopeType, targetScopeId: assignment.scopeId ?? "" }),
    authorize({ resourceCode: "ACTIVITE", actionCode: "CREATE", targetScopeType: assignment.scopeType, targetScopeId: assignment.scopeId ?? "" }),
    authorize({ resourceCode: "DEMANDE", actionCode: "READ", targetScopeType: assignment.scopeType, targetScopeId: assignment.scopeId ?? "" }),
    authorize({ resourceCode: "DEMANDE", actionCode: "CREATE", targetScopeType: assignment.scopeType, targetScopeId: assignment.scopeId ?? "" }),
  ]);
  const isTerritoryAdmin = ["SUPER_ADMIN", "ADMIN_DOYENNE", "ADMIN_PAROISSE"].includes(assignment.roleCode);
  return {
    personId: session.personId,
    isDiocesanAdmin,
    assignment,
    assignments: describedAssignments,
    parishIds,
    userName: [account?.person.firstName, account?.person.lastName].filter(Boolean).join(" ") || session.username,
    roleLabel: adminRoleLabels[assignment.roleCode] ?? "Espace responsable",
    /** Inscrire un membre : sa fiche, son appartenance et son compte militant sont créés ensemble. */
    canRegisterMember: isTerritoryAdmin && createPerson.allowed && manageMembership.allowed && createMilitant.allowed,
    /** Rôles que cette affectation peut donner et retirer ; vide = pas de gestion des comptes. */
    assignableRoles: assignableRolesFor(assignment),
    canUpdateIdentity: isTerritoryAdmin && updatePerson.allowed,
    /** Page publique de son lieu et des lieux qui en dépendent (lib/admin/public-page.ts). */
    canEditPublicPage: isTerritoryAdmin && Boolean(assignment.scopeId),
    // Rattacher une fiche existante se fait depuis la paroisse (createPersonMembership).
    canManageMembership: assignment.roleCode === "ADMIN_PAROISSE" && manageMembership.allowed,
    canCreateMandate: createMandate.allowed,
    canEndMandate: revokeMandate.allowed,
    canReadOrganisation: readOrganisation.allowed,
    canManageOrganisation: createOrganisation && updateOrganisation,
    canReadPeople: readPeople.allowed,
    canReadActivities: readActivities.allowed,
    canCreateActivity: createActivity.allowed,
    canReadRequests: readRequests.allowed,
    canCreateRequest: ["CHEF", "ADMIN_PAROISSE", "ADMIN_DOYENNE"].includes(assignment.roleCode) && createRequest.allowed,
    canReadAudit: assignment.roleCode === "SUPER_ADMIN" && assignment.scopeType === "DIOCESE",
    canReviewPreRegistrations: isDiocesanAdmin
      || (assignment.roleCode === "ADMIN_PAROISSE" && assignment.scopeType === "PAROISSE" && Boolean(assignment.scopeId))
      || (assignment.roleCode === "ADMIN_DOYENNE" && assignment.scopeType === "DOYENNE" && Boolean(assignment.scopeId))
      || (assignment.roleCode === "CHEF" && assignment.scopeType === "SECTION" && Boolean(assignment.scopeId)),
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
    personId: session.personId,
    isDiocesanAdmin: false,
    assignment,
    assignments,
    parishIds,
    userName: [account?.person.firstName, account?.person.lastName].filter(Boolean).join(" ") || session.username,
    roleLabel: adminRoleLabels.CHEF_TERRAIN!,
    canRegisterMember: false,
    assignableRoles: [],
    canUpdateIdentity: false,
    canEditPublicPage: false,
    canManageMembership: false,
    canCreateMandate: false,
    canEndMandate: false,
    canReadOrganisation: false,
    canManageOrganisation: false,
    canReadPeople: false,
    canReadActivities: readActivities.allowed,
    canCreateActivity: false,
    canReadRequests: false,
    canCreateRequest: false,
    canReadAudit: false,
    canReviewPreRegistrations: false,
  };
}
