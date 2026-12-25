"use server";

import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { z } from "zod";
import { getSession, hashPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { authorize } from "@/lib/rbac/authorize";
import { getAdminContext } from "@/lib/admin/context";
import { getPersonRecord } from "@/lib/admin/portal-data";
import { revalidatePath } from "next/cache";
import { clientIp } from "@/lib/client-ip";
import { errorCode, logger } from "@/lib/logger";
import { enrollMember, findSamePeople } from "@/lib/members/enrollment";
import { isUnder18 } from "@/lib/members/age";
import { fieldErrorsOf, identitySchema, optionalEmail as registrationEmail, optionalPhone as registrationPhone } from "@/lib/members/identity";
import { withSerializationRetry } from "@/modules/requests/serialization-retry";
import { placeId } from "@/modules/organisation/schema";

export type UpdatePersonState = { error?: string; errors?: Record<string, string>; updated?: boolean; values?: Record<string, string> };

const optionalPhone = z.preprocess((value) => typeof value === "string" && !value.trim() ? undefined : value, z.string().trim().max(24, "Saisissez un numéro de téléphone valide.").regex(/^[+0-9 ()-]+$/, "Saisissez un numéro de téléphone valide.").optional());
const optionalEmail = z.preprocess((value) => typeof value === "string" && !value.trim() ? undefined : value, z.string().trim().email("Saisissez une adresse e-mail valide, ou laissez le champ vide.").max(160, "Saisissez une adresse e-mail valide.").optional());
const optionalText = (max: number) => z.preprocess((value) => typeof value === "string" && !value.trim() ? undefined : value, z.string().trim().max(max, `Limitez ce champ à ${max} caractères.`).optional());

const ownContactSchema = z.object({ phone: optionalPhone, email: optionalEmail, addressLine: optionalText(180), addressCity: optionalText(100), addressPostalCode: optionalText(20) });

export async function updateOwnContact(_previous: UpdatePersonState, formData: FormData): Promise<UpdatePersonState> {
  const session = await getSession();
  if (!session) return { error: "Votre session a expiré. Reconnectez-vous." };
  const values = Object.fromEntries(["phone", "email", "addressLine", "addressCity", "addressPostalCode"].map((key) => [key, String(formData.get(key) ?? "")]));
  const parsed = ownContactSchema.safeParse(values);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) errors[String(issue.path[0] ?? "form")] = issue.message;
    // React vide le formulaire après l'action : la saisie revient pour être corrigée.
    return { errors, values };
  }
  const permission = await authorize({ resourceCode: "UTILISATEUR", actionCode: "UPDATE", targetScopeType: "SELF", targetScopeId: session.personId });
  if (!permission.allowed) return { error: "La modification de vos coordonnées n’est pas autorisée." };
  const before = await prisma.person.findUnique({ where: { id: session.personId }, select: { phone: true, email: true, addressLine: true, addressCity: true, addressPostalCode: true } });
  if (!before) return { error: "Votre profil est introuvable." };
  const after = { phone: parsed.data.phone ?? null, email: parsed.data.email ?? null, addressLine: parsed.data.addressLine ?? null, addressCity: parsed.data.addressCity ?? null, addressPostalCode: parsed.data.addressPostalCode ?? null };
  const ipAddress = clientIp(await headers());
  try {
    await prisma.$transaction(async (tx) => {
      await tx.person.update({ where: { id: session.personId }, data: after });
      await tx.auditLog.create({ data: { accountId: session.accountId, action: "UPDATE_OWN_CONTACT", entityType: "PERSON", entityId: session.personId, before, after, ipAddress } });
    });
    revalidatePath("/espace/profil");
    return { updated: true };
  } catch {
    return { error: "La mise à jour n’a pas abouti. Réessayez." };
  }
}

const civilIdentitySchema = z.object({ personId: z.string().uuid(), role: z.enum(["SUPER_ADMIN", "ADMIN_DOYENNE", "ADMIN_PAROISSE"]), scopeId: placeId(), firstName: z.string().trim().min(1).max(80), lastName: z.string().trim().min(1).max(80), birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), guardianId: z.preprocess((value) => value === "" ? undefined : value, z.string().uuid().optional()), guardianFirstName: optionalText(80), guardianLastName: optionalText(80) }).superRefine((value, ctx) => {
  if (value.guardianId && (!value.guardianFirstName || !value.guardianLastName)) ctx.addIssue({ code: "custom", path: ["guardianFirstName"], message: "Renseignez les deux noms du représentant légal." });
  if (!value.guardianId && (value.guardianFirstName || value.guardianLastName)) ctx.addIssue({ code: "custom", path: ["guardianId"], message: "Le représentant légal n’est plus associé à cette fiche." });
});

export async function updatePersonCivilIdentity(_previous: UpdatePersonState, formData: FormData): Promise<UpdatePersonState> {
  const session = await getSession();
  if (!session) return { error: "Votre session a expiré. Reconnectez-vous." };
  const parsed = civilIdentitySchema.safeParse(Object.fromEntries(["personId", "role", "scopeId", "firstName", "lastName", "birthDate", "guardianId", "guardianFirstName", "guardianLastName"].map((key) => [key, formData.get(key)])));
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) errors[String(issue.path[0] ?? "form")] = issue.message;
    return { errors };
  }
  const data = parsed.data;
  const context = await getAdminContext(session, data.role, data.scopeId);
  if (!context?.canUpdateIdentity || !context.canReadPeople) return { error: "La modification d’état civil n’est pas autorisée ici." };
  const person = await getPersonRecord(context, data.personId);
  if (!person) return { error: "Cette personne ne fait pas partie des membres que vous gérez." };
  const birthDate = new Date(`${data.birthDate}T00:00:00.000Z`);
  if (!Number.isFinite(birthDate.getTime()) || birthDate > new Date() || birthDate.toISOString().slice(0, 10) !== data.birthDate) return { errors: { birthDate: "Indiquez une date de naissance valide." } };
  const duplicate = await prisma.person.findFirst({ where: { id: { not: data.personId }, firstName: { equals: data.firstName, mode: "insensitive" }, lastName: { equals: data.lastName, mode: "insensitive" }, birthDate }, select: { id: true } });
  if (duplicate) return { error: "Une autre personne possède déjà ces éléments d’identité. Vérifiez la liste des membres avant de modifier." };
  const ipAddress = clientIp(await headers());
  try {
    await prisma.$transaction(async (tx) => {
      const before = await tx.person.findUniqueOrThrow({ where: { id: data.personId }, select: { firstName: true, lastName: true, birthDate: true } });
      const guardianBefore = data.guardianId ? await tx.tutor.findFirst({ where: { id: data.guardianId, minorPersonId: data.personId }, select: { firstName: true, lastName: true } }) : null;
      if (data.guardianId && !guardianBefore) throw new Error("GUARDIAN_NOT_FOUND");
      await tx.person.update({ where: { id: data.personId }, data: { firstName: data.firstName, lastName: data.lastName, birthDate } });
      if (data.guardianId && data.guardianFirstName && data.guardianLastName) await tx.tutor.update({ where: { id: data.guardianId }, data: { firstName: data.guardianFirstName, lastName: data.guardianLastName } });
      await tx.auditLog.create({ data: { accountId: session.accountId, action: "UPDATE_PERSON_CIVIL_IDENTITY", entityType: "PERSON", entityId: data.personId, before: { ...before, guardian: guardianBefore }, after: { firstName: data.firstName, lastName: data.lastName, birthDate, guardian: data.guardianId ? { firstName: data.guardianFirstName, lastName: data.guardianLastName } : null }, ipAddress } });
    });
    revalidatePath(`/admin/personnes/${data.personId}`);
    revalidatePath("/admin/personnes");
    return { updated: true };
  } catch {
    return { error: "La modification de l’état civil n’a pas abouti. Réessayez." };
  }
}

export type CreateMembershipState = { error?: string; errors?: Record<string, string>; created?: boolean };

const membershipSchema = z.object({
  personId: z.string().uuid(),
  role: z.literal("ADMIN_PAROISSE"),
  scopeId: placeId(),
  sectionId: placeId("Choisissez une section."),
  teamId: z.preprocess((value) => value || undefined, placeId().optional()),
});

/** Crée uniquement un rattachement initial. Une mutation/transfert suit le
 * workflow de pré-inscription et son arbitrage, jamais cette action directe. */
export async function createPersonMembership(_previous: CreateMembershipState, formData: FormData): Promise<CreateMembershipState> {
  const session = await getSession();
  if (!session) return { error: "Votre session a expiré. Reconnectez-vous." };
  const parsed = membershipSchema.safeParse(Object.fromEntries(["personId", "role", "scopeId", "sectionId", "teamId"].map((key) => [key, formData.get(key)])));
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) errors[String(issue.path[0] ?? "form")] = issue.message;
    return { errors };
  }
  const data = parsed.data;
  const context = await getAdminContext(session, data.role, data.scopeId);
  if (!context?.canManageMembership || !context.canReadPeople) return { error: "Vous n’avez pas le droit de rattacher une personne à cette paroisse." };
  if (context.assignment.scopeType !== "PAROISSE") return { error: "La paroisse sélectionnée n’est pas valide." };
  const person = await getPersonRecord(context, data.personId);
  if (!person) return { error: "Cette personne ne fait pas partie des membres que vous gérez." };
  if (person.status !== "ACTIVE") return { error: "Une personne suspendue ou archivée ne peut pas être rattachée à une paroisse." };

  let parishId: string;
  let sectionId: string;
  let teamId: string | null = data.teamId ?? null;
  const section = await prisma.section.findFirst({
    where: { id: data.sectionId, paroisseId: context.assignment.scopeId ?? "", isActive: true, paroisse: { isActive: true, doyenne: { isActive: true } } },
    select: { id: true, paroisseId: true },
  });
  if (!section) return { error: "La section sélectionnée n’est pas active dans votre paroisse." };
  if (teamId) {
    const team = await prisma.team.findFirst({ where: { id: teamId, sectionId: section.id, isActive: true }, select: { id: true } });
    if (!team) return { error: "L’équipe sélectionnée ne dépend pas de cette section ou n’est plus active." };
  }
  parishId = section.paroisseId;
  sectionId = section.id;

  const allowed = await authorize({ resourceCode: "APPARTENANCE", actionCode: "CREATE", targetScopeType: context.assignment.scopeType, targetScopeId: context.assignment.scopeId! });
  if (!allowed.allowed) return { error: "L’autorisation de rattachement a été refusée." };

  const now = new Date();
  const year = now.getUTCFullYear();
  const pastoralYear = `${year}-${year + 1}`;
  const requestHeaders = await headers();
  const ipAddress = clientIp(requestHeaders);
  try {
    await prisma.$transaction(async (tx) => {
      const person = await tx.person.findFirst({ where: { id: data.personId, status: "ACTIVE" }, select: { id: true } });
      if (!person) throw new Error("PERSON_NOT_ACTIVE");
      const activeMembership = await tx.membership.findFirst({ where: { personId: person.id, isActive: true }, select: { id: true } });
      if (activeMembership) throw new Error("ACTIVE_MEMBERSHIP_EXISTS");
      const membership = await tx.membership.create({ data: { personId: person.id, paroisseId: parishId, sectionId, teamId, pastoralYear, isActive: true, startDate: now } });
      await tx.auditLog.create({ data: {
        accountId: session.accountId, action: "CREATE_PERSON_MEMBERSHIP", entityType: "MEMBERSHIP", entityId: membership.id,
        after: { personId: person.id, parishId, sectionId, teamId, pastoralYear, accountCreated: false, appRoleAssigned: false, mandateCreated: false }, ipAddress,
      } });
    }, { isolationLevel: "Serializable" });
    return { created: true };
  } catch (error) {
    const code = typeof error === "object" && error && "code" in error ? String(error.code) : error instanceof Error ? error.message : "UNKNOWN";
    if (code === "ACTIVE_MEMBERSHIP_EXISTS") return { error: "Cette personne est déjà rattachée à une paroisse. Pour en changer, elle fait une demande de changement de paroisse sur la page de pré-inscription." };
    if (code === "PERSON_NOT_ACTIVE") return { error: "Une personne suspendue ou archivée ne peut pas être rattachée à une paroisse." };
    if (code === "P2034") return { error: "Un rattachement concurrent a été détecté. Actualisez la fiche avant de réessayer." };
    return { error: "Le rattachement n’a pas abouti. Actualisez la fiche puis réessayez." };
  }
}

export type MandateState = { error?: string; errors?: Record<string, string>; created?: boolean; ended?: boolean };
type MandateScopeType = "DIOCESE" | "DOYENNE" | "PAROISSE" | "SECTION" | "EQUIPE";
const mandateSchema = z.object({
  personId: z.string().uuid(),
  role: z.enum(["SUPER_ADMIN", "ADMIN_DOYENNE", "ADMIN_PAROISSE"]),
  actorScopeId: placeId().or(z.literal("")),
  fonctionCode: z.string().trim().min(2).max(50),
  scopeType: z.enum(["DIOCESE", "DOYENNE", "PAROISSE", "SECTION", "EQUIPE"]),
  scopeId: placeId("Choisissez un lieu."),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.preprocess((value) => value === "" ? undefined : value, z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()),
  appointmentReference: z.preprocess((value) => typeof value === "string" && !value.trim() ? undefined : value, z.string().trim().max(160).optional()),
});

type AdminContext = NonNullable<Awaited<ReturnType<typeof getAdminContext>>>;

async function isMandateTargetAllowed(context: AdminContext, target: { scopeType: MandateScopeType; scopeId: string }) {
  const { roleCode, scopeType, scopeId } = context.assignment;
  if (roleCode === "ADMIN_DOYENNE") {
    if (target.scopeType !== "DOYENNE" || target.scopeId !== scopeId) return false;
    const deanery = await prisma.doyenne.findFirst({ where: { id: target.scopeId, isActive: true, diocese: { isActive: true } }, select: { id: true } });
    return Boolean(deanery);
  }
  if (roleCode === "ADMIN_PAROISSE") {
    if (!scopeId || !["PAROISSE", "SECTION", "EQUIPE"].includes(target.scopeType)) return false;
    let parishId: string | undefined;
    if (target.scopeType === "PAROISSE") parishId = target.scopeId;
    if (target.scopeType === "SECTION") {
      const section = await prisma.section.findFirst({
        where: { id: target.scopeId, isActive: true, paroisse: { isActive: true, doyenne: { isActive: true } } },
        select: { paroisseId: true },
      });
      parishId = section?.paroisseId;
    }
    if (target.scopeType === "EQUIPE") {
      const team = await prisma.team.findFirst({
        where: { id: target.scopeId, isActive: true, section: { isActive: true, paroisse: { isActive: true, doyenne: { isActive: true } } } },
        select: { section: { select: { paroisseId: true } } },
      });
      parishId = team?.section.paroisseId;
    }
    if (parishId !== scopeId) return false;
    const activeParish = await prisma.paroisse.findFirst({ where: { id: parishId, isActive: true, doyenne: { isActive: true } }, select: { id: true } });
    return Boolean(activeParish);
  }
  if (roleCode !== "SUPER_ADMIN" || scopeType !== "DIOCESE") return false;
  let dioceseId: string | undefined;
  if (target.scopeType === "DIOCESE") dioceseId = (await prisma.diocese.findFirst({ where: { id: target.scopeId, isActive: true }, select: { id: true } }))?.id;
  if (target.scopeType === "DOYENNE") dioceseId = (await prisma.doyenne.findFirst({ where: { id: target.scopeId, isActive: true, diocese: { isActive: true } }, select: { dioceseId: true } }))?.dioceseId;
  if (target.scopeType === "PAROISSE") {
    const parish = await prisma.paroisse.findFirst({ where: { id: target.scopeId, isActive: true, doyenne: { isActive: true, diocese: { isActive: true } } }, select: { doyenne: { select: { dioceseId: true } } } });
    dioceseId = parish?.doyenne.dioceseId;
  }
  if (target.scopeType === "SECTION") {
    const section = await prisma.section.findFirst({
      where: { id: target.scopeId, isActive: true, paroisse: { isActive: true, doyenne: { isActive: true, diocese: { isActive: true } } } },
      select: { paroisse: { select: { doyenne: { select: { dioceseId: true } } } } },
    });
    dioceseId = section?.paroisse.doyenne.dioceseId;
  }
  if (target.scopeType === "EQUIPE") {
    const team = await prisma.team.findFirst({
      where: { id: target.scopeId, isActive: true, section: { isActive: true, paroisse: { isActive: true, doyenne: { isActive: true, diocese: { isActive: true } } } } },
      select: {
        section: {
          select: {
            paroisse: {
              select: { doyenne: { select: { dioceseId: true } } },
            },
          },
        },
      },
    });
    dioceseId = team?.section.paroisse.doyenne.dioceseId;
  }
  return Boolean(dioceseId && (!scopeId || dioceseId === scopeId));
}

function parseMandateDate(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
}

export async function createPersonMandate(_previous: MandateState, formData: FormData): Promise<MandateState> {
  const session = await getSession();
  if (!session) return { error: "Votre session a expiré. Reconnectez-vous." };
  const parsed = mandateSchema.safeParse(Object.fromEntries(["personId", "role", "actorScopeId", "fonctionCode", "scopeType", "scopeId", "startDate", "endDate", "appointmentReference"].map((key) => [key, formData.get(key)])));
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) errors[String(issue.path[0] ?? "form")] = issue.message;
    return { errors };
  }
  const data = parsed.data;
  const context = await getAdminContext(session, data.role, data.actorScopeId);
  if (!context?.canCreateMandate || !context.canReadPeople) return { error: "Vous n’êtes pas autorisé à attribuer une fonction ici." };
  const person = await getPersonRecord(context, data.personId);
  if (!person) return { error: "Cette personne ne fait pas partie des membres que vous gérez." };
  if (person.status !== "ACTIVE") return { error: "Une personne suspendue ou archivée ne peut pas recevoir de nouvelle fonction." };

  const startDate = parseMandateDate(data.startDate);
  const endDate = data.endDate ? parseMandateDate(data.endDate) : null;
  if (!startDate) return { errors: { startDate: "Indiquez une date de début valide." } };
  if (data.endDate && !endDate) return { errors: { endDate: "Indiquez une date de fin valide." } };
  if (endDate && endDate < startDate) return { errors: { endDate: "La fin de la fonction ne peut pas précéder son début." } };
  if (!(await isMandateTargetAllowed(context, { scopeType: data.scopeType, scopeId: data.scopeId }))) return { error: "Le lieu choisi est inactif ou ne dépend pas de vous." };

  const fonction = await prisma.fonction.findUnique({ where: { code: data.fonctionCode }, select: { id: true, code: true } });
  if (!fonction || fonction.code === "REFERENT_SECURITE") return { error: "Cette fonction n’est pas attribuable depuis la fiche personne." };
  if (fonction.code === "AUMONIER" && (data.role !== "SUPER_ADMIN" || !data.appointmentReference)) return { error: "Une nomination d’aumônier doit être enregistrée par le diocèse avec la référence de la décision déjà validée." };
  if (fonction.code === "CHEF_SECTION" && (data.role !== "ADMIN_PAROISSE" || data.scopeType !== "SECTION")) return { error: "La fonction de responsable est attribuée par l’administrateur paroissial, pour une section." };

  const permission = await authorize({ resourceCode: "MANDAT", actionCode: "CREATE", targetScopeType: data.scopeType, targetScopeId: data.scopeId });
  if (!permission.allowed) return { error: "Vous n’êtes pas autorisé à attribuer cette fonction." };
  const now = new Date();
  const headersList = await headers();
  const ipAddress = clientIp(headersList);
  try {
    await prisma.$transaction(async (tx) => {
      const overlap = await tx.mandate.findFirst({ where: {
        personId: data.personId, fonctionId: fonction.id, scopeType: data.scopeType, scopeId: data.scopeId,
        status: "ACTIVE", startDate: { lte: endDate ?? new Date("9999-12-31T00:00:00.000Z") },
        OR: [{ endDate: null }, { endDate: { gte: startDate } }],
      }, select: { id: true } });
      if (overlap) throw new Error("OVERLAPPING_MANDATE");
      const mandate = await tx.mandate.create({ data: {
        personId: data.personId, fonctionId: fonction.id, scopeType: data.scopeType, scopeId: data.scopeId,
        startDate, endDate, status: "ACTIVE", createdByAccountId: session.accountId, updatedByAccountId: session.accountId,
        ...(fonction.code === "AUMONIER" ? { appointmentReference: data.appointmentReference, validatedAt: now, validatedByAccountId: session.accountId } : {}),
      } });
      await tx.auditLog.create({ data: {
        accountId: session.accountId, action: fonction.code === "AUMONIER" ? "RECORD_DIOCESAN_CHAPLAIN_NOMINATION" : "CREATE_MANDATE",
        entityType: "MANDATE", entityId: mandate.id,
        after: { personId: data.personId, fonctionCode: fonction.code, scopeType: data.scopeType, scopeId: data.scopeId, startDate, endDate, validatedByDiocese: fonction.code === "AUMONIER", appointmentReference: fonction.code === "AUMONIER" ? data.appointmentReference : null }, ipAddress,
      } });
    }, { isolationLevel: "Serializable" });
    revalidatePath(`/admin/personnes/${data.personId}`);
    return { created: true };
  } catch (error) {
    const code = typeof error === "object" && error && "code" in error ? String(error.code) : error instanceof Error ? error.message : "UNKNOWN";
    if (code === "OVERLAPPING_MANDATE") return { error: "Cette personne a déjà cette fonction sur cette période." };
    if (code === "P2034") return { error: "Une modification concurrente a été détectée. Actualisez la fiche avant de réessayer." };
    return { error: "La fonction n’a pas pu être enregistrée. Actualisez la fiche puis réessayez." };
  }
}

const endMandateSchema = z.object({ mandateId: z.string().uuid(), personId: z.string().uuid(), role: z.enum(["SUPER_ADMIN", "ADMIN_DOYENNE", "ADMIN_PAROISSE"]), actorScopeId: placeId().or(z.literal("")) });

export async function endPersonMandate(_previous: MandateState, formData: FormData): Promise<MandateState> {
  const session = await getSession();
  if (!session) return { error: "Votre session a expiré. Reconnectez-vous." };
  const parsed = endMandateSchema.safeParse(Object.fromEntries(["mandateId", "personId", "role", "actorScopeId"].map((key) => [key, formData.get(key)])));
  if (!parsed.success) return { error: "Les informations de fin de fonction sont invalides. Actualisez la fiche." };
  const data = parsed.data;
  const context = await getAdminContext(session, data.role, data.actorScopeId);
  if (!context?.canEndMandate || !context.canReadPeople || !(await getPersonRecord(context, data.personId))) return { error: "Vous n’êtes pas autorisé à terminer cette fonction." };
  const mandate = await prisma.mandate.findFirst({ where: { id: data.mandateId, personId: data.personId, status: "ACTIVE" }, select: { scopeType: true, scopeId: true, startDate: true, endDate: true, fonction: { select: { code: true } } } });
  if (!mandate || !mandate.scopeId || !["DIOCESE", "DOYENNE", "PAROISSE", "SECTION", "EQUIPE"].includes(mandate.scopeType)) return { error: "Cette fonction n’est plus active ou ne peut pas être terminée depuis cette fiche." };
  const now = new Date();
  if (mandate.startDate > now || (mandate.endDate && mandate.endDate < now)) return { error: "Seule une fonction en cours peut être terminée." };
  if (!(await isMandateTargetAllowed(context, { scopeType: mandate.scopeType as MandateScopeType, scopeId: mandate.scopeId }))) return { error: "Cette fonction ne dépend pas de vous." };
  const permission = await authorize({ resourceCode: "MANDAT", actionCode: "REVOKE", targetScopeType: mandate.scopeType, targetScopeId: mandate.scopeId });
  if (!permission.allowed) return { error: "Vous n’êtes pas autorisé à terminer cette fonction." };
  const headersList = await headers();
  const ipAddress = clientIp(headersList);
  try {
    const result = await prisma.$transaction(async (tx) => {
      const updated = await tx.mandate.updateMany({ where: { id: data.mandateId, personId: data.personId, status: "ACTIVE" }, data: { status: "ENDED", endDate: now, updatedByAccountId: session.accountId } });
      if (updated.count !== 1) return false;
      await tx.auditLog.create({ data: { accountId: session.accountId, action: "END_MANDATE", entityType: "MANDATE", entityId: data.mandateId, after: { personId: data.personId, fonctionCode: mandate.fonction.code, status: "ENDED", endDate: now }, ipAddress } });
      return true;
    }, { isolationLevel: "Serializable" });
    if (!result) return { error: "La fonction vient d’être terminée ou modifiée. Actualisez la fiche." };
    revalidatePath(`/admin/personnes/${data.personId}`);
    return { ended: true };
  } catch {
    return { error: "La fin de la fonction n’a pas abouti. Actualisez la fiche puis réessayez." };
  }
}

export type GradeProposalState = { error?: string; submitted?: boolean; decided?: boolean };

const proposeGradeSchema = z.object({ personId: z.string().uuid(), gradeId: z.string().uuid(), scopeId: placeId() });

/** Le responsable recommande un grade pour un membre de sa section ; il ne modifie
 * jamais GradeHistory. Seul l'administrateur paroissial applique la décision. */
export async function proposePersonGrade(_previous: GradeProposalState, formData: FormData): Promise<GradeProposalState> {
  const session = await getSession();
  if (!session) return { error: "Votre session a expiré. Reconnectez-vous." };
  const parsed = proposeGradeSchema.safeParse(Object.fromEntries(["personId", "gradeId", "scopeId"].map((key) => [key, formData.get(key)])));
  if (!parsed.success) return { error: "Les informations de proposition sont invalides." };
  const { personId, gradeId, scopeId } = parsed.data;
  const context = await getAdminContext(session, "CHEF", scopeId);
  if (!context || context.assignment.scopeType !== "SECTION" || context.assignment.scopeId !== scopeId || !context.canReadPeople) return { error: "Seul le responsable de cette section peut proposer un grade." };
  const person = await getPersonRecord(context, personId);
  if (!person || person.status !== "ACTIVE") return { error: "La personne n’est pas active ou visible dans votre section." };
  const membership = await prisma.membership.findFirst({ where: { personId, isActive: true, endDate: null, sectionId: scopeId }, select: { id: true } });
  if (!membership) return { error: "Vous ne pouvez proposer un grade que pour un membre actif de votre section." };
  const [grade, activeGrade, pending] = await Promise.all([
    prisma.grade.findFirst({ where: { id: gradeId, isActive: true }, select: { id: true, name: true, order: true } }),
    prisma.gradeHistory.findFirst({ where: { personId, endedAt: null }, select: { grade: { select: { order: true } } } }),
    prisma.gradeProposal.findFirst({ where: { personId, status: "PENDING" }, select: { id: true } }),
  ]);
  if (!grade) return { error: "Ce grade n’est plus proposé. Actualisez la fiche." };
  if (activeGrade && grade.order <= activeGrade.grade.order) return { error: "La proposition doit viser une étape supérieure au grade actuel." };
  if (pending) return { error: "Une proposition de grade est déjà en attente pour cette personne." };
  const requestHeaders = await headers();
  const ipAddress = clientIp(requestHeaders);
  try {
    await prisma.$transaction(async (tx) => {
      const proposal = await tx.gradeProposal.create({ data: { personId, gradeId, proposedByAccountId: session.accountId } });
      await tx.auditLog.create({ data: { accountId: session.accountId, action: "PROPOSE_MILITANT_GRADE", entityType: "GRADE_PROPOSAL", entityId: proposal.id, after: { personId, gradeId, gradeName: grade.name, sectionId: scopeId }, ipAddress } });
    }, { isolationLevel: "Serializable" });
    revalidatePath(`/admin/personnes/${personId}`);
    revalidatePath("/admin/propositions/grades");
    return { submitted: true };
  } catch {
    return { error: "La proposition n’a pas été enregistrée. Actualisez la fiche et réessayez." };
  }
}

const gradeProposalDecisionSchema = z.object({ proposalId: z.string().uuid(), parishId: placeId(), decision: z.enum(["APPROVE", "REJECT"]), note: z.string().trim().max(500).optional() });

export async function decideGradeProposal(_previous: GradeProposalState, formData: FormData): Promise<GradeProposalState> {
  const session = await getSession();
  if (!session) return { error: "Votre session a expiré. Reconnectez-vous." };
  const parsed = gradeProposalDecisionSchema.safeParse(Object.fromEntries(["proposalId", "parishId", "decision", "note"].map((key) => [key, formData.get(key)])));
  if (!parsed.success) return { error: "Les informations de décision sont invalides." };
  const data = parsed.data;
  const context = await getAdminContext(session, "ADMIN_PAROISSE", data.parishId);
  if (!context || context.assignment.scopeType !== "PAROISSE" || context.assignment.scopeId !== data.parishId || !context.canUpdateIdentity || !context.canReadPeople) return { error: "Seul l’administrateur autorisé de cette paroisse peut traiter la proposition." };
  const permission = await authorize({ resourceCode: "PERSONNE", actionCode: "UPDATE", targetScopeType: "PAROISSE", targetScopeId: data.parishId });
  if (!permission.allowed) return { error: "L’autorisation de validation du grade a été refusée." };
  const proposal = await prisma.gradeProposal.findUnique({
    where: { id: data.proposalId },
    include: {
      grade: true,
      person: { include: { memberships: {
        where: { isActive: true, endDate: null },
        include: { paroisse: { select: { id: true } } },
        take: 1,
      } } },
    },
  });
  const activeMembership = proposal?.person.memberships[0];
  if (!proposal || proposal.status !== "PENDING" || !activeMembership || activeMembership.paroisseId !== data.parishId || !proposal.grade.isActive) return { error: "Cette proposition n’est plus valide dans votre paroisse." };
  const requestHeaders = await headers();
  const ipAddress = clientIp(requestHeaders);
  try {
    const decided = await prisma.$transaction(async (tx) => {
      const changed = await tx.gradeProposal.updateMany({ where: { id: proposal.id, status: "PENDING" }, data: { status: data.decision === "APPROVE" ? "APPROVED" : "REJECTED", decisionNote: data.note || null, decidedByAccountId: session.accountId, decidedAt: new Date() } });
      if (changed.count !== 1) return false;
      if (data.decision === "APPROVE") {
        const current = await tx.gradeHistory.findFirst({ where: { personId: proposal.personId, endedAt: null }, include: { grade: { select: { id: true, order: true } } } });
        if (current && proposal.grade.order <= current.grade.order) throw new Error("GRADE_NO_LONGER_PROGRESSIVE");
        const now = new Date();
        if (current) await tx.gradeHistory.update({ where: { id: current.id }, data: { endedAt: now } });
        const history = await tx.gradeHistory.create({ data: { personId: proposal.personId, gradeId: proposal.gradeId, obtainedAt: now, awardedById: session.personId, justification: data.note || "Proposition du responsable validée par l’administrateur paroissial." } });
        await tx.auditLog.create({ data: { accountId: session.accountId, action: "APPROVE_MILITANT_GRADE_PROPOSAL", entityType: "GRADE_HISTORY", entityId: history.id, ...(current ? { before: { gradeId: current.grade.id } } : {}), after: { personId: proposal.personId, gradeId: proposal.gradeId, proposalId: proposal.id }, ipAddress } });
      } else {
        await tx.auditLog.create({ data: { accountId: session.accountId, action: "REJECT_MILITANT_GRADE_PROPOSAL", entityType: "GRADE_PROPOSAL", entityId: proposal.id, before: { status: "PENDING" }, after: { status: "REJECTED", note: data.note || null }, ipAddress } });
      }
      return true;
    }, { isolationLevel: "Serializable" });
    if (!decided) return { error: "La proposition vient d’être traitée. Actualisez la liste." };
    revalidatePath(`/admin/personnes/${proposal.personId}`);
    revalidatePath("/admin/propositions/grades");
    return { decided: true };
  } catch (error) {
    if (error instanceof Error && error.message === "GRADE_NO_LONGER_PROGRESSIVE") return { error: "Le grade actuel a changé depuis la proposition. Aucune attribution n’a été faite." };
    return { error: "La décision n’a pas été enregistrée. Actualisez la liste puis réessayez." };
  }
}

export type RegisterMemberState = {
  status: "idle" | "error" | "success";
  message?: string;
  fieldErrors?: Record<string, string>;
  created?: { personId: string; name: string; username: string; temporaryPassword: string; parishName: string };
  /** personId null : la fiche existe hors du périmètre de l'utilisateur. */
  duplicates?: { personId: string | null; name: string; place: string }[];
};

const registerMemberSchema = identitySchema.extend({
  role: z.enum(["SUPER_ADMIN", "ADMIN_DOYENNE", "ADMIN_PAROISSE"]),
  scopeId: placeId(),
  parishId: placeId("Choisissez une paroisse."),
  gradeId: optionalText(200),
  guardianFirstName: optionalText(80),
  guardianLastName: optionalText(80),
  guardianPhone: registrationPhone,
  guardianEmail: registrationEmail,
  guardianRelationship: optionalText(40),
}).superRefine((value, ctx) => {
  if (!isUnder18(value.birthDate)) return;
  const required = { guardianFirstName: "Indiquez le prénom du parent ou du tuteur.", guardianLastName: "Indiquez le nom du parent ou du tuteur.", guardianPhone: "Indiquez le téléphone du parent ou du tuteur.", guardianRelationship: "Choisissez le lien avec le jeune." } as const;
  for (const [field, message] of Object.entries(required)) if (!value[field as keyof typeof required]) ctx.addIssue({ code: "custom", path: [field], message });
});

/** Inscrit un membre : fiche, compte militant, appartenance, branche et tuteur, ou rien du tout. */
export async function registerMemberAction(_previous: RegisterMemberState, formData: FormData): Promise<RegisterMemberState> {
  const session = await getSession();
  if (!session) return { status: "error", message: "Votre session a expiré. Reconnectez-vous." };
  const parsed = registerMemberSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { status: "error", message: "Vérifiez les champs signalés.", fieldErrors: fieldErrorsOf(parsed.error) };
  const data = parsed.data;
  const context = await getAdminContext(session, data.role, data.scopeId);
  if (!context?.canRegisterMember) return { status: "error", message: "Votre rôle ne permet pas d’inscrire un membre ici." };
  if (!context.parishIds.includes(data.parishId)) return { status: "error", message: "Vérifiez les champs signalés.", fieldErrors: { parishId: "Choisissez une paroisse que vous gérez." } };
  const [parish, grade] = await Promise.all([
    // La plus ancienne section active est celle de la paroisse : elles sont créées ensemble.
    prisma.paroisse.findUniqueOrThrow({ where: { id: data.parishId }, select: { name: true, sections: { where: { isActive: true }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], take: 1, select: { id: true } } } }),
    data.gradeId ? prisma.grade.findFirst({ where: { id: data.gradeId, isActive: true }, select: { id: true } }) : null,
  ]);
  const section = parish.sections[0];
  if (!section) return { status: "error", message: "Cette paroisse n’a pas de section active. Prévenez l’administrateur diocésain." };
  if (data.gradeId && !grade) return { status: "error", message: "Vérifiez les champs signalés.", fieldErrors: { gradeId: "Choisissez une branche de la liste." } };

  const { firstName, lastName, birthDate, sex } = data;
  const guardian = isUnder18(birthDate)
    ? { firstName: data.guardianFirstName ?? null, lastName: data.guardianLastName ?? null, phone: data.guardianPhone ?? null, email: data.guardianEmail ?? null, relationship: data.guardianRelationship ?? null }
    : { firstName: null, lastName: null, phone: null, email: null, relationship: null };
  // Montré une seule fois à l'écran, jamais écrit en base ni dans les journaux.
  const temporaryPassword = randomBytes(18).toString("base64url");
  const passwordHash = await hashPassword(temporaryPassword);
  const ipAddress = clientIp(await headers());
  try {
    // Sérialisable : deux inscriptions simultanées de la même personne ne passent pas toutes les deux.
    const result = await withSerializationRetry(() => prisma.$transaction(async (tx) => {
      const same = await findSamePeople(tx, data);
      if (same.length) return { same };
      const person = await tx.person.create({ data: { firstName, lastName, birthDate, sex, phone: data.phone ?? null, email: data.email ?? null }, select: { id: true } });
      const account = await enrollMember(tx, { personId: person.id, account: null, passwordHash, parishId: data.parishId, sectionId: section.id, teamId: null, guardian });
      if (grade) await tx.gradeHistory.create({ data: { personId: person.id, gradeId: grade.id, obtainedAt: new Date(), awardedById: session.personId, justification: "Branche indiquée à l’inscription." } });
      await tx.auditLog.create({ data: { accountId: session.accountId, action: "REGISTER_MEMBER", entityType: "PERSON", entityId: person.id, after: { username: account.username, parishId: data.parishId, sectionId: section.id, gradeId: grade?.id ?? null, guardian: Boolean(guardian.firstName) }, ipAddress } });
      return { personId: person.id, username: account.username };
    }, { isolationLevel: "Serializable" }));
    if ("same" in result) {
      const duplicates = await Promise.all(result.same!.map(async (person) => await getPersonRecord(context, person.id)
        ? { personId: person.id, name: `${person.firstName} ${person.lastName}`, place: person.memberships[0]?.paroisse.name ?? "Sans paroisse" }
        // Hors périmètre : on signale, sans dire où.
        : { personId: null, name: `${firstName} ${lastName}`, place: "Ailleurs dans le diocèse" }));
      return { status: "error", message: "Cette personne est déjà enregistrée. Rien n’a été créé.", duplicates };
    }
    revalidatePath("/admin/personnes");
    return { status: "success", created: { personId: result.personId, name: `${firstName} ${lastName}`, username: result.username, temporaryPassword, parishName: parish.name } };
  } catch (error) {
    logger.error("member_registration_failed", { code: errorCode(error) });
    return { status: "error", message: "L’inscription n’a pas abouti. Réessayez." };
  }
}
