import { authorize } from "@/lib/rbac/authorize";
import { isRecoveryFreezeWindow } from "@/lib/recovery-policy";
import { getSession } from "@/lib/auth";
import { closeAttendanceSchema, createActivitySchema, freezeRosterSchema, recordPresenceSchema, resubmitActivityAuthorizationSchema, rosterParticipantActionSchema, rosterParticipantSchema } from "./schema";
import { authorizationPolicy, type ActivityScopeType } from "./authorization-policy";
import { initialActivityRosterStatus, resolveActivityRosterMode } from "./roster-policy";
import * as repository from "./repository";

// Module activities : Activity, Presence, CeremonySession, PilgrimageLogistics — WF-09, WF-10, WF-14, WF-15, WF-25, WF-28
// Chaque fonction exportée ici doit commencer par authorize() avant toute
// opération, puis valider l entrée (schéma Zod), puis déléguer à repository.ts.
export const _authorizeRef = authorize;

export class ActivitiesValidationError extends Error {}
export class ActivitiesForbiddenError extends Error {}
export class ActivitiesAuthorizationPendingError extends Error {}
export class ActivitiesRosterError extends ActivitiesValidationError {}

const rosterRefusals: Record<string, string> = {
  ROSTER_PARTICIPANT_ALREADY_REGISTERED: "Cette personne est déjà inscrite.",
  ROSTER_PARTICIPANT_REMOVED: "Cette personne a été retirée de la liste des participants.",
  ROSTER_PERSON_NOT_ELIGIBLE: "Cette personne ne peut pas participer : aucun rattachement actif ici à la date de l’activité.",
  ROSTER_PARTICIPANT_NOT_ELIGIBLE: "Un participant n’a plus de rattachement actif ici. Actualisez la liste.",
  PRESENCE_ROSTER_CLOSED: "La feuille d’appel est clôturée.",
};

/** Le code technique du dépôt n'est jamais montré à l'écran. */
function rosterRefusal(code: string) {
  return rosterRefusals[code] ?? "La liste ou la feuille d’appel vient de changer. Actualisez la page et réessayez.";
}

export async function listMyActivities(page: number, pageSize: number) {
  const session = await getSession();
  if (!session) throw new ActivitiesForbiddenError("Connexion requise.");
  const membership = await repository.findActiveMembership(session.personId);
  const personalScopes = membership
    ? [
        { scopeType: "DOYENNE", scopeId: membership.paroisse.doyenneId },
        { scopeType: "PAROISSE", scopeId: membership.paroisseId },
        { scopeType: "SECTION", scopeId: membership.sectionId },
        ...(membership.teamId ? [{ scopeType: "EQUIPE", scopeId: membership.teamId }] : []),
      ]
    : [];
  const scopes = await repository.resolveVisibleScopes([...session.roles, ...session.mandates.map((item) => ({ scopeType: item.scopeType, scopeId: item.scopeId })), ...personalScopes]);
  const [items, total] = await repository.listActivities(scopes, (page - 1) * pageSize, pageSize);
  return { items, total };
}

export async function createActivity(raw: unknown) {
  const session = await getSession();
  if (!session) throw new ActivitiesForbiddenError("Connexion requise.");
  const parsed = createActivitySchema.safeParse(raw);
  if (!parsed.success) throw new ActivitiesValidationError(parsed.error.message);
  const activityType = await repository.findActivityType(parsed.data.activityTypeId);
  if (!activityType) {
    throw new ActivitiesValidationError("Le type d'activité est introuvable.");
  }
  if (!(await repository.scopeExists(parsed.data.scopeType, parsed.data.scopeId))) {
    throw new ActivitiesValidationError("Le lieu de l’activité est introuvable.");
  }
  const check = await authorize({ resourceCode: "ACTIVITE", actionCode: "CREATE", targetScopeType: parsed.data.scopeType, targetScopeId: parsed.data.scopeId });
  if (!check.allowed) throw new ActivitiesForbiddenError(check.reason);
  const rosterMode = resolveActivityRosterMode(activityType.defaultRosterMode, parsed.data.rosterMode);
  if (!rosterMode) {
    throw new ActivitiesValidationError("Choisissez comment constituer la liste des participants.");
  }
  const policy = authorizationPolicy({ requiresAuthorization: activityType.requiresAuthorization, scopeType: parsed.data.scopeType });
  const rosterStatus = initialActivityRosterStatus(Boolean(policy));
  if (!policy) return repository.createActivity(parsed.data, rosterMode, rosterStatus, session.personId, session.accountId, null);
  if (!(await repository.findActiveMembership(session.personId))) {
    throw new ActivitiesValidationError("Un rattachement actif de l’organisateur est nécessaire pour suivre les validations territoriales.");
  }
  const requestType = await repository.findRequestType(policy.requestTypeCode);
  if (!requestType || requestType.requiredValidationLevel !== policy.requiredValidationLevel || requestType.generatesCertificate) {
    throw new ActivitiesValidationError("Le type de demande d’autorisation correspondant n’est pas configuré correctement.");
  }
  return repository.createActivity(parsed.data, rosterMode, rosterStatus, session.personId, session.accountId, {
    requiredValidationLevel: policy.requiredValidationLevel,
    requestTypeId: requestType.id,
  });
}

export async function resubmitActivityAuthorization(raw: unknown) {
  const session = await getSession();
  if (!session) throw new ActivitiesForbiddenError("Connexion requise.");
  const parsed = resubmitActivityAuthorizationSchema.safeParse(raw);
  if (!parsed.success) throw new ActivitiesValidationError(parsed.error.message);
  const activity = await repository.findActivityForAuthorizationResubmission(parsed.data.activityId);
  if (!activity) throw new ActivitiesValidationError("Activité introuvable.");
  if (!activity.authorizationRequired || !activity.activityType.requiresAuthorization) {
    throw new ActivitiesValidationError("Cette activité ne relève pas d’une autorisation officielle.");
  }
  const permission = await authorize({ resourceCode: "ACTIVITE", actionCode: "CREATE", targetScopeType: activity.scopeType, targetScopeId: activity.scopeId });
  if (!permission.allowed) throw new ActivitiesForbiddenError(permission.reason);
  if (activity.responsibleId !== session.personId) {
    throw new ActivitiesForbiddenError("Seul l’organisateur de l’activité peut soumettre sa révision.");
  }
  const latestRequest = activity.authorizationRequests[0];
  if (!latestRequest || latestRequest.status !== "REJECTED") {
    throw new ActivitiesValidationError("Une nouvelle soumission est possible uniquement après le refus de la dernière demande.");
  }
  const membership = await repository.findActiveMembership(session.personId);
  if (!membership) throw new ActivitiesValidationError("Un rattachement actif de l’organisateur est nécessaire.");
  if (!["DIOCESE", "DOYENNE", "PAROISSE", "SECTION", "EQUIPE"].includes(activity.scopeType)) {
    throw new ActivitiesValidationError("Le lieu de cette activité ne permet pas de savoir qui doit l’autoriser.");
  }
  const policy = authorizationPolicy({ requiresAuthorization: true, scopeType: activity.scopeType as ActivityScopeType });
  if (!policy) throw new ActivitiesValidationError("Politique d’autorisation introuvable.");
  const requestType = await repository.findRequestType(policy.requestTypeCode);
  if (!requestType || requestType.requiredValidationLevel !== policy.requiredValidationLevel || requestType.generatesCertificate) {
    throw new ActivitiesValidationError("Le type de demande d’autorisation correspondant n’est pas configuré correctement.");
  }
  try {
    return await repository.createActivityAuthorizationResubmission({
      ...parsed.data,
      responsibleId: session.personId,
      accountId: session.accountId,
      requestTypeId: requestType.id,
      requiredValidationLevel: policy.requiredValidationLevel,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "ACTIVITY_AUTHORIZATION_NOT_RESUBMITTABLE") {
      throw new ActivitiesValidationError("La demande a changé d’état. Actualisez la page avant de réessayer.");
    }
    throw error;
  }
}

function ensureActivityAuthorization(activity: Awaited<ReturnType<typeof repository.findActivity>>) {
  if (activity?.authorizationRequired && activity.authorizingRequest?.status !== "APPROVED") {
    throw new ActivitiesAuthorizationPendingError("L’autorisation officielle de cette activité n’a pas encore été approuvée.");
  }
}

export async function listActivityPresences(id: string) {
  const session = await getSession();
  if (!session) throw new ActivitiesForbiddenError("Connexion requise.");
  const activity = await repository.findActivity(id);
  if (!activity) throw new ActivitiesValidationError("Activité introuvable.");
  const check = await authorize({ resourceCode: "ACTIVITE", actionCode: "READ", targetScopeType: activity.scopeType, targetScopeId: activity.scopeId });
  if (!check.allowed) throw new ActivitiesForbiddenError(check.reason);
  if (activity.authorizationRequired && activity.authorizingRequest?.status !== "APPROVED") {
    return { activity, members: [], authorizationPending: true as const, pointageUnavailable: true as const, canRecord: false, expected: 0, recorded: 0, unrecorded: 0, legacyReadOnly: false };
  }
  if (activity.rosterStatus === "FROZEN" || activity.rosterStatus === "CLOSED") {
    const [members, writePermission] = await Promise.all([
      repository.listFrozenActivityAttendance(id),
      authorize({ resourceCode: "PRESENCE", actionCode: "CREATE", targetScopeType: activity.scopeType, targetScopeId: activity.scopeId }),
    ]);
    const recorded = members.filter((member) => member.status !== null).length;
    return {
      activity,
      members,
      authorizationPending: false as const,
      pointageUnavailable: false as const,
      canRecord: activity.rosterStatus === "FROZEN" && writePermission.allowed,
      expected: members.length,
      recorded,
      unrecorded: members.length - recorded,
      legacyReadOnly: false as const,
    };
  }
  if (activity.rosterMode === null && activity.rosterStatus === null) {
    const members = await repository.listLegacyActivityAttendance(activity);
    const recorded = members.filter((member) => member.status !== null).length;
    return {
      activity,
      members,
      authorizationPending: false as const,
      pointageUnavailable: true as const,
      canRecord: false,
      expected: members.length,
      recorded,
      unrecorded: members.length - recorded,
      legacyReadOnly: true as const,
    };
  }
  return {
    activity,
    members: [],
    authorizationPending: false as const,
    pointageUnavailable: true as const,
    canRecord: false,
    expected: 0,
    recorded: 0,
    unrecorded: 0,
    legacyReadOnly: false as const,
  };
}

export async function recordPresence(id: string, raw: unknown) {
  const session = await getSession();
  if (!session) throw new ActivitiesForbiddenError("Connexion requise.");
  const parsed = recordPresenceSchema.safeParse(raw);
  if (!parsed.success) throw new ActivitiesValidationError(parsed.error.message);
  const activity = await repository.findActivity(id);
  if (!activity) throw new ActivitiesValidationError("Activité introuvable.");
  const check = await authorize({ resourceCode: "PRESENCE", actionCode: "CREATE", targetScopeType: activity.scopeType, targetScopeId: activity.scopeId });
  if (!check.allowed) throw new ActivitiesForbiddenError(check.reason);
  ensureActivityAuthorization(activity);
  if (activity.rosterStatus !== "FROZEN") {
    throw new ActivitiesRosterError(activity.rosterStatus === "CLOSED" ? "La feuille d’appel est clôturée." : "La liste des participants doit être arrêtée avant l’appel.");
  }
  try {
    return await repository.upsertRosterPresence({
      activityId: id,
      participantId: parsed.data.participantId,
      recordedById: session.accountId,
      status: parsed.data.status,
      justification: parsed.data.justification?.trim() || null,
      expectedScope: { scopeType: activity.scopeType, scopeId: activity.scopeId },
    });
  } catch (error) {
    if (isPrismaSerializationConflict(error)) throw new ActivitiesRosterError("Le pointage ou la clôture a changé simultanément. Actualisez la feuille et réessayez.");
    if (error instanceof Error && error.message === "PRESENCE_AUTHORIZATION_PENDING") throw new ActivitiesAuthorizationPendingError("L’autorisation officielle de cette activité n’a pas été approuvée.");
    if (error instanceof Error && error.message.startsWith("PRESENCE_")) throw new ActivitiesRosterError(rosterRefusal(error.message));
    throw error;
  }
}

export async function closeActivityAttendance(activityId: string, raw: unknown) {
  const session = await getSession();
  if (!session) throw new ActivitiesForbiddenError("Connexion requise.");
  const parsed = closeAttendanceSchema.safeParse(raw);
  if (!parsed.success) throw new ActivitiesValidationError(parsed.error.message);
  const activity = await repository.findActivity(activityId);
  if (!activity) throw new ActivitiesValidationError("Activité introuvable.");
  const check = await authorize({ resourceCode: "PRESENCE", actionCode: "CREATE", targetScopeType: activity.scopeType, targetScopeId: activity.scopeId });
  if (!check.allowed) throw new ActivitiesForbiddenError(check.reason);
  ensureActivityAuthorization(activity);
  if (activity.rosterStatus !== "FROZEN") throw new ActivitiesRosterError("Arrêtez la liste des participants avant de clôturer la feuille d’appel.");
  try {
    return await repository.closeActivityAttendance({
      activityId,
      accountId: session.accountId,
      expectedScope: { scopeType: activity.scopeType, scopeId: activity.scopeId },
    });
  } catch (error) {
    if (isPrismaSerializationConflict(error)) throw new ActivitiesRosterError("Le pointage ou la clôture a changé simultanément. Actualisez la feuille et réessayez.");
    if (error instanceof Error && error.message === "PRESENCE_AUTHORIZATION_PENDING") throw new ActivitiesAuthorizationPendingError("L’autorisation officielle de cette activité n’a pas été approuvée.");
    if (error instanceof Error && error.message.startsWith("PRESENCE_")) throw new ActivitiesRosterError(rosterRefusal(error.message));
    throw error;
  }
}

function assertRosterAuthorization(activity: NonNullable<Awaited<ReturnType<typeof repository.findRosterActivity>>>) {
  if (activity.authorizationRequired && activity.authorizingRequest?.status !== "APPROVED") {
    throw new ActivitiesAuthorizationPendingError("L’autorisation officielle doit être approuvée avant d’ouvrir la liste des participants.");
  }
}

export async function getActivityRoster(id: string) {
  const session = await getSession();
  if (!session) throw new ActivitiesForbiddenError("Connexion requise.");
  const activity = await repository.findRosterActivity(id);
  if (!activity) throw new ActivitiesValidationError("Activité introuvable.");
  const permission = await authorize({ resourceCode: "ACTIVITE", actionCode: "READ", targetScopeType: activity.scopeType, targetScopeId: activity.scopeId });
  if (!permission.allowed) throw new ActivitiesForbiddenError(permission.reason);
  if (activity.authorizationRequired && activity.authorizingRequest?.status !== "APPROVED") {
    return { activity, authorizationPending: true as const, candidates: [], participants: [] };
  }
  if (activity.rosterStatus === "NOT_OPEN" || !activity.rosterStatus) {
    return { activity, authorizationPending: false as const, rosterUnavailable: true as const, candidates: [], participants: [] };
  }
  const [participants, candidates] = await Promise.all([
    repository.listActivityParticipants(id),
    activity.rosterStatus === "OPEN"
      ? repository.listEligibleRosterMemberships(activity)
      : Promise.resolve([]),
  ]);
  return { activity, authorizationPending: false as const, rosterUnavailable: false as const, candidates, participants };
}

async function loadRosterForMutation(id: string, actionCode: "CREATE" | "READ", options: { recoveryFreeze?: boolean } = {}) {
  const session = await getSession();
  if (!session) throw new ActivitiesForbiddenError("Connexion requise.");
  const activity = await repository.findRosterActivity(id);
  if (!activity) throw new ActivitiesValidationError("Activité introuvable.");
  // Accès de secours : le gel (et lui seul) passe par le droit d'appel, le jour de l'activité.
  const recoveryFreeze = options.recoveryFreeze && session.authMethod === "RECOVERY";
  if (recoveryFreeze && !isRecoveryFreezeWindow(activity, Date.now())) {
    throw new ActivitiesForbiddenError("En accès de secours, la liste ne s’arrête que le jour de l’activité.");
  }
  const permission = recoveryFreeze
    ? await authorize({ resourceCode: "PRESENCE", actionCode: "CREATE", targetScopeType: activity.scopeType, targetScopeId: activity.scopeId })
    : await authorize({ resourceCode: "ACTIVITE", actionCode, targetScopeType: activity.scopeType, targetScopeId: activity.scopeId });
  if (!permission.allowed) throw new ActivitiesForbiddenError(permission.reason);
  assertRosterAuthorization(activity);
  if (activity.rosterStatus !== "OPEN") throw new ActivitiesRosterError("La liste des participants n’est pas ouverte aux modifications.");
  if (!activity.rosterMode) throw new ActivitiesRosterError("Le mode de la liste des participants n’est pas configuré.");
  return { session, activity };
}

export async function registerRosterParticipant(activityId: string, raw: unknown) {
  const parsed = rosterParticipantSchema.safeParse(raw);
  if (!parsed.success) throw new ActivitiesValidationError(parsed.error.message);
  const { session, activity } = await loadRosterForMutation(activityId, "CREATE");
  if (activity.rosterMode !== "EXPLICIT") throw new ActivitiesRosterError("Cette liste se remplit automatiquement : aucune inscription à la main.");
  try {
    return await repository.registerActivityParticipant(activityId, parsed.data.personId, session.accountId, {
      scopeType: activity.scopeType,
      scopeId: activity.scopeId,
    });
  } catch (error) {
    if (isPrismaSerializationConflict(error)) throw new ActivitiesRosterError("La liste ou l’inscription vient d’être modifiée par une autre personne. Actualisez la page et réessayez.");
    if (error instanceof Error && error.message === "ROSTER_AUTHORIZATION_PENDING") throw new ActivitiesAuthorizationPendingError("L’autorisation officielle doit être approuvée avant d’ouvrir la liste des participants.");
    if (error instanceof Error && error.message.startsWith("ROSTER_")) throw new ActivitiesRosterError(rosterRefusal(error.message));
    throw error;
  }
}

export async function updateRosterParticipant(activityId: string, participantId: string, raw: unknown) {
  const parsed = rosterParticipantActionSchema.safeParse(raw);
  if (!parsed.success) throw new ActivitiesValidationError(parsed.error.message);
  const { session, activity } = await loadRosterForMutation(activityId, "CREATE");
  if (activity.rosterMode !== "EXPLICIT") throw new ActivitiesRosterError("Cette liste se remplit automatiquement : aucune inscription à la main.");
  try {
    return await repository.changeActivityParticipantStatus({
      activityId,
      participantId,
      accountId: session.accountId,
      nextStatus: parsed.data.action === "CONFIRM" ? "CONFIRMED" : "WITHDRAWN",
      expectedScope: { scopeType: activity.scopeType, scopeId: activity.scopeId },
    });
  } catch (error) {
    if (isPrismaSerializationConflict(error)) throw new ActivitiesRosterError("La liste ou l’inscription vient d’être modifiée par une autre personne. Actualisez la page et réessayez.");
    if (error instanceof Error && error.message === "ROSTER_AUTHORIZATION_PENDING") throw new ActivitiesAuthorizationPendingError("L’autorisation officielle doit être approuvée avant d’ouvrir la liste des participants.");
    if (error instanceof Error && error.message.startsWith("ROSTER_")) throw new ActivitiesRosterError(rosterRefusal(error.message));
    throw error;
  }
}

export async function withdrawOwnRosterParticipation(activityId: string, participantId: string) {
  const session = await getSession();
  if (!session) throw new ActivitiesForbiddenError("Connexion requise.");
  const activity = await repository.findRosterActivity(activityId);
  if (!activity) throw new ActivitiesValidationError("Activité introuvable.");
  const participant = await repository.findActivityParticipant(activityId, participantId);
  if (!participant) throw new ActivitiesValidationError("Inscription introuvable.");
  if (participant.personId !== session.personId) throw new ActivitiesForbiddenError("Cette inscription appartient à une autre personne.");
  assertRosterAuthorization(activity);
  if (activity.rosterStatus !== "OPEN") throw new ActivitiesRosterError("La liste des participants n’est pas ouverte aux modifications.");
  if (activity.rosterMode !== "EXPLICIT") throw new ActivitiesRosterError("Cette liste se remplit automatiquement : aucun retrait à la main.");
  try {
    return await repository.changeActivityParticipantStatus({
      activityId,
      participantId,
      accountId: session.accountId,
      nextStatus: "WITHDRAWN",
      expectedScope: { scopeType: activity.scopeType, scopeId: activity.scopeId },
    });
  } catch (error) {
    if (isPrismaSerializationConflict(error)) throw new ActivitiesRosterError("La liste ou l’inscription vient d’être modifiée par une autre personne. Actualisez la page et réessayez.");
    if (error instanceof Error && error.message === "ROSTER_AUTHORIZATION_PENDING") throw new ActivitiesAuthorizationPendingError("L’autorisation officielle doit être approuvée avant d’ouvrir la liste des participants.");
    if (error instanceof Error && error.message.startsWith("ROSTER_")) throw new ActivitiesRosterError(rosterRefusal(error.message));
    throw error;
  }
}

export async function freezeActivityRoster(id: string, raw: unknown) {
  const parsed = freezeRosterSchema.safeParse(raw);
  if (!parsed.success) throw new ActivitiesValidationError(parsed.error.message);
  const { session, activity } = await loadRosterForMutation(id, "CREATE", { recoveryFreeze: true });
  const completeness = parsed.data.completeness ?? (activity.rosterMode === "AUTOMATIC" ? "COMPLETE" : undefined);
  if (!completeness) throw new ActivitiesRosterError("Indiquez si la liste est complète ou partielle.");
  if (completeness === "PARTIAL" && !parsed.data.reason) throw new ActivitiesRosterError("Un motif est obligatoire pour arrêter une liste partielle.");
  if (completeness !== "COMPLETE" && completeness !== "PARTIAL") throw new ActivitiesRosterError("Indiquez si la liste est complète ou partielle.");
  try {
    return await repository.freezeActivityRoster({
      activityId: id,
      accountId: session.accountId,
      completeness,
      reason: completeness === "PARTIAL" ? parsed.data.reason! : null,
      expectedScope: { scopeType: activity.scopeType, scopeId: activity.scopeId },
    });
  } catch (error) {
    if (isPrismaSerializationConflict(error)) throw new ActivitiesRosterError("La liste vient d’être modifiée par une autre personne. Actualisez la page et réessayez.");
    if (error instanceof Error && error.message.startsWith("ROSTER_")) throw new ActivitiesRosterError(rosterRefusal(error.message));
    throw error;
  }
}

function isPrismaSerializationConflict(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "P2034";
}
