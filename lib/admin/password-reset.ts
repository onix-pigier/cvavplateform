import "server-only";
import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { STAFF_ROLES, outranksRole } from "@/lib/google-auth/policy";
import { administeredParishIds, isDiocesanArbiter, type RoleScope } from "@/lib/members/pre-registration-review";

const ROLE_CODES = [...STAFF_ROLES, "CHEF", "MILITANT", "PARRAIN_MARRAINE"];

/**
 * Comptes dont ces rôles peuvent remplacer le mot de passe. Le nouveau secret ouvre TOUT le compte :
 * il faut être au-dessus de chacun de ses rôles, comme pour les donner ou les retirer (lib/admin/staff.ts).
 * null : aucun droit.
 */
export async function resettableAccountWhere(roles: RoleScope[]): Promise<Prisma.AccountWhereInput | null> {
  const now = new Date();
  const active = { status: "ACTIVE" as const, person: { status: "ACTIVE" as const } };
  const outranked = (inviter: string) => ({ role: { code: { in: ROLE_CODES.filter((code) => outranksRole(inviter, code)) } } });
  const notEnded = { OR: [{ endDate: null }, { endDate: { gt: now } }] };
  if (isDiocesanArbiter(roles)) return { ...active, userRoles: { none: { ...notEnded, NOT: outranked("SUPER_ADMIN") } } };

  const parishIds = administeredParishIds(roles);
  if (!parishIds.length) return null;
  const sections = await prisma.section.findMany({ where: { paroisseId: { in: parishIds } }, select: { id: true } });
  const current = { isActive: true, startDate: { lte: now }, OR: [{ endDate: null }, { endDate: { gte: now } }] };
  return {
    ...active,
    person: { status: "ACTIVE", memberships: { some: { ...current, paroisseId: { in: parishIds } }, none: { ...current, paroisseId: { notIn: parishIds } } } },
    userRoles: { none: { ...notEnded, NOT: { ...outranked("ADMIN_PAROISSE"), OR: [{ scopeType: "SELF" }, { scopeType: "SECTION", scopeId: { in: sections.map(({ id }) => id) } }] } } },
  };
}
