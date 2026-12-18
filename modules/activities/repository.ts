import { prisma } from "@/lib/prisma";
import { Prisma, type AttendanceStatus, type ParticipantStatus, type RosterCompleteness, type ScopeType } from "@/lib/generated/prisma/client";
import type { CreateActivityInput } from "./schema";
import type { ActivityRosterMode, InitialActivityRosterStatus } from "./roster-policy";
import { attendanceStatusFromLegacyBoolean, isMembershipEligibleAt, legacyPresenceBoolean } from "./roster-policy";

// Module activities : Activity, Presence, CeremonySession, PilgrimageLogistics — WF-09, WF-10, WF-14, WF-15, WF-25, WF-28
// Accès base de données uniquement — aucune règle métier ni contrôle RBAC
// ici (ça vit dans service.ts).
export const _prismaRef = prisma;

export type ActivityScope = { scopeType: "DIOCESE" | "DOYENNE" | "PAROISSE" | "SECTION" | "EQUIPE"; scopeIds: string[] };

export async function resolveVisibleScopes(scopes: Array<{ scopeType: string; scopeId: string | null }>) {
  const targets: ActivityScope[] = [];
  for (const scope of scopes) {
    if (!scope.scopeId || !["DIOCESE", "DOYENNE", "PAROISSE", "SECTION", "EQUIPE"].includes(scope.scopeType)) continue;
    if (scope.scopeType === "DIOCESE") {
      const dioceses = await prisma.diocese.findUnique({ where: { id: scope.scopeId }, select: { id: true, doyennes: { select: { id: true, paroisses: { select: { id: true, sections: { select: { id: true, teams: { select: { id: true } } } } } } } } } });
      if (!dioceses) continue;
      targets.push({ scopeType: "DIOCESE", scopeIds: [dioceses.id] });
      targets.push({ scopeType: "DOYENNE", scopeIds: dioceses.doyennes.map((item) => item.id) });
      targets.push({ scopeType: "PAROISSE", scopeIds: dioceses.doyennes.flatMap((item) => item.paroisses.map((p) => p.id)) });
      targets.push({ scopeType: "SECTION", scopeIds: dioceses.doyennes.flatMap((item) => item.paroisses.flatMap((p) => p.sections.map((s) => s.id))) });
      targets.push({ scopeType: "EQUIPE", scopeIds: dioceses.doyennes.flatMap((item) => item.paroisses.flatMap((p) => p.sections.flatMap((s) => s.teams.map((t) => t.id)))) });
    } else if (scope.scopeType === "DOYENNE") {
      const doyenne = await prisma.doyenne.findUnique({ where: { id: scope.scopeId }, select: { id: true, paroisses: { select: { id: true, sections: { select: { id: true, teams: { select: { id: true } } } } } } } });
      if (!doyenne) continue;
      targets.push({ scopeType: "DOYENNE", scopeIds: [doyenne.id] });
      targets.push({ scopeType: "PAROISSE", scopeIds: doyenne.paroisses.map((item) => item.id) });
      targets.push({ scopeType: "SECTION", scopeIds: doyenne.paroisses.flatMap((p) => p.sections.map((s) => s.id)) });
      targets.push({ scopeType: "EQUIPE", scopeIds: doyenne.paroisses.flatMap((p) => p.sections.flatMap((s) => s.teams.map((t) => t.id))) });
    } else if (scope.scopeType === "PAROISSE") {
      const paroisse = await prisma.paroisse.findUnique({ where: { id: scope.scopeId }, select: { id: true, sections: { select: { id: true, teams: { select: { id: true } } } } } });
      if (!paroisse) continue;
      targets.push({ scopeType: "PAROISSE", scopeIds: [paroisse.id] });
      targets.push({ scopeType: "SECTION", scopeIds: paroisse.sections.map((item) => item.id) });
      targets.push({ scopeType: "EQUIPE", scopeIds: paroisse.sections.flatMap((s) => s.teams.map((t) => t.id)) });
    } else if (scope.scopeType === "SECTION") {
      const section = await prisma.section.findUnique({ where: { id: scope.scopeId }, select: { id: true, teams: { select: { id: true } } } });
      if (!section) continue;
      targets.push({ scopeType: "SECTION", scopeIds: [section.id] });
      targets.push({ scopeType: "EQUIPE", scopeIds: section.teams.map((item) => item.id) });
    } else {
      targets.push({ scopeType: "EQUIPE", scopeIds: [scope.scopeId] });
    }
  }
  return targets.filter((item) => item.scopeIds.length > 0);
}

function whereForScopes(scopes: ActivityScope[]) {
  return scopes.map((scope) => ({ scopeType: scope.scopeType, scopeId: { in: scope.scopeIds } }));
}

const activitySelect = {
  id: true, name: true, startDate: true, endDate: true, location: true, scopeType: true, scopeId: true, status: true,
  authorizationRequired: true,
  rosterMode: true, rosterStatus: true, rosterCompleteness: true, rosterFrozenAt: true,
  authorizingRequest: { select: { id: true, status: true } },
  authorizationRequests: {
    orderBy: { createdAt: "desc" },
    take: 10,
    select: { id: true, status: true, decisionNote: true, createdAt: true, requestType: { select: { name: true } } },
  },
  activityType: { select: { id: true, name: true } },
  responsible: { select: { id: true, firstName: true, lastName: true } },
  _count: { select: { presences: true } },
} as const;

export function listActivities(scopes: ActivityScope[], skip: number, take: number) {
  const where = { OR: whereForScopes(scopes) };
  return Promise.all([
    prisma.activity.findMany({ where, select: activitySelect, orderBy: { startDate: "desc" }, skip, take }),
    prisma.activity.count({ where }),
  ]);
}

export function findActivity(id: string) {
  return prisma.activity.findUnique({ where: { id }, select: { ...activitySelect, scopeType: true, scopeId: true } });
}

const rosterActivitySelect = {
  id: true,
  name: true,
  startDate: true,
  endDate: true,
  location: true,
  scopeType: true,
  scopeId: true,
  authorizationRequired: true,
  authorizingRequestId: true,
  authorizingRequest: { select: { id: true, status: true } },
  authorizationRequests: {
    orderBy: { createdAt: "desc" },
    take: 10,
    select: { id: true, status: true, decisionNote: true, createdAt: true, requestType: { select: { name: true } } },
  },
  responsible: { select: { id: true, firstName: true, lastName: true } },
  activityType: { select: { name: true, requiresAuthorization: true } },
  rosterMode: true,
  rosterStatus: true,
  rosterCompleteness: true,
  rosterFrozenAt: true,
  rosterFrozenByAccountId: true,
} as const;

export function findRosterActivity(id: string) {
  return prisma.activity.findUnique({ where: { id }, select: rosterActivitySelect });
}

function membershipScope(activity: { scopeType: ScopeType; scopeId: string }): Prisma.MembershipWhereInput {
  if (activity.scopeType === "DIOCESE") return { paroisse: { doyenne: { dioceseId: activity.scopeId } } };
  if (activity.scopeType === "DOYENNE") return { paroisse: { doyenneId: activity.scopeId } };
  if (activity.scopeType === "PAROISSE") return { paroisseId: activity.scopeId };
  if (activity.scopeType === "SECTION") return { sectionId: activity.scopeId };
  return { teamId: activity.scopeId };
}

function eligibleMembershipWhere(activity: { scopeType: ScopeType; scopeId: string; startDate: Date }, personId?: string): Prisma.MembershipWhereInput {
  return {
    ...membershipScope(activity),
    ...(personId ? { personId } : {}),
    startDate: { lte: activity.startDate },
    // Membership.endDate is exclusive. A null end is accepted only while the
    // membership is currently active; ended rows remain eligible historically
    // when their recorded interval covers the activity start.
    OR: [{ endDate: { gt: activity.startDate } }, { endDate: null, isActive: true }],
  };
}

const rosterMembershipSelect = {
  id: true,
  personId: true,
  paroisseId: true,
  sectionId: true,
  teamId: true,
  startDate: true,
  endDate: true,
  isActive: true,
  person: { select: { firstName: true, lastName: true } },
  section: { select: { id: true, name: true } },
  team: { select: { id: true, name: true } },
  paroisse: { select: {
    id: true,
    name: true,
    doyenneId: true,
    doyenne: { select: { id: true, name: true, dioceseId: true, diocese: { select: { id: true, name: true } } } },
  } },
} as const;

async function eligibleMemberships(tx: Prisma.TransactionClient, activity: { scopeType: ScopeType; scopeId: string; startDate: Date }, personId?: string) {
  const memberships = await tx.membership.findMany({
    where: eligibleMembershipWhere(activity, personId),
    orderBy: [{ personId: "asc" }, { startDate: "desc" }, { id: "asc" }],
    select: rosterMembershipSelect,
  });
  // Keep the half-open date rule in one pure helper as well as in the query.
  // This protects preview and freeze against future predicate drift.
  const eligible = memberships.filter((membership) => isMembershipEligibleAt(membership, activity.startDate));
  const seen = new Set<string>();
  for (const membership of eligible) {
    if (seen.has(membership.personId)) throw new Error("ROSTER_AMBIGUOUS_MEMBERSHIP");
    seen.add(membership.personId);
  }
  return eligible;
}

function participantSnapshot(membership: Awaited<ReturnType<typeof eligibleMemberships>>[number], snapshotAt: Date) {
  return {
    sourceMembershipId: membership.id,
    territorySnapshotAt: snapshotAt,
    dioceseId: membership.paroisse.doyenne.dioceseId,
    deaneryId: membership.paroisse.doyenneId,
    parishId: membership.paroisseId,
    sectionId: membership.sectionId,
    teamId: membership.teamId,
    dioceseNameSnapshot: membership.paroisse.doyenne.diocese.name,
    deaneryNameSnapshot: membership.paroisse.doyenne.name,
    parishNameSnapshot: membership.paroisse.name,
    sectionNameSnapshot: membership.section.name,
    teamNameSnapshot: membership.team?.name ?? null,
  };
}

export async function listEligibleRosterMemberships(activity: { id: string; scopeType: ScopeType; scopeId: string; startDate: Date }) {
  const memberships = await eligibleMemberships(prisma, activity);
  return memberships.map((membership) => ({
    personId: membership.personId,
    firstName: membership.person.firstName,
    lastName: membership.person.lastName,
    parishName: membership.paroisse.name,
    sectionName: membership.section.name,
    teamName: membership.team?.name ?? null,
  }));
}

export function listActivityParticipants(activityId: string) {
  return prisma.activityParticipant.findMany({
    where: { activityId },
    orderBy: [{ status: "asc" }, { person: { lastName: "asc" } }, { person: { firstName: "asc" } }],
    select: {
      id: true,
      personId: true,
      status: true,
      registeredAt: true,
      confirmedAt: true,
      withdrawnAt: true,
      person: { select: { firstName: true, lastName: true } },
    },
  });
}

export function findActivityParticipant(activityId: string, participantId: string) {
  return prisma.activityParticipant.findFirst({
    where: { id: participantId, activityId },
    select: { id: true, personId: true, status: true },
  });
}

export function registerActivityParticipant(activityId: string, personId: string, accountId: string, expectedScope: { scopeType: ScopeType; scopeId: string }) {
  return prisma.$transaction(async (tx) => {
    const activity = await tx.activity.findUnique({ where: { id: activityId }, select: rosterActivitySelect });
    if (!activity || activity.rosterStatus !== "OPEN") throw new Error("ROSTER_NOT_OPEN");
    if (activity.scopeType !== expectedScope.scopeType || activity.scopeId !== expectedScope.scopeId) throw new Error("ROSTER_SCOPE_CHANGED");
    if (activity.authorizationRequired && activity.authorizingRequest?.status !== "APPROVED") throw new Error("ROSTER_AUTHORIZATION_PENDING");
    const memberships = await eligibleMemberships(tx, activity, personId);
    if (memberships.length !== 1) throw new Error("ROSTER_PERSON_NOT_ELIGIBLE");
    const existing = await tx.activityParticipant.findUnique({ where: { activityId_personId: { activityId, personId } } });
    const now = new Date();
    if (existing?.status === "REMOVED") throw new Error("ROSTER_PARTICIPANT_REMOVED");
    let participant;
    if (existing?.status === "WITHDRAWN") {
      const changed = await tx.activityParticipant.updateMany({
        where: { id: existing.id, activityId, status: "WITHDRAWN" },
        data: { status: "REGISTERED", registeredAt: now, confirmedAt: null, withdrawnAt: null },
      });
      if (changed.count !== 1) throw new Error("ROSTER_PARTICIPANT_CHANGED");
      participant = await tx.activityParticipant.findUniqueOrThrow({ where: { id: existing.id } });
    } else if (existing) {
      throw new Error("ROSTER_PARTICIPANT_ALREADY_REGISTERED");
    } else {
      participant = await tx.activityParticipant.create({
        data: { activityId, personId, status: "REGISTERED", registeredAt: now },
      });
    }
    await tx.auditLog.create({ data: {
      accountId,
      action: existing ? "REREGISTER_ACTIVITY_PARTICIPANT" : "REGISTER_ACTIVITY_PARTICIPANT",
      entityType: "ACTIVITY_PARTICIPANT",
      entityId: participant.id,
      before: existing ? {
        status: existing.status,
        registeredAt: existing.registeredAt,
        confirmedAt: existing.confirmedAt,
        withdrawnAt: existing.withdrawnAt,
      } : undefined,
      after: {
        activityId,
        personId,
        status: participant.status,
        registeredAt: participant.registeredAt,
        confirmedAt: participant.confirmedAt,
        withdrawnAt: participant.withdrawnAt,
      },
    } });
    return participant;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export function changeActivityParticipantStatus(input: { activityId: string; participantId: string; accountId: string; nextStatus: "CONFIRMED" | "WITHDRAWN"; expectedScope: { scopeType: ScopeType; scopeId: string } }) {
  return prisma.$transaction(async (tx) => {
    const activity = await tx.activity.findUnique({ where: { id: input.activityId }, select: rosterActivitySelect });
    if (!activity || activity.rosterStatus !== "OPEN") throw new Error("ROSTER_NOT_OPEN");
    if (activity.scopeType !== input.expectedScope.scopeType || activity.scopeId !== input.expectedScope.scopeId) throw new Error("ROSTER_SCOPE_CHANGED");
    if (activity.authorizationRequired && activity.authorizingRequest?.status !== "APPROVED") throw new Error("ROSTER_AUTHORIZATION_PENDING");
    const participant = await tx.activityParticipant.findFirst({ where: { id: input.participantId, activityId: input.activityId } });
    if (!participant) throw new Error("ROSTER_PARTICIPANT_NOT_FOUND");
    const allowed = input.nextStatus === "CONFIRMED"
      ? participant.status === "REGISTERED"
      : participant.status === "REGISTERED" || participant.status === "CONFIRMED";
    if (!allowed) throw new Error("ROSTER_PARTICIPANT_INVALID_TRANSITION");
    const now = new Date();
    const changed = await tx.activityParticipant.updateMany({
      where: { id: participant.id, activityId: input.activityId, status: participant.status },
      data: {
        status: input.nextStatus,
        ...(input.nextStatus === "CONFIRMED" ? { confirmedAt: now } : { withdrawnAt: now }),
      },
    });
    if (changed.count !== 1) throw new Error("ROSTER_PARTICIPANT_CHANGED");
    const after = await tx.activityParticipant.findUniqueOrThrow({ where: { id: participant.id } });
    await tx.auditLog.create({ data: {
      accountId: input.accountId,
      action: input.nextStatus === "CONFIRMED" ? "CONFIRM_ACTIVITY_PARTICIPANT" : "WITHDRAW_ACTIVITY_PARTICIPANT",
      entityType: "ACTIVITY_PARTICIPANT",
      entityId: participant.id,
      before: { status: participant.status, confirmedAt: participant.confirmedAt, withdrawnAt: participant.withdrawnAt },
      after: { status: after.status, confirmedAt: after.confirmedAt, withdrawnAt: after.withdrawnAt },
    } });
    return after;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export function freezeActivityRoster(input: {
  activityId: string;
  accountId: string;
  completeness: Exclude<RosterCompleteness, "UNKNOWN">;
  reason: string | null;
  expectedScope: { scopeType: ScopeType; scopeId: string };
}) {
  return prisma.$transaction(async (tx) => {
    const activity = await tx.activity.findUnique({ where: { id: input.activityId }, select: rosterActivitySelect });
    if (!activity) throw new Error("ROSTER_ACTIVITY_NOT_FOUND");
    if (activity.rosterStatus !== "OPEN") throw new Error("ROSTER_NOT_OPEN");
    if (activity.scopeType !== input.expectedScope.scopeType || activity.scopeId !== input.expectedScope.scopeId) throw new Error("ROSTER_SCOPE_CHANGED");
    if (!activity.rosterMode) throw new Error("ROSTER_MODE_MISSING");
    if (activity.authorizationRequired && activity.authorizingRequest?.status !== "APPROVED") throw new Error("ROSTER_AUTHORIZATION_PENDING");
    if (activity.authorizationRequired && !activity.activityType.requiresAuthorization) throw new Error("ROSTER_AUTHORIZATION_CONFIGURATION_INVALID");

    const frozenAt = new Date();
    const changed = await tx.activity.updateMany({
      where: {
        id: input.activityId,
        scopeType: input.expectedScope.scopeType,
        scopeId: input.expectedScope.scopeId,
        rosterStatus: "OPEN",
        rosterMode: activity.rosterMode,
        authorizingRequestId: activity.authorizingRequestId,
      },
      data: {
        rosterStatus: "FROZEN",
        rosterCompleteness: input.completeness,
        rosterFrozenAt: frozenAt,
        rosterFrozenByAccountId: input.accountId,
      },
    });
    if (changed.count !== 1) throw new Error("ROSTER_FREEZE_CONFLICT");

    const memberships = await eligibleMemberships(tx, activity);
    const membershipByPerson = new Map(memberships.map((membership) => [membership.personId, membership]));
    let participantCount: number;
    if (activity.rosterMode === "AUTOMATIC") {
      const existingCount = await tx.activityParticipant.count({ where: { activityId: input.activityId } });
      if (existingCount !== 0) throw new Error("ROSTER_AUTOMATIC_ALREADY_POPULATED");
      if (memberships.length) await tx.activityParticipant.createMany({
        data: memberships.map((membership) => ({
          activityId: input.activityId,
          personId: membership.personId,
          status: "EXPECTED" as ParticipantStatus,
          ...participantSnapshot(membership, frozenAt),
        })),
      });
      participantCount = memberships.length;
    } else {
      const participants = await tx.activityParticipant.findMany({ where: { activityId: input.activityId } });
      const activeParticipants = participants.filter((participant) => participant.status === "REGISTERED" || participant.status === "CONFIRMED");
      for (const participant of activeParticipants) {
        if (!membershipByPerson.has(participant.personId)) throw new Error("ROSTER_PARTICIPANT_NOT_ELIGIBLE");
      }
      for (const participant of participants) {
        const membership = membershipByPerson.get(participant.personId);
        if (!membership) continue;
        await tx.activityParticipant.update({
          where: { id: participant.id },
          data: participantSnapshot(membership, frozenAt),
        });
      }
      participantCount = activeParticipants.length;
    }
    await tx.auditLog.create({ data: {
      accountId: input.accountId,
      action: "FREEZE_ACTIVITY_ROSTER",
      entityType: "ACTIVITY",
      entityId: input.activityId,
      before: { rosterStatus: "OPEN", rosterCompleteness: activity.rosterCompleteness },
      after: {
        rosterStatus: "FROZEN",
        rosterMode: activity.rosterMode,
        rosterCompleteness: input.completeness,
        participantCount,
        frozenAt: frozenAt.toISOString(),
        ...(input.completeness === "PARTIAL" ? { reason: input.reason } : {}),
      },
    } });
    return { activityId: input.activityId, rosterStatus: "FROZEN" as const, rosterCompleteness: input.completeness, participantCount, rosterFrozenAt: frozenAt };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function scopeExists(scopeType: CreateActivityInput["scopeType"], scopeId: string) {
  if (scopeType === "DIOCESE") return Boolean(await prisma.diocese.findUnique({ where: { id: scopeId }, select: { id: true } }));
  if (scopeType === "DOYENNE") return Boolean(await prisma.doyenne.findUnique({ where: { id: scopeId }, select: { id: true } }));
  if (scopeType === "PAROISSE") return Boolean(await prisma.paroisse.findUnique({ where: { id: scopeId }, select: { id: true } }));
  if (scopeType === "SECTION") return Boolean(await prisma.section.findUnique({ where: { id: scopeId }, select: { id: true } }));
  return Boolean(await prisma.team.findUnique({ where: { id: scopeId }, select: { id: true } }));
}

export function findActivityType(id: string) {
  return prisma.activityType.findUnique({ where: { id }, select: { id: true, name: true, requiresValidation: true, requiresAuthorization: true, defaultRosterMode: true } });
}

export function findRequestType(code: string) {
  return prisma.requestType.findUnique({ where: { code } });
}

export function findActivityForAuthorizationResubmission(id: string) {
  return prisma.activity.findUnique({
    where: { id },
    select: {
      id: true, name: true, startDate: true, endDate: true, location: true,
      scopeType: true, scopeId: true, authorizationRequired: true,
      responsibleId: true,
      activityType: { select: { requiresAuthorization: true } },
      authorizationRequests: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { id: true, status: true, requestTypeId: true, decisionNote: true },
      },
    },
  });
}

export function createActivityAuthorizationResubmission(input: {
  activityId: string;
  name: string;
  startDate: Date;
  endDate: Date;
  location?: string | null;
  responsibleId: string;
  accountId: string;
  requestTypeId: string;
  requiredValidationLevel: "PAROISSE" | "DOYENNE" | "DIOCESE";
}) {
  return prisma.$transaction(async (tx) => {
    const latestRequest = await tx.certificateRequest.findFirst({
      where: { activityId: input.activityId },
      orderBy: { createdAt: "desc" },
      select: { status: true },
    });
    const pendingRequest = await tx.certificateRequest.findFirst({
      where: { activityId: input.activityId, status: { in: ["PENDING", "SECTION_APPROVED", "DOYENNE_APPROVED"] } },
      select: { id: true },
    });
    if (latestRequest?.status !== "REJECTED" || pendingRequest) throw new Error("ACTIVITY_AUTHORIZATION_NOT_RESUBMITTABLE");
    const activity = await tx.activity.update({
      where: { id: input.activityId },
      data: {
        name: input.name,
        startDate: input.startDate,
        endDate: input.endDate,
        location: input.location ?? null,
        // Une nouvelle demande remplace toute autorisation précédente dès sa soumission.
        authorizingRequestId: null,
      },
      select: { name: true, startDate: true, endDate: true, location: true },
    });
    const request = await tx.certificateRequest.create({
      data: {
        requestTypeId: input.requestTypeId,
        requesterId: input.responsibleId,
        createdById: input.responsibleId,
        activityId: input.activityId,
        requiredValidationLevel: input.requiredValidationLevel,
        validationSteps: { create: { level: "PAROISSE" } },
      },
      select: { id: true },
    });
    await tx.auditLog.create({
      data: {
        accountId: input.accountId,
        action: "RESUBMIT_ACTIVITY_AUTHORIZATION",
        entityType: "ACTIVITE",
        entityId: input.activityId,
        after: {
          requestId: request.id,
          name: activity.name,
          startDate: activity.startDate.toISOString(),
          endDate: activity.endDate.toISOString(),
          location: activity.location,
          requiredValidationLevel: input.requiredValidationLevel,
        },
      },
    });
    return { requestId: request.id };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export function createActivity(input: CreateActivityInput, rosterMode: ActivityRosterMode, rosterStatus: InitialActivityRosterStatus, responsibleId: string, actingAccountId: string, policy: { requiredValidationLevel: "PAROISSE" | "DOYENNE" | "DIOCESE"; requestTypeId: string } | null) {
  return prisma.$transaction(async (tx) => {
    const rosterCompleteness = "UNKNOWN" as const;
    const activity = await tx.activity.create({
      data: { ...input, rosterMode, rosterStatus, rosterCompleteness, responsibleId, authorizationRequired: Boolean(policy) },
      select: activitySelect,
    });
    let authorizationRequestId: string | null = null;
    if (policy) {
      const request = await tx.certificateRequest.create({
        data: {
          requestTypeId: policy.requestTypeId,
          requesterId: responsibleId,
          createdById: responsibleId,
          activityId: activity.id,
          requiredValidationLevel: policy.requiredValidationLevel,
          validationSteps: { create: { level: "PAROISSE" } },
        },
        select: { id: true },
      });
      authorizationRequestId = request.id;
      await tx.auditLog.create({ data: {
        accountId: actingAccountId,
        action: "CREATE_ACTIVITY_AUTHORIZATION_REQUEST",
        entityType: "CERTIFICATE_REQUEST",
        entityId: request.id,
        after: { activityId: activity.id, requiredValidationLevel: policy.requiredValidationLevel },
      } });
    }
    await tx.auditLog.create({
      data: {
        accountId: actingAccountId,
        action: "CREATE:ACTIVITE",
        entityType: "ACTIVITE",
        entityId: activity.id,
        after: {
          name: activity.name,
          scopeType: activity.scopeType,
          scopeId: activity.scopeId,
          startDate: activity.startDate.toISOString(),
          authorizationRequired: Boolean(policy),
          authorizationRequestId,
          rosterMode,
          rosterStatus,
          rosterCompleteness,
        },
      },
    });
    return { ...activity, authorizationRequestId };
  });
}

export function findActiveMembership(personId: string) {
  return prisma.membership.findFirst({
    where: { personId, isActive: true, endDate: null },
    select: { id: true, paroisseId: true, sectionId: true, teamId: true, paroisse: { select: { doyenneId: true } } },
    orderBy: { startDate: "desc" },
  });
}

export function listPresences(activityId: string) {
  return prisma.presence.findMany({
    where: { activityId },
    orderBy: { person: { lastName: "asc" } },
    select: {
      id: true, personId: true, participantId: true, present: true, status: true,
      justification: true, source: true, createdAt: true, updatedAt: true,
      recordedById: true, person: { select: { firstName: true, lastName: true } },
    },
  });
}

export async function listActivityRoster(activity: { id: string; scopeType: string; scopeId: string }) {
  const membershipScope: Prisma.MembershipWhereInput = activity.scopeType === "DIOCESE"
    ? { paroisse: { doyenne: { dioceseId: activity.scopeId } } }
    : activity.scopeType === "DOYENNE"
      ? { paroisse: { doyenneId: activity.scopeId } }
      : activity.scopeType === "PAROISSE"
        ? { paroisseId: activity.scopeId }
        : activity.scopeType === "SECTION"
          ? { sectionId: activity.scopeId }
          : { teamId: activity.scopeId };

  const [memberships, presences] = await Promise.all([
    prisma.membership.findMany({
      where: { ...membershipScope, isActive: true, endDate: null, person: { status: "ACTIVE" } },
      orderBy: [{ person: { lastName: "asc" } }, { person: { firstName: "asc" } }],
      select: {
        personId: true,
        person: { select: {
          firstName: true,
          lastName: true,
          gradeHistory: { where: { endedAt: null }, orderBy: { obtainedAt: "desc" }, take: 1, select: { grade: { select: { name: true } } } },
        } },
        section: { select: { name: true } },
        team: { select: { name: true } },
      },
    }),
    prisma.presence.findMany({
      where: { activityId: activity.id },
      select: { personId: true, present: true, source: true, createdAt: true },
    }),
  ]);

  const attendance = new Map(presences.map((presence) => [presence.personId, presence]));
  const seen = new Set<string>();
  return memberships.flatMap((membership) => {
    if (seen.has(membership.personId)) return [];
    seen.add(membership.personId);
    const presence = attendance.get(membership.personId);
    return [{
      personId: membership.personId,
      firstName: membership.person.firstName,
      lastName: membership.person.lastName,
      grade: membership.person.gradeHistory[0]?.grade.name ?? null,
      section: membership.section.name,
      team: membership.team?.name ?? null,
      present: presence?.present ?? null,
      recordedAt: presence?.createdAt ?? null,
      source: presence?.source ?? null,
    }];
  });
}

export async function listFrozenActivityAttendance(activityId: string) {
  const participants = await prisma.activityParticipant.findMany({
    where: { activityId, status: { notIn: ["WITHDRAWN", "REMOVED"] } },
    orderBy: [{ person: { lastName: "asc" } }, { person: { firstName: "asc" } }],
    select: {
      id: true,
      personId: true,
      status: true,
      dioceseNameSnapshot: true,
      deaneryNameSnapshot: true,
      parishNameSnapshot: true,
      sectionNameSnapshot: true,
      teamNameSnapshot: true,
      person: { select: { firstName: true, lastName: true } },
    },
  });
  if (!participants.length) return [];
  const presences = await prisma.presence.findMany({
    where: { activityId, personId: { in: participants.map((participant) => participant.personId) } },
    select: { id: true, personId: true, participantId: true, present: true, status: true, justification: true, source: true, createdAt: true, updatedAt: true, recordedById: true },
  });
  const byPerson = new Map(presences.map((presence) => [presence.personId, presence]));
  return participants.map((participant) => {
    const presence = byPerson.get(participant.personId);
    return {
      participantId: participant.id,
      personId: participant.personId,
      firstName: participant.person.firstName,
      lastName: participant.person.lastName,
      grade: null,
      section: participant.sectionNameSnapshot ?? "Section inconnue au gel",
      team: participant.teamNameSnapshot,
      parish: participant.parishNameSnapshot,
      status: presence?.status ?? (presence ? attendanceStatusFromLegacyBoolean(presence.present) : null),
      justification: presence?.justification ?? null,
      recordedAt: presence?.updatedAt ?? presence?.createdAt ?? null,
      recordedById: presence?.recordedById ?? null,
      source: presence?.source ?? null,
      legacyPresence: Boolean(presence && (!presence.participantId || !presence.status)),
    };
  });
}

export async function listLegacyActivityAttendance(activity: { id: string; scopeType: string; scopeId: string }) {
  const [roster, presences] = await Promise.all([listActivityRoster(activity), listPresences(activity.id)]);
  const byPerson = new Map(roster.map((member) => [member.personId, member]));
  for (const presence of presences) {
    if (!byPerson.has(presence.personId)) {
      byPerson.set(presence.personId, {
        personId: presence.personId,
        firstName: presence.person.firstName,
        lastName: presence.person.lastName,
        grade: null,
        section: "Ancienne feuille",
        team: null,
        present: presence.present,
        recordedAt: presence.updatedAt ?? presence.createdAt,
        source: presence.source,
      });
    }
  }
  return [...byPerson.values()].map((member) => {
    const presence = presences.find((item) => item.personId === member.personId);
    return {
      participantId: presence?.participantId ?? null,
      personId: member.personId,
      firstName: member.firstName,
      lastName: member.lastName,
      grade: member.grade,
      section: member.section,
      team: member.team,
      parish: null,
      status: presence?.status ?? (presence ? attendanceStatusFromLegacyBoolean(presence.present) : null),
      justification: presence?.justification ?? null,
      recordedAt: presence?.updatedAt ?? presence?.createdAt ?? member.recordedAt ?? null,
      recordedById: presence?.recordedById ?? null,
      source: presence?.source ?? member.source ?? null,
      legacyPresence: true,
    };
  });
}

export function upsertRosterPresence(input: {
  activityId: string;
  participantId: string;
  recordedById: string;
  status: AttendanceStatus;
  justification: string | null;
  expectedScope: { scopeType: ScopeType; scopeId: string };
}) {
  return prisma.$transaction(async (tx) => {
    const activity = await tx.activity.findUnique({
      where: { id: input.activityId },
      select: {
        scopeType: true, scopeId: true, rosterStatus: true, authorizationRequired: true,
        authorizingRequest: { select: { status: true } },
      },
    });
    if (!activity) throw new Error("PRESENCE_ACTIVITY_NOT_FOUND");
    if (activity.rosterStatus === "CLOSED") throw new Error("PRESENCE_ROSTER_CLOSED");
    if (activity.rosterStatus !== "FROZEN") throw new Error("PRESENCE_ROSTER_NOT_FROZEN");
    if (activity.scopeType !== input.expectedScope.scopeType || activity.scopeId !== input.expectedScope.scopeId) throw new Error("PRESENCE_SCOPE_CHANGED");
    if (activity.authorizationRequired && activity.authorizingRequest?.status !== "APPROVED") throw new Error("PRESENCE_AUTHORIZATION_PENDING");

    const participant = await tx.activityParticipant.findFirst({
      where: { id: input.participantId, activityId: input.activityId },
      select: { id: true, personId: true, status: true },
    });
    if (!participant) throw new Error("PRESENCE_PARTICIPANT_NOT_FOUND");
    if (participant.status === "WITHDRAWN" || participant.status === "REMOVED") throw new Error("PRESENCE_PARTICIPANT_INACTIVE");

    const key = { activityId_personId: { activityId: input.activityId, personId: participant.personId } };
    const before = await tx.presence.findUnique({ where: key });
    if (before?.participantId && before.participantId !== participant.id) throw new Error("PRESENCE_PARTICIPANT_MISMATCH");
    const present = legacyPresenceBoolean(input.status);
    const after = await tx.presence.upsert({
      where: key,
      create: {
        activityId: input.activityId,
        personId: participant.personId,
        participantId: participant.id,
        recordedById: input.recordedById,
        status: input.status,
        present,
        justification: input.justification,
        source: "MANUAL",
      },
      update: {
        participantId: participant.id,
        recordedById: input.recordedById,
        status: input.status,
        present,
        justification: input.justification,
        source: "MANUAL",
      },
    });
    await tx.auditLog.create({
      data: {
        accountId: input.recordedById,
        action: before ? "UPDATE:PRESENCE" : "CREATE:PRESENCE",
        entityType: "PRESENCE",
        entityId: after.id,
        before: before ? {
          participantId: before.participantId,
          status: before.status,
          present: before.present,
          justification: before.justification,
          recordedById: before.recordedById,
        } : undefined,
        after: {
          activityId: input.activityId,
          participantId: participant.id,
          personId: participant.personId,
          status: after.status,
          present: after.present,
          justification: after.justification,
          recordedById: input.recordedById,
          source: after.source,
        },
      },
    });
    return { ...after, participantId: participant.id, status: input.status };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export function closeActivityAttendance(input: {
  activityId: string;
  accountId: string;
  expectedScope: { scopeType: ScopeType; scopeId: string };
}) {
  return prisma.$transaction(async (tx) => {
    const activity = await tx.activity.findUnique({
      where: { id: input.activityId },
      select: {
        scopeType: true, scopeId: true, rosterStatus: true, authorizationRequired: true,
        authorizingRequestId: true, authorizingRequest: { select: { status: true } },
      },
    });
    if (!activity) throw new Error("PRESENCE_ACTIVITY_NOT_FOUND");
    if (activity.rosterStatus !== "FROZEN") throw new Error(activity.rosterStatus === "CLOSED" ? "PRESENCE_ROSTER_CLOSED" : "PRESENCE_ROSTER_NOT_FROZEN");
    if (activity.scopeType !== input.expectedScope.scopeType || activity.scopeId !== input.expectedScope.scopeId) throw new Error("PRESENCE_SCOPE_CHANGED");
    if (activity.authorizationRequired && activity.authorizingRequest?.status !== "APPROVED") throw new Error("PRESENCE_AUTHORIZATION_PENDING");

    const activeParticipants = await tx.activityParticipant.findMany({
      where: { activityId: input.activityId, status: { notIn: ["WITHDRAWN", "REMOVED"] } },
      select: { id: true, personId: true },
    });
    const expected = activeParticipants.length;
    const recorded = expected
      ? await tx.presence.count({ where: { activityId: input.activityId, personId: { in: activeParticipants.map((participant) => participant.personId) } } })
      : 0;
    const closedAt = new Date();
    const changed = await tx.activity.updateMany({
      where: {
        id: input.activityId,
        scopeType: input.expectedScope.scopeType,
        scopeId: input.expectedScope.scopeId,
        rosterStatus: "FROZEN",
        authorizingRequestId: activity.authorizingRequestId,
      },
      data: { rosterStatus: "CLOSED", rosterClosedAt: closedAt, rosterClosedByAccountId: input.accountId },
    });
    if (changed.count !== 1) throw new Error("PRESENCE_CLOSE_CONFLICT");
    await tx.auditLog.create({
      data: {
        accountId: input.accountId,
        action: "CLOSE_ACTIVITY_ATTENDANCE",
        entityType: "ACTIVITY",
        entityId: input.activityId,
        before: { rosterStatus: "FROZEN" },
        after: { rosterStatus: "CLOSED", closedAt: closedAt.toISOString(), expected, recorded, unrecorded: expected - recorded },
      },
    });
    return { activityId: input.activityId, rosterStatus: "CLOSED" as const, closedAt, expected, recorded, unrecorded: expected - recorded };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
