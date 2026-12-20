import { authorize } from "@/lib/rbac/authorize";
import { getSession } from "@/lib/auth";
import { adminRoleLabels, getAdminContext } from "@/lib/admin/context";
import { membershipScopeWhere } from "@/lib/admin/portal-data";
import { fieldErrorsOf } from "@/lib/members/identity";
import { prisma } from "@/lib/prisma";
import { createHash, randomBytes } from "node:crypto";
import QRCode from "qrcode";
import { createCertificatePdf } from "@/lib/pdf/simple";
import { CEREMONY_REQUEST_CODE, createCertificateRequestSchema, overrideCertificateRequestSchema, rejectCertificateRequestSchema } from "./schema";
import * as repository from "./repository";
import { isOverrideDelayMet, nextValidationLevel, statusAfterApproval, type ValidationLevel } from "./workflow";

// Module requests : CertificateRequest, Certificate — WF-13, WF-27 (circuit anti-auto-validation D-062)
// Chaque fonction exportée ici doit commencer par authorize() avant toute
// opération, puis valider l entrée (schéma Zod), puis déléguer à repository.ts.
export const _authorizeRef = authorize;

export class RequestValidationError extends Error {
  constructor(message: string, readonly fieldErrors?: Record<string, string>) { super(message); }
}
export class RequestForbiddenError extends Error {}

function targetForValidation(level: ValidationLevel, membership: { paroisseId: string; paroisse: { doyenneId: string; doyenne: { dioceseId: string } } }) {
  if (level === "PAROISSE") return { type: "PAROISSE" as const, id: membership.paroisseId };
  if (level === "DOYENNE") return { type: "DOYENNE" as const, id: membership.paroisse.doyenneId };
  return { type: "DIOCESE" as const, id: membership.paroisse.doyenne.dioceseId };
}

function expectedStatusForLevel(level: ValidationLevel) {
  return level === "PAROISSE" ? "PENDING" as const : level === "DOYENNE" ? "SECTION_APPROVED" as const : "DOYENNE_APPROVED" as const;
}

function ensureValidatorRole(session: NonNullable<Awaited<ReturnType<typeof getSession>>>, level: ValidationLevel) {
  const expectedRole = level === "PAROISSE" ? "ADMIN_PAROISSE" : level === "DOYENNE" ? "ADMIN_DOYENNE" : "SUPER_ADMIN";
  if (!session.roles.some((role) => role.roleCode === expectedRole)) {
    throw new RequestForbiddenError(`Étape réservée : ${adminRoleLabels[expectedRole]}.`);
  }
}

/** Celui qui décide n'est ni le bénéficiaire ni l'auteur de la demande. */
function refuseOwnRequest(session: { personId: string }, request: { requesterId: string; createdById: string }) {
  if (request.requesterId === session.personId || request.createdById === session.personId) {
    throw new RequestForbiddenError("Vous ne pouvez pas décider d’une demande que vous avez faite ou qui vous concerne.");
  }
}

/** Demande hors activité, faite avec le rôle actif pour un membre de son périmètre ; le diocèse décide. */
export async function createCertificateRequest(raw: unknown) {
  const session = await getSession();
  if (!session) throw new RequestForbiddenError("Connexion requise.");
  const parsed = createCertificateRequestSchema.safeParse(raw);
  if (!parsed.success) throw new RequestValidationError("Vérifiez les champs signalés.", fieldErrorsOf(parsed.error));
  const { role, scopeId, ...input } = parsed.data;
  const context = await getAdminContext(session, role, scopeId);
  if (!context?.canCreateRequest) throw new RequestForbiddenError("Votre rôle ne permet pas de faire cette demande.");
  const [requestType, beneficiary] = await Promise.all([
    repository.findIndividualRequestType(input.requestTypeId),
    prisma.person.findFirst({ where: { id: input.requesterId, status: "ACTIVE", memberships: { some: membershipScopeWhere(context) } }, select: { id: true } }),
  ]);
  if (!requestType) throw new RequestValidationError("Vérifiez les champs signalés.", { requestTypeId: "Choisissez un type de demande de la liste." });
  if (!beneficiary) throw new RequestForbiddenError("Cette personne ne fait pas partie des membres que vous gérez.");
  if (requestType.code === CEREMONY_REQUEST_CODE && !input.details) {
    throw new RequestValidationError("Vérifiez les champs signalés.", { details: "Précisez la date souhaitée, le lieu et les personnes concernées." });
  }
  const request = await repository.createRequest({ ...input, createdById: session.personId, createdByAccountId: session.accountId });
  if (!request) throw new RequestValidationError("Une demande de ce type attend déjà une réponse pour cette personne.");
  return request;
}

export async function listMyRequests(page: number, pageSize: number) {
  const session = await getSession();
  if (!session) throw new RequestForbiddenError("Connexion requise.");
  const [items, total] = await repository.listRequests(session.personId, (page - 1) * pageSize, pageSize);
  return { items, total };
}

export async function approveCertificateRequest(id: string) {
  const session = await getSession();
  if (!session) throw new RequestForbiddenError("Connexion requise.");
  const request = await repository.findRequestForApproval(id);
  if (!request) throw new RequestValidationError("Demande introuvable.");
  refuseOwnRequest(session, request);
  const membership = request.requester.memberships[0];
  if (!membership) throw new RequestValidationError("Rattachement du demandeur introuvable.");
  let level: ValidationLevel;
  try { level = nextValidationLevel(request.status, request.requiredValidationLevel) as ValidationLevel; }
  catch { throw new RequestValidationError("Le circuit enregistré pour cette demande est invalide."); }
  if (!level) throw new RequestValidationError("Cette demande n'a plus d'étape de validation en attente.");
  ensureValidatorRole(session, level);
  const target = targetForValidation(level, membership);
  const check = await authorize({ resourceCode: "DEMANDE", actionCode: "VALIDATE", targetScopeType: target.type, targetScopeId: target.id });
  if (!check.allowed) throw new RequestForbiddenError(check.reason);
  const nextStatus = statusAfterApproval(level, request.requiredValidationLevel);
  const certificate = nextStatus === "APPROVED" && request.requestType.generatesCertificate
    ? await createCertificatePayload(id, request.requester.firstName, request.requester.lastName, request.requestType.name)
    : undefined;
  try {
    return { stage: nextStatus, request: await repository.approveAtLevel({
      id, expectedStatus: expectedStatusForLevel(level), nextStatus, level,
      nextLevel: nextValidationLevel(nextStatus, request.requiredValidationLevel),
      validatorId: session.personId, validatorAccountId: session.accountId, certificate,
    }) };
  } catch (error) {
    if (error instanceof Error && ["REQUEST_ALREADY_DECIDED", "REQUEST_STEP_NOT_PENDING"].includes(error.message)) throw new RequestValidationError("La demande vient d’être traitée par une autre personne. Actualisez la liste.");
    if (error instanceof Error && ["ACTIVITY_AUTHORIZATION_NOT_APPROVED", "ACTIVITY_AUTHORIZATION_NOT_REQUIRED", "ACTIVITY_AUTHORIZATION_NOT_APPLICABLE", "ACTIVITY_AUTHORIZATION_CHANGED"].includes(error.message)) throw new RequestValidationError("L’autorisation de l’activité a changé ou ne correspond plus à cette demande. Actualisez le dossier.");
    throw error;
  }
}

/** Dérogation diocésaine limitée à l'étape courante et aux cas sans validateur disponible après 72 h. */
export async function overrideCertificateRequest(id: string, raw: unknown) {
  const session = await getSession();
  if (!session) throw new RequestForbiddenError("Connexion requise.");
  const parsed = overrideCertificateRequestSchema.safeParse(raw);
  if (!parsed.success) throw new RequestValidationError(parsed.error.message);
  if (!session.roles.some((role) => role.roleCode === "SUPER_ADMIN" && role.scopeType === "DIOCESE")) {
    throw new RequestForbiddenError("Seul l’administrateur diocésain peut utiliser cette dérogation.");
  }

  const request = await repository.findRequestForApproval(id);
  if (!request) throw new RequestValidationError("Demande introuvable.");
  refuseOwnRequest(session, request);
  const membership = request.requester.memberships[0];
  if (!membership) throw new RequestValidationError("Rattachement du demandeur introuvable.");
  let level: ValidationLevel;
  try { level = nextValidationLevel(request.status, request.requiredValidationLevel) as ValidationLevel; }
  catch { throw new RequestValidationError("Le circuit enregistré pour cette demande est invalide."); }
  if (!level) throw new RequestValidationError("Cette demande n'a plus d'étape de validation en attente.");

  const target = targetForValidation(level, membership);
  const permission = await authorize({ resourceCode: "DEMANDE", actionCode: "VALIDATE", targetScopeType: target.type, targetScopeId: target.id });
  if (!permission.allowed) throw new RequestForbiddenError(permission.reason);
  const currentStep = request.validationSteps.find((step) => step.level === level && step.status === "PENDING");
  if (!currentStep) throw new RequestValidationError("L'étape courante n'est plus en attente.");
  const pendingForMs = Date.now() - currentStep.createdAt.getTime();
  if (!isOverrideDelayMet(currentStep.createdAt)) throw new RequestValidationError("La dérogation n'est possible qu'après 72 heures d'attente de l'étape courante.");
  if (await repository.hasActiveValidator(level, target)) throw new RequestForbiddenError("Une personne peut déjà valider cette étape.");

  const nextStatus = statusAfterApproval(level, request.requiredValidationLevel);
  const certificate = nextStatus === "APPROVED" && request.requestType.generatesCertificate
    ? await createCertificatePayload(id, request.requester.firstName, request.requester.lastName, request.requestType.name)
    : undefined;
  try {
    return { stage: nextStatus, request: await repository.approveAtLevel({
      id,
      expectedStatus: expectedStatusForLevel(level),
      nextStatus,
      level,
      nextLevel: nextValidationLevel(nextStatus, request.requiredValidationLevel),
      validatorId: session.personId,
      validatorAccountId: session.accountId,
      override: {
        reason: parsed.data.reason,
        pendingForMs,
        targetScope: target,
        nextScope: nextValidationLevel(nextStatus, request.requiredValidationLevel)
          ? targetForValidation(nextValidationLevel(nextStatus, request.requiredValidationLevel) as ValidationLevel, membership)
          : null,
      },
      certificate,
    }) };
  } catch (error) {
    if (error instanceof Error && error.message === "OVERRIDE_DELAY_NOT_MET") throw new RequestValidationError("La dérogation n'est possible qu'après 72 heures d'attente de l'étape courante.");
    if (error instanceof Error && ["ACTIVITY_AUTHORIZATION_NOT_APPROVED", "ACTIVITY_AUTHORIZATION_NOT_REQUIRED", "ACTIVITY_AUTHORIZATION_NOT_APPLICABLE", "ACTIVITY_AUTHORIZATION_CHANGED"].includes(error.message)) throw new RequestValidationError("L’autorisation de l’activité a changé ou ne correspond plus à cette demande. Actualisez le dossier.");
    if (error instanceof Error && error.message === "OVERRIDE_VALIDATOR_AVAILABLE") throw new RequestForbiddenError("Une personne peut déjà valider cette étape.");
    if (error instanceof Error && ["REQUEST_ALREADY_DECIDED", "REQUEST_STEP_NOT_PENDING"].includes(error.message)) throw new RequestValidationError("La demande vient d’être traitée par une autre personne. Actualisez la liste.");
    throw error;
  }
}

async function createCertificatePayload(requestId: string, firstName: string, lastName: string, requestTypeName: string) {
  const uniqueNumber = `DAL-${new Date().getUTCFullYear()}-${randomBytes(5).toString("hex").toUpperCase()}`;
  const verificationUrl = `${process.env.SITE_URL ?? "http://localhost:3000"}/verify/${uniqueNumber}`;
  const qrCode = await QRCode.toDataURL(verificationUrl, { errorCorrectionLevel: "M" });
  const contentSnapshot = { templateVersion: "attestation-v1" as const, requestTypeName, beneficiaryName: `${firstName} ${lastName}`, uniqueNumber, verificationUrl };
  const pdf = createCertificatePdf(contentSnapshot);
  return { uniqueNumber, qrCode, contentHash: createHash("sha256").update(pdf).digest("hex"), pdfUrl: `/api/requests/${requestId}/certificate`, templateUsed: contentSnapshot.templateVersion, contentSnapshot };
}

export async function rejectCertificateRequest(id: string, raw: unknown) {
  const session = await getSession();
  if (!session) throw new RequestForbiddenError("Connexion requise.");
  const parsed = rejectCertificateRequestSchema.safeParse(raw);
  if (!parsed.success) throw new RequestValidationError(parsed.error.message);
  const request = await repository.findRequestForApproval(id);
  if (!request) throw new RequestValidationError("Demande introuvable.");
  refuseOwnRequest(session, request);
  const membership = request.requester.memberships[0];
  if (!membership) throw new RequestValidationError("Rattachement du demandeur introuvable.");
  let level: ValidationLevel;
  try { level = nextValidationLevel(request.status, request.requiredValidationLevel) as ValidationLevel; }
  catch { throw new RequestValidationError("Le circuit enregistré pour cette demande est invalide."); }
  if (!level) throw new RequestValidationError("Cette demande n'a plus d'étape de validation en attente.");
  ensureValidatorRole(session, level);
  const target = targetForValidation(level, membership);
  const check = await authorize({ resourceCode: "DEMANDE", actionCode: "REJECT", targetScopeType: target.type, targetScopeId: target.id });
  if (!check.allowed) throw new RequestForbiddenError(check.reason);
  try {
    return await repository.rejectRequest({ id, expectedStatus: expectedStatusForLevel(level), level, validatorId: session.personId, validatorAccountId: session.accountId, decisionNote: parsed.data.reason });
  } catch (error) {
    if (error instanceof Error && ["REQUEST_ALREADY_DECIDED", "REQUEST_STEP_NOT_PENDING"].includes(error.message)) throw new RequestValidationError("La demande vient d’être traitée par une autre personne. Actualisez la liste.");
    throw error;
  }
}
