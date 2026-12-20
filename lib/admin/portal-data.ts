import "server-only";

import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/rbac/authorize";
import { AccountStatus, ScopeType } from "@/lib/generated/prisma/enums";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { PeriodFilter } from "@/lib/admin/period";
import { scopedDeaneryWhere } from "@/lib/admin/territory";
export { parsePeriod } from "@/lib/admin/period";
export type { PeriodFilter } from "@/lib/admin/period";

export type AdminScope = {
  assignment: { roleCode: string; scopeType: string; scopeId: string | null };
  parishIds: string[];
  canReviewPreRegistrations?: boolean;
};

export function membershipScopeWhere(scope: AdminScope) {
  const { scopeType, scopeId } = scope.assignment;
  return {
    isActive: true,
    ...(scope.parishIds.length ? { paroisseId: { in: scope.parishIds } } : { paroisseId: { in: ["__no_access__"] } }),
    ...(scopeType === "SECTION" ? { sectionId: scopeId ?? "__no_access__" } : {}),
    ...(scopeType === "EQUIPE" ? { teamId: scopeId ?? "__no_access__" } : {}),
  };
}

export async function assertAdminRead(scope: AdminScope, resourceCode: string) {
  const { scopeType, scopeId } = scope.assignment;
  if (!scopeId) return false;
  const result = await authorize({
    resourceCode,
    actionCode: "READ",
    targetScopeType: scopeType,
    targetScopeId: scopeId,
  });
  return result.allowed;
}

export async function getMilitantRegistry(scope: AdminScope, options: {
  query?: string;
  status?: string;
  grade?: string;
  page?: number;
  pageSize?: number;
}) {
  if (!(await assertAdminRead(scope, "UTILISATEUR"))) return null;
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, options.pageSize ?? 20));
  const query = options.query?.trim().slice(0, 80);
  const where = {
    memberships: { some: membershipScopeWhere(scope) },
    ...(options.status && ["ACTIVE", "SUSPENDED", "ARCHIVED"].includes(options.status) ? { status: options.status as "ACTIVE" | "SUSPENDED" | "ARCHIVED" } : {}),
    ...(options.grade ? { gradeHistory: { some: { endedAt: null, grade: { code: options.grade } } } } : {}),
    ...(query ? { OR: [{ firstName: { contains: query, mode: "insensitive" as const } }, { lastName: { contains: query, mode: "insensitive" as const } }] } : {}),
  };
  const [people, total, grades] = await Promise.all([
    prisma.person.findMany({
      where,
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true, firstName: true, lastName: true, status: true,
        memberships: {
          where: membershipScopeWhere(scope), take: 1, orderBy: { startDate: "desc" },
          select: {
            pastoralYear: true,
            paroisse: { select: { id: true, name: true, doyenne: { select: { name: true } } } },
            section: { select: { name: true } }, team: { select: { name: true } },
          },
        },
        gradeHistory: { where: { endedAt: null }, take: 1, orderBy: { obtainedAt: "desc" }, select: { grade: { select: { name: true } } } },
      },
    }),
    prisma.person.count({ where }),
    prisma.grade.findMany({ where: { isActive: true, category: "MILITANT" }, orderBy: { order: "asc" }, select: { code: true, name: true } }),
  ]);
  return { people, total, grades, page, pageSize, pageCount: Math.ceil(total / pageSize) };
}

type PersonRegistryFilters = {
  query?: string;
  membership?: string;
  fonction?: string;
  grade?: string;
  qualification?: string;
  access?: string;
  status?: string;
  page?: number;
  pageSize?: number;
};

/** Registre de personnes : l'identité est visible par ses rattachements,
 * mandats, rôles applicatifs ou son ancrage de registre, jamais par compte seul. */
export async function getPersonRegistry(scope: AdminScope, options: PersonRegistryFilters) {
  if (!(await assertAdminRead(scope, "PERSONNE"))) return null;
  const { scopeType } = scope.assignment;
  const targets = await getPersonScopeTargets(scope);
  if (!targets.length) return { people: [], total: 0, grades: [], fonctions: [], qualifications: ["AA", "AC", "AP", "APHG"], page: 1, pageSize: 20, pageCount: 0 };
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, options.pageSize ?? 20));
  const query = options.query?.trim().slice(0, 80);
  const qualificationCodes = ["AA", "AC", "AP", "APHG"] as const;
  const now = new Date();
  const currentPastoralYear = `${new Date().getFullYear()}-${new Date().getFullYear() + 1}`;
  const inScopeMembership = membershipScopeWhere(scope);
  const inScopeMandate = { status: "ACTIVE" as const, startDate: { lte: now }, AND: [{ OR: targets }, { OR: [{ endDate: null }, { endDate: { gte: now } }] }] };
  const inScopeLeadership = { teamId: { in: targets.filter((target) => target.scopeType === "EQUIPE").map((target) => target.scopeId) }, pastoralYear: currentPastoralYear, endedAt: null };
  const inScopeUserRole = {
    endDate: null,
    startDate: { lte: now },
    OR: [...targets, ...(scopeType === "DIOCESE" ? [{ scopeType: ScopeType.DIOCESE, scopeId: null }] : [])],
  };
  const hasFunction = { OR: [
    { mandatesHeld: { some: inScopeMandate } },
    ...(inScopeLeadership.teamId.in.length ? [{ teamLeaderships: { some: inScopeLeadership } }] : []),
  ] };
  const andFilters: Record<string, unknown>[] = [];
  if (options.fonction === "NONE") andFilters.push({ NOT: hasFunction });
  else if (options.fonction) andFilters.push({ OR: [
    { mandatesHeld: { some: { ...inScopeMandate, fonction: { code: options.fonction } } } },
    ...(options.fonction === "CHEF_EQUIPE" && inScopeLeadership.teamId.in.length ? [{ teamLeaderships: { some: inScopeLeadership } }] : []),
  ] });
  // Mot par mot : « Awa Kouassi » et « Kouassi Awa » désignent la même personne.
  for (const word of query?.split(/\s+/).filter(Boolean) ?? []) andFilters.push({ OR: [
    { firstName: { contains: word, mode: "insensitive" as const } },
    { lastName: { contains: word, mode: "insensitive" as const } },
    { phone: { contains: word } },
    { account: { is: { username: { contains: word, mode: "insensitive" as const } } } },
  ] });
  const where = {
    OR: [
      { registryEntries: { some: { OR: targets } } },
      { memberships: { some: inScopeMembership } },
      { mandatesHeld: { some: inScopeMandate } },
      ...(inScopeLeadership.teamId.in.length ? [{ teamLeaderships: { some: inScopeLeadership } }] : []),
      { account: { is: { userRoles: { some: inScopeUserRole } } } },
    ],
    ...(options.membership === "ACTIVE" ? { memberships: { some: inScopeMembership } } : {}),
    ...(options.membership === "NONE" ? { memberships: { none: inScopeMembership } } : {}),
    ...(andFilters.length ? { AND: andFilters } : {}),
    ...(options.grade ? { gradeHistory: { some: { endedAt: null, grade: { code: options.grade } } } } : {}),
    ...(options.qualification === "NONE" ? { chefQualifications: { none: { endedAt: null } } } : options.qualification && qualificationCodes.includes(options.qualification as typeof qualificationCodes[number]) ? { chefQualifications: { some: { endedAt: null, code: options.qualification as typeof qualificationCodes[number] } } } : {}),
    ...(options.status && ["ACTIVE", "SUSPENDED", "ARCHIVED"].includes(options.status) ? { status: options.status as "ACTIVE" | "SUSPENDED" | "ARCHIVED" } : {}),
    ...(options.access === "NONE" ? { account: { is: null } } : {}),
    ...(options.access === "ACTIVE" ? { account: { is: { status: AccountStatus.ACTIVE, userRoles: { some: inScopeUserRole } } } } : {}),
    ...(options.access === "SUSPENDED" ? { account: { is: { status: { in: [AccountStatus.SUSPENDED, AccountStatus.BLOCKED] } } } } : {}),
  } satisfies Prisma.PersonWhereInput;
  const [people, total, grades, fonctions] = await Promise.all([
    prisma.person.findMany({
      where, orderBy: [{ lastName: "asc" }, { firstName: "asc" }], skip: (page - 1) * pageSize, take: pageSize,
      select: {
        id: true, firstName: true, lastName: true, status: true,
        memberships: { where: inScopeMembership, take: 1, orderBy: { startDate: "desc" }, select: { paroisse: { select: { name: true } }, section: { select: { name: true } }, team: { select: { name: true } } } },
        registryEntries: { where: { OR: targets }, select: { scopeType: true, scopeId: true }, take: 1 },
        mandatesHeld: { where: inScopeMandate, orderBy: { startDate: "desc" }, take: 2, select: { fonction: { select: { code: true, label: true } }, scopeType: true, startDate: true, endDate: true } },
        teamLeaderships: { where: inScopeLeadership, take: 2, select: { id: true, role: true, team: { select: { name: true } }, pastoralYear: true, endedAt: true } },
        gradeHistory: { where: { endedAt: null }, take: 1, orderBy: { obtainedAt: "desc" }, select: { grade: { select: { code: true, name: true } } } },
        chefQualifications: { where: { endedAt: null }, take: 1, orderBy: { obtainedAt: "desc" }, select: { code: true } },
        account: { select: { status: true, userRoles: { where: inScopeUserRole, select: { role: { select: { code: true } }, scopeType: true, scopeId: true } } } },
      },
    }),
    prisma.person.count({ where }),
    prisma.grade.findMany({ where: { isActive: true }, orderBy: { order: "asc" }, select: { code: true, name: true } }),
    prisma.fonction.findMany({ orderBy: { label: "asc" }, select: { code: true, label: true } }),
  ]);
  return { people, total, grades, fonctions, qualifications: qualificationCodes, page, pageSize, pageCount: Math.ceil(total / pageSize) };
}

/** Fiche personne limitée au périmètre autorisé. Les sections métier restent
 * distinctes : registre, appartenances, mandats, grades et compte applicatif. */
export async function getPersonRecord(scope: AdminScope, personId: string) {
  if (!(await assertAdminRead(scope, "PERSONNE"))) return null;
  const targets = await getPersonScopeTargets(scope);
  if (!targets.length) return null;
  const now = new Date();
  const leadershipTeamIds = targets.filter((item) => item.scopeType === ScopeType.EQUIPE).map((item) => item.scopeId);
  const diocesanRoleScope = scope.assignment.scopeType === "DIOCESE"
    ? [{ scopeType: ScopeType.DIOCESE, scopeId: null }]
    : [];
  const scopedMembership = {
    paroisseId: { in: scope.parishIds.length ? scope.parishIds : ["__no_access__"] },
    ...(scope.assignment.scopeType === "SECTION" ? { sectionId: scope.assignment.scopeId ?? "__no_access__" } : {}),
    ...(scope.assignment.scopeType === "EQUIPE" ? { teamId: scope.assignment.scopeId ?? "__no_access__" } : {}),
  };
  const person = await prisma.person.findFirst({
    where: {
      id: personId,
      OR: [
        { registryEntries: { some: { OR: targets } } },
        { memberships: { some: scopedMembership } },
        { mandatesHeld: { some: { OR: targets } } },
        ...(leadershipTeamIds.length ? [{ teamLeaderships: { some: { teamId: { in: leadershipTeamIds } } } }] : []),
        { account: { is: { userRoles: { some: { OR: [...targets, ...diocesanRoleScope] } } } } },
      ],
    },
    select: {
      id: true, firstName: true, lastName: true, birthDate: true, sex: true,
      phone: true, email: true, addressLine: true, addressCity: true, addressPostalCode: true, status: true, createdAt: true,
      tutorsAsMinor: { take: 1, orderBy: { createdAt: "asc" }, select: { id: true, firstName: true, lastName: true, phone: true, email: true, relationship: true } },
      registryEntries: { where: { OR: targets }, orderBy: { createdAt: "asc" }, select: { scopeType: true, scopeId: true, createdAt: true } },
      memberships: {
        where: scopedMembership, orderBy: { startDate: "desc" },
        select: { pastoralYear: true, startDate: true, endDate: true, isActive: true,
          paroisse: { select: { name: true, doyenne: { select: { name: true } } } },
          section: { select: { name: true } }, team: { select: { name: true } } },
      },
      mandatesHeld: {
        where: { OR: targets }, orderBy: { startDate: "desc" }, take: 30,
        select: { id: true, startDate: true, endDate: true, status: true, scopeType: true, scopeId: true, appointmentReference: true, validatedAt: true,
          fonction: { select: { label: true } }, governanceBody: { select: { name: true } } },
      },
      teamLeaderships: {
        where: { teamId: { in: leadershipTeamIds.length ? leadershipTeamIds : ["__no_access__"] } },
        orderBy: { pastoralYear: "desc" }, take: 20,
        select: { id: true, role: true, pastoralYear: true, endedAt: true, team: { select: { name: true, section: { select: { name: true } } } } },
      },
      gradeHistory: { orderBy: { obtainedAt: "desc" }, take: 20, select: { obtainedAt: true, endedAt: true, grade: { select: { id: true, name: true, order: true, category: true } } } },
      chefQualifications: { orderBy: { obtainedAt: "desc" }, take: 20, select: { code: true, obtainedAt: true, endedAt: true } },
      account: { select: { status: true, userRoles: {
        where: { startDate: { lte: now }, OR: [...targets, ...diocesanRoleScope] },
        orderBy: { startDate: "desc" },
        select: { startDate: true, endDate: true, scopeType: true, scopeId: true, role: { select: { code: true } } },
      } } },
    },
  });
  if (!person) return null;
  const activeMembershipCount = await prisma.membership.count({ where: { personId: person.id, isActive: true } });
  return { ...person, activeMembershipCount };
}

async function getPersonScopeTargets(scope: AdminScope) {
  const { scopeType, scopeId } = scope.assignment;
  if (!scopeId) return [];
  const targets: { scopeType: ScopeType; scopeId: string }[] = [];
  const add = (type: string, ids: string[]) => targets.push(...ids.map((id) => ({ scopeType: type as ScopeType, scopeId: id })));
  add(scopeType, [scopeId]);
  const parishIds = scope.parishIds;
  if (["DIOCESE", "DOYENNE", "PAROISSE"].includes(scopeType) && parishIds.length) {
    const [sections, teams] = await Promise.all([
      prisma.section.findMany({ where: { paroisseId: { in: parishIds }, isActive: true }, select: { id: true } }),
      prisma.team.findMany({ where: { section: { paroisseId: { in: parishIds }, isActive: true }, isActive: true }, select: { id: true } }),
    ]);
    add("PAROISSE", parishIds);
    add("SECTION", sections.map(({ id }) => id));
    add("EQUIPE", teams.map(({ id }) => id));
    if (scopeType === "DIOCESE" || scopeType === "DOYENNE") {
      const deaneries = await prisma.doyenne.findMany({ where: scopedDeaneryWhere(scope), select: { id: true } });
      add("DOYENNE", deaneries.map(({ id }) => id));
    }
  } else if (scopeType === "SECTION") {
    const teams = await prisma.team.findMany({ where: { sectionId: scopeId, isActive: true }, select: { id: true } });
    add("EQUIPE", teams.map(({ id }) => id));
  }
  return [...new Map(targets.map((target) => [`${target.scopeType}:${target.scopeId}`, target])).values()];
}

export async function getMilitantProfile(scope: AdminScope, personId: string) {
  if (!(await assertAdminRead(scope, "UTILISATEUR"))) return null;
  return prisma.person.findFirst({
    where: { id: personId, memberships: { some: membershipScopeWhere(scope) } },
    select: {
      id: true, firstName: true, lastName: true, status: true, createdAt: true,
      memberships: {
        where: membershipScopeWhere(scope), orderBy: { startDate: "desc" },
        select: { pastoralYear: true, startDate: true, endDate: true, isActive: true,
          paroisse: { select: { name: true, doyenne: { select: { name: true } } } },
          section: { select: { name: true } }, team: { select: { name: true } } },
      },
      gradeHistory: { orderBy: { obtainedAt: "desc" }, take: 20, select: { obtainedAt: true, endedAt: true, grade: { select: { name: true } } } },
      chefQualifications: { orderBy: { obtainedAt: "desc" }, take: 20, select: { code: true, obtainedAt: true, endedAt: true } },
    },
  });
}

export async function getDashboardAnalytics(scope: AdminScope, period: PeriodFilter) {
  const [canReadPeople, canReadActivities, canReadRequests] = await Promise.all([
    assertAdminRead(scope, "PERSONNE"), assertAdminRead(scope, "ACTIVITE"), assertAdminRead(scope, "DEMANDE"),
  ]);
  if (!canReadPeople) return null;

  const membershipWhere = membershipScopeWhere(scope);
  const [activeMembers, allMembers, pendingPreRegistrations, pendingGradeProposals, teams, activeParishes, history] = await Promise.all([
    prisma.person.count({ where: { status: "ACTIVE", memberships: { some: membershipWhere } } }),
    prisma.person.count({ where: { memberships: { some: membershipWhere } } }),
    scope.canReviewPreRegistrations ? prisma.preRegistration.count({ where: { requestedParishId: { in: scope.parishIds }, status: { in: ["PENDING", "IN_REVIEW", "PENDING_PROPOSAL", "ARBITRATION"] } } }) : Promise.resolve(0),
    scope.assignment.roleCode === "ADMIN_PAROISSE" && canReadPeople ? prisma.gradeProposal.count({ where: { status: "PENDING", person: { memberships: { some: membershipWhere } } } }) : Promise.resolve(0),
    prisma.team.count({ where: { isActive: true, section: { paroisseId: { in: scope.parishIds } }, ...(scope.assignment.scopeType === "SECTION" ? { sectionId: scope.assignment.scopeId ?? "" } : {}), ...(scope.assignment.scopeType === "EQUIPE" ? { id: scope.assignment.scopeId ?? "" } : {}) } }),
    prisma.paroisse.count({ where: { isActive: true, id: { in: scope.parishIds } } }),
    prisma.membership.findMany({ where: { ...membershipWhere, startDate: { gte: period.from, lte: period.to } }, select: { startDate: true } }),
  ]);

  const [activityMetrics, deaneryBreakdown] = await Promise.all([
    canReadActivities ? getScopedActivityMetrics(scope, period) : Promise.resolve({ events: [], activityCount: 0, attendanceCount: 0 }),
    getTerritoryBreakdown(scope, membershipWhere),
  ]);
  const pendingCertificates = canReadRequests ? await prisma.certificateRequest.count({ where: { status: { in: ["PENDING", "SECTION_APPROVED", "DOYENNE_APPROVED"] }, requester: { memberships: { some: membershipWhere } } } }) : 0;
  const monthly = buildMonthlySeries(period, history, activityMetrics.events);
  return {
    activeMembers, allMembers, pendingPreRegistrations, pendingGradeProposals, pendingCertificates,
    teams, activeParishes, activityCount: activityMetrics.activityCount,
    attendanceCount: activityMetrics.attendanceCount,
    monthly, deaneryBreakdown,
  };
}

async function getTerritoryBreakdown(scope: AdminScope, membershipWhere: ReturnType<typeof membershipScopeWhere>) {
  if (!scope.parishIds.length) return [];
  const [parishes, counts] = await Promise.all([
    prisma.paroisse.findMany({ where: { id: { in: scope.parishIds }, isActive: true }, select: { id: true, doyenne: { select: { id: true, name: true } } }, orderBy: { name: "asc" } }),
    prisma.membership.groupBy({ by: ["paroisseId"], where: membershipWhere, _count: { _all: true } }),
  ]);
  const countByParish = new Map(counts.map((item) => [item.paroisseId, item._count._all]));
  const byDeanery = new Map<string, { id: string; name: string; members: number; parishes: number }>();
  for (const parish of parishes) {
    const row = byDeanery.get(parish.doyenne.id) ?? { id: parish.doyenne.id, name: parish.doyenne.name, members: 0, parishes: 0 };
    row.members += countByParish.get(parish.id) ?? 0;
    row.parishes++;
    byDeanery.set(parish.doyenne.id, row);
  }
  return [...byDeanery.values()].sort((a, b) => b.members - a.members || a.name.localeCompare(b.name, "fr"));
}

async function getScopedActivityMetrics(scope: AdminScope, period: PeriodFilter) {
  const scopes = await resolveActivityScopes(scope);
  if (!scopes.length) return { events: [], activityCount: 0, attendanceCount: 0 };
  const scopedDateWhere = { startDate: { gte: period.from, lte: period.to }, OR: scopes };
  const [activities, presences] = await Promise.all([
    prisma.activity.groupBy({ by: ["id", "startDate"], where: scopedDateWhere, _count: { _all: true } }),
    prisma.presence.groupBy({ by: ["activityId"], where: { present: true, activity: { is: scopedDateWhere } }, _count: { _all: true } }),
  ]);
  const attendanceByActivity = new Map(presences.map((item) => [item.activityId, item._count._all]));
  return {
    events: activities.map((activity) => ({ startDate: activity.startDate, presences: attendanceByActivity.get(activity.id) ?? 0 })),
    activityCount: activities.length,
    attendanceCount: presences.reduce((sum, item) => sum + item._count._all, 0),
  };
}

export async function resolveActivityScopes(scope: AdminScope) {
  const { scopeType, scopeId } = scope.assignment;
  const scopes: { scopeType: ScopeType; scopeId: string }[] = [];
  if (scopeType === "DIOCESE" && scopeId) {
    scopes.push({ scopeType: ScopeType.DIOCESE, scopeId });
    const deaneries = await prisma.doyenne.findMany({ where: scopedDeaneryWhere(scope), select: { id: true } });
    scopes.push(...deaneries.map(({ id }) => ({ scopeType: ScopeType.DOYENNE, scopeId: id })));
  }
  if (scopeType === "DOYENNE" && scopeId) scopes.push({ scopeType: ScopeType.DOYENNE, scopeId });
  if (scopeType === "PAROISSE" && scopeId) scopes.push({ scopeType: ScopeType.PAROISSE, scopeId });
  if (["DIOCESE", "DOYENNE", "PAROISSE"].includes(scopeType)) {
    const [sections, teams] = await Promise.all([
      prisma.section.findMany({ where: { isActive: true, paroisseId: { in: scope.parishIds } }, select: { id: true } }),
      prisma.team.findMany({ where: { isActive: true, section: { paroisseId: { in: scope.parishIds } } }, select: { id: true } }),
    ]);
    scopes.push(...scope.parishIds.map((id) => ({ scopeType: ScopeType.PAROISSE, scopeId: id })),
      ...sections.map(({ id }) => ({ scopeType: ScopeType.SECTION, scopeId: id })),
      ...teams.map(({ id }) => ({ scopeType: ScopeType.EQUIPE, scopeId: id })));
  } else if (scopeType === "SECTION" && scopeId) {
    scopes.push({ scopeType: ScopeType.SECTION, scopeId });
    const teams = await prisma.team.findMany({ where: { sectionId: scopeId, isActive: true }, select: { id: true } });
    scopes.push(...teams.map(({ id }) => ({ scopeType: ScopeType.EQUIPE, scopeId: id })));
  } else if (scopeType === "EQUIPE" && scopeId) scopes.push({ scopeType: ScopeType.EQUIPE, scopeId });
  return [...new Map(scopes.map((item) => [`${item.scopeType}:${item.scopeId}`, item])).values()];
}

export async function getActivityRegistry(scope: AdminScope, period: PeriodFilter, page = 1, pageSize = 20) {
  if (!(await assertAdminRead(scope, "ACTIVITE"))) return null;
  const scopes = await resolveActivityScopes(scope);
  if (!scopes.length) return { items: [], total: 0, page, pageSize, pageCount: 0 };
  const where = { startDate: { gte: period.from, lte: period.to }, OR: scopes };
  const [items, total] = await Promise.all([
    prisma.activity.findMany({ where, orderBy: { startDate: "desc" }, skip: (page - 1) * pageSize, take: pageSize,
      select: { id: true, name: true, startDate: true, endDate: true, location: true, status: true, scopeType: true,
        authorizationRequired: true,
        authorizingRequest: { select: { status: true } },
        authorizationRequests: { orderBy: { createdAt: "desc" as const }, take: 1, select: { status: true } },
        activityType: { select: { name: true } }, _count: { select: { presences: true } } } }),
    prisma.activity.count({ where }),
  ]);
  return { items, total, page, pageSize, pageCount: Math.ceil(total / pageSize) };
}

/** Activités à venir / en cours destinées au tableau de bord opérationnel.
 * Le filtre reprend les mêmes scopes que le registre d’activités. */
export async function getDashboardUpcomingActivities(scope: AdminScope, now = new Date(), limit = 4) {
  if (!(await assertAdminRead(scope, "ACTIVITE"))) return [];
  const scopes = await resolveActivityScopes(scope);
  if (!scopes.length) return [];
  const rows = await prisma.activity.findMany({
    where: { AND: [
      { OR: scopes },
      { OR: [
        { status: "PLANNED", startDate: { gte: now } },
        { status: "ONGOING", startDate: { lte: now }, endDate: { gte: now } },
      ] },
    ] },
    orderBy: { startDate: "asc" }, take: limit,
    select: { id: true, name: true, startDate: true, endDate: true, location: true, status: true, scopeType: true, activityType: { select: { name: true } }, authorizationRequired: true, authorizingRequest: { select: { status: true } }, _count: { select: { presences: true } } },
  });
  // Sans autorisation accordée, l'appel ne peut pas s'ouvrir.
  return rows.map(({ authorizationRequired, authorizingRequest, ...row }) => ({ ...row, authorized: !authorizationRequired || authorizingRequest?.status === "APPROVED" }));
}

export async function getDashboardRecentAttendance(scope: AdminScope) {
  if (!(await assertAdminRead(scope, "ACTIVITE"))) return null;
  const scopes = await resolveActivityScopes(scope);
  if (!scopes.length) return null;
  const activity = await prisma.activity.findFirst({
    where: { AND: [{ OR: scopes }, { startDate: { lte: new Date() } }, { presences: { some: {} } }] },
    orderBy: { startDate: "desc" },
    select: { id: true, name: true, startDate: true, activityType: { select: { name: true } }, _count: { select: { presences: true } } },
  });
  if (!activity) return null;
  const present = await prisma.presence.count({ where: { activityId: activity.id, present: true } });
  return { ...activity, present };
}

/** Valeur du filtre qui affiche les contrôles de droits au lieu des actions. */
export const AUDIT_CHECKS = "DROITS_VERIFIES";

export async function getAuditRegistry(scope: AdminScope, options: { query?: string; from?: Date; to?: Date; page?: number; pageSize?: number }) {
  if (scope.assignment.roleCode !== "SUPER_ADMIN" || !(await assertAdminRead(scope, "AUDIT"))) return null;
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, options.pageSize ?? 20));
  const query = options.query?.trim().slice(0, 80);
  // Chaque page ouverte journalise ses contrôles de droits (after.allowed) : montrés seulement sur demande, ils noieraient les vraies actions.
  const checksOnly = query === AUDIT_CHECKS;
  const where = {
    AND: checksOnly ? { action: { contains: ":" }, after: { path: ["reason"], string_contains: "" } } : { OR: [
      { action: { not: { contains: ":" } } },
      { action: "CREATE:ACTIVITE", after: { path: ["name"], string_contains: "" } },
      { action: { in: ["CREATE:PRESENCE", "UPDATE:PRESENCE"] }, after: { path: ["status"], string_contains: "" } },
    ] },
    ...(options.from || options.to ? { timestamp: { ...(options.from ? { gte: options.from } : {}), ...(options.to ? { lte: options.to } : {}) } } : {}),
    ...(query && !checksOnly ? { OR: [{ action: { contains: query, mode: "insensitive" as const } }, { entityType: { contains: query, mode: "insensitive" as const } }, { entityId: { contains: query, mode: "insensitive" as const } }] } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({ where, orderBy: { timestamp: "desc" }, skip: (page - 1) * pageSize, take: pageSize,
      select: { id: true, action: true, entityType: true, entityId: true, timestamp: true, account: { select: { person: { select: { firstName: true, lastName: true } } } } } }),
    prisma.auditLog.count({ where }),
  ]);
  return { items, total, page, pageSize, pageCount: Math.ceil(total / pageSize) };
}

function buildMonthlySeries(period: PeriodFilter, memberships: { startDate: Date }[], activities: { startDate: Date; presences: number }[]) {
  const start = new Date(Date.UTC(period.from.getUTCFullYear(), period.from.getUTCMonth(), 1));
  const points: { month: string; memberships: number; activities: number; presences: number }[] = [];
  for (let cursor = start; cursor <= period.to; cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1))) {
    const key = `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, "0")}`;
    const point = { month: cursor.toLocaleDateString("fr-FR", { month: "short", year: "2-digit", timeZone: "UTC" }), memberships: 0, activities: 0, presences: 0 };
    points.push(point);
    for (const member of memberships) if (monthKey(member.startDate) === key) point.memberships++;
    for (const activity of activities) if (monthKey(activity.startDate) === key) {
      point.activities++;
      point.presences += activity.presences;
    }
  }
  return points;
}

function monthKey(date: Date) { return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`; }

export async function getCertificateQueue(scope: AdminScope, options: { status?: string; page?: number; pageSize?: number }) {
  if (!(await assertAdminRead(scope, "DEMANDE"))) return null;
  const page = Math.max(1, options.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, options.pageSize ?? 20));
  const where = {
    requester: { memberships: { some: membershipScopeWhere(scope) } },
    ...(options.status && ["PENDING", "SECTION_APPROVED", "DOYENNE_APPROVED", "APPROVED", "REJECTED", "ISSUED"].includes(options.status) ? { status: options.status as "PENDING" | "SECTION_APPROVED" | "DOYENNE_APPROVED" | "APPROVED" | "REJECTED" | "ISSUED" } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.certificateRequest.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize,
      select: { id: true, status: true, requiredValidationLevel: true, createdAt: true, closedAt: true, escalated: true, requestType: { select: { name: true, generatesCertificate: true } }, activity: { select: { id: true, name: true, scopeType: true, scopeId: true } }, requester: { select: { firstName: true, lastName: true, memberships: { where: membershipScopeWhere(scope), take: 1, select: { paroisse: { select: { name: true } } } } } } } }),
    prisma.certificateRequest.count({ where }),
  ]);
  return { items, total, page, pageSize, pageCount: Math.ceil(total / pageSize) };
}
