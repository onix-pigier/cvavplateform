import "server-only";
import { prisma } from "@/lib/prisma";
import { getSession, type SessionPayload } from "@/lib/auth";
import { authorize } from "@/lib/rbac/authorize";

export type MilitantCreationTarget = {
  parishId: string;
  parishName: string;
  doyenneName: string;
  cityName: string;
  teamId?: string;
  teamName?: string;
};

export async function getMilitantCreationTargets(session?: SessionPayload): Promise<MilitantCreationTarget[]> {
  const current = session ?? await getSession();
  if (!current) return [];
  const roleCodes = current.roles.map((role) => role.roleCode);
  if (!roleCodes.length) return [];
  const permissions = await prisma.permission.findMany({
    where: { resource: { code: "UTILISATEUR" }, action: { code: "CREATE" }, role: { code: { in: roleCodes } } },
    select: { maxScopeType: true, role: { select: { code: true } } },
  });
  if (!permissions.length) return [];

  const targets: MilitantCreationTarget[] = [];
  for (const permission of permissions) {
    const roleAssignments = current.roles.filter((role) => role.roleCode === permission.role?.code);
    for (const assignment of roleAssignments) {
      if (assignment.scopeType === "EQUIPE" && assignment.scopeId) {
        const team = await prisma.team.findFirst({
          where: { id: assignment.scopeId, isActive: true, section: { isActive: true, paroisse: { isActive: true } } },
          select: { id: true, name: true, section: { select: { paroisse: { select: { id: true, name: true, doyenne: { select: { name: true } }, ville: { select: { name: true } } } } } } },
        });
        if (!team) continue;
        const check = await authorize({ resourceCode: "UTILISATEUR", actionCode: "CREATE", targetScopeType: "EQUIPE", targetScopeId: team.id, targetRoleCode: "MILITANT" });
        if (check.allowed) targets.push({ parishId: team.section.paroisse.id, parishName: team.section.paroisse.name, doyenneName: team.section.paroisse.doyenne.name, cityName: team.section.paroisse.ville.name, teamId: team.id, teamName: team.name });
        continue;
      }

      const where = assignment.scopeType === "DIOCESE" ? { isActive: true }
        : assignment.scopeType === "DOYENNE" && assignment.scopeId ? { isActive: true, doyenneId: assignment.scopeId }
        : assignment.scopeType === "PAROISSE" && assignment.scopeId ? { isActive: true, id: assignment.scopeId }
        : null;
      if (!where) continue;
      const parishes = await prisma.paroisse.findMany({ where, select: { id: true, name: true, doyenne: { select: { name: true } }, ville: { select: { name: true } } } });
      for (const parish of parishes) {
        const check = await authorize({ resourceCode: "UTILISATEUR", actionCode: "CREATE", targetScopeType: "PAROISSE", targetScopeId: parish.id, targetRoleCode: "MILITANT" });
        if (check.allowed) targets.push({ parishId: parish.id, parishName: parish.name, doyenneName: parish.doyenne.name, cityName: parish.ville.name });
      }
    }
  }
  const deduplicated = new Map<string, MilitantCreationTarget>();
  for (const target of targets) deduplicated.set(`${target.parishId}:${target.teamId ?? "parish"}`, target);
  const uniqueTargets = [...deduplicated.values()];
  const unrestrictedParishes = new Set(uniqueTargets.filter((target) => !target.teamId).map((target) => target.parishId));
  return uniqueTargets.filter((target) => !target.teamId || !unrestrictedParishes.has(target.parishId)).sort((a, b) => a.parishName.localeCompare(b.parishName, "fr"));
}
