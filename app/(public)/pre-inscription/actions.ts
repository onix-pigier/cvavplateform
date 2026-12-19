"use server";

import { randomBytes, randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { consumeRateLimit } from "@/lib/rate-limit";
import { errorCode, logger } from "@/lib/logger";
import { normalizePhoneDigits } from "@/lib/members/pre-registration-matching";
import { preRegistrationRecipients } from "@/lib/members/pre-registration-review";
import { clientIp } from "@/lib/client-ip";

/** Saisies renvoyées après un refus, pour que le formulaire les réaffiche. Ni date de naissance, ni champ piège. */
const echoedFields = [
  "firstName", "lastName", "sex", "phone", "email", "requestedParishId", "originParishId", "originMemberNumber",
  "guardianFirstName", "guardianLastName", "guardianPhone", "guardianEmail", "guardianRelationship",
] as const;
export type PreRegistrationValues = Partial<Record<(typeof echoedFields)[number], string>> & { consent?: boolean };
export type PreRegistrationState = { reference?: string; errors?: Record<string, string>; error?: string; values?: PreRegistrationValues };

const blankToUndefined = (value: unknown) => value == null || (typeof value === "string" && value.trim() === "") ? undefined : value;
/** Un seul message français par champ, quelle que soit la règle non respectée. */
const message = (text: string) => ({ errorMap: () => ({ message: text }) });
const phoneMessage = "Saisissez un numéro de téléphone valide, 8 chiffres au moins.";
const emailMessage = "Saisissez une adresse e-mail valide, ou laissez le champ vide.";
// The parish directory uses stable historical slugs; accept those and UUIDs,
// but reject arbitrary strings before looking them up in the active directory.
const parishIdSchema = (text: string) => z.string(message(text)).trim().refine(
  (id) => z.string().uuid().safeParse(id).success || /^paroisse-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id),
  text,
);
const schema = z.object({
  kind: z.enum(["NEW_MEMBER", "TRANSFER"], message("Choisissez le parcours : nouvelle adhésion ou mutation.")),
  firstName: z.string(message("Indiquez le prénom, en 2 caractères au moins.")).trim().min(2).max(80),
  lastName: z.string(message("Indiquez le nom, en 2 caractères au moins.")).trim().min(2).max(80),
  birthDate: z.string(message("Saisissez une date de naissance valide.")).regex(/^\d{4}-\d{2}-\d{2}$/),
  sex: z.enum(["M", "F"], message("Choisissez le sexe.")),
  phone: z.string(message(phoneMessage)).trim().min(8).max(24).regex(/^[+0-9 ()-]+$/),
  email: z.preprocess(blankToUndefined, z.string(message(emailMessage)).email().max(160).optional()),
  requestedParishId: parishIdSchema("Choisissez la paroisse souhaitée."),
  originParishId: z.preprocess(blankToUndefined, parishIdSchema("Choisissez la paroisse d’origine.").optional()),
  originMemberNumber: z.preprocess(blankToUndefined, z.string(message("Indiquez le matricule actuel, en 4 caractères au moins.")).trim().min(4).max(40).optional()),
  guardianFirstName: z.preprocess(blankToUndefined, z.string(message("Indiquez le prénom du parent ou du tuteur.")).trim().min(2).max(80).optional()),
  guardianLastName: z.preprocess(blankToUndefined, z.string(message("Indiquez le nom du parent ou du tuteur.")).trim().min(2).max(80).optional()),
  guardianPhone: z.preprocess(blankToUndefined, z.string(message(phoneMessage)).trim().min(8).max(24).regex(/^[+0-9 ()-]+$/).optional()),
  guardianEmail: z.preprocess(blankToUndefined, z.string(message(emailMessage)).email().max(160).optional()),
  guardianRelationship: z.preprocess(blankToUndefined, z.string(message("Choisissez le lien avec le jeune.")).trim().min(2).max(40).optional()),
  consent: z.literal(true, message("Cochez la case de confirmation pour envoyer la demande.")),
});

function echoValues(formData: FormData): PreRegistrationValues {
  const values: PreRegistrationValues = { consent: formData.get("consent") === "on" };
  for (const name of echoedFields) {
    const value = formData.get(name);
    if (typeof value === "string" && value) values[name] = value.slice(0, 160);
  }
  return values;
}

function isUnder18(birthDate: Date, now = new Date()) {
  let age = now.getFullYear() - birthDate.getFullYear();
  const month = now.getMonth() - birthDate.getMonth();
  if (month < 0 || (month === 0 && now.getDate() < birthDate.getDate())) age -= 1;
  return age < 18;
}

export async function submitPreRegistration(_previous: PreRegistrationState, formData: FormData): Promise<PreRegistrationState> {
  if (String(formData.get("website") ?? "")) return { reference: "" };
  const result = await processPreRegistration(formData);
  return result.reference === undefined ? { ...result, values: echoValues(formData) } : result;
}

async function processPreRegistration(formData: FormData): Promise<PreRegistrationState> {
  const candidate = {
    kind: formData.get("kind"), firstName: formData.get("firstName"), lastName: formData.get("lastName"),
    birthDate: formData.get("birthDate"), sex: formData.get("sex"), phone: formData.get("phone"), email: formData.get("email"),
    requestedParishId: formData.get("requestedParishId"), originParishId: formData.get("originParishId"),
    originMemberNumber: formData.get("originMemberNumber"), guardianFirstName: formData.get("guardianFirstName"),
    guardianLastName: formData.get("guardianLastName"), guardianPhone: formData.get("guardianPhone"),
    guardianEmail: formData.get("guardianEmail"), guardianRelationship: formData.get("guardianRelationship"),
    consent: formData.get("consent") === "on",
  };
  const parsed = schema.safeParse(candidate);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) errors[String(issue.path[0] ?? "form")] = issue.message;
    return { errors };
  }
  const data = parsed.data;
  const birthDate = new Date(`${data.birthDate}T00:00:00.000Z`);
  if (Number.isNaN(birthDate.getTime()) || birthDate > new Date()) return { errors: { birthDate: "Saisissez une date de naissance valide." } };
  if (data.kind === "TRANSFER" && (!data.originParishId || !data.originMemberNumber)) {
    return { errors: { originParishId: "Pour une mutation, indiquez la paroisse d’origine et le matricule actuel." } };
  }
  if (data.kind === "TRANSFER" && data.originParishId === data.requestedParishId) {
    return { errors: { originParishId: "La paroisse d’origine et la paroisse demandée doivent être différentes." } };
  }
  if (data.kind === "NEW_MEMBER" && (data.originParishId || data.originMemberNumber)) {
    return { errors: { kind: "Choisissez le parcours mutation si le demandeur est déjà membre." } };
  }
  if (isUnder18(birthDate) && !(data.guardianFirstName && data.guardianLastName && data.guardianPhone && data.guardianRelationship)) {
    return { errors: { guardianFirstName: "Pour un mineur, les coordonnées du parent ou tuteur sont obligatoires." } };
  }

  const requestHeaders = await headers();
  const ip = clientIp(requestHeaders) ?? "unknown";
  if (!consumeRateLimit(`pre-registration:${ip}`, 4, 60 * 60 * 1000).allowed) {
    return { error: "Trop de demandes depuis cet appareil. Réessayez plus tard ou contactez la paroisse." };
  }

  try {
    const [destination, origin] = await Promise.all([
      prisma.paroisse.findFirst({ where: { id: data.requestedParishId, isActive: true }, select: { id: true, name: true, doyenneId: true } }),
      data.originParishId ? prisma.paroisse.findFirst({ where: { id: data.originParishId, isActive: true }, select: { id: true } }) : Promise.resolve(null),
    ]);
    if (!destination || (data.originParishId && !origin)) return { error: "La paroisse choisie n’est plus disponible. Actualisez la page et réessayez." };

    let possibleDuplicate = false;
    let matchedPersonId: string | null = null;
    if (data.kind === "TRANSFER") {
      const originMemberNumber = data.originMemberNumber;
      if (!originMemberNumber) return { errors: { originMemberNumber: "Indiquez le matricule actuel pour vérifier la mutation." } };
      const normalizedMemberNumber = originMemberNumber.toLocaleUpperCase("fr-FR");
      const account = await prisma.account.findUnique({ where: { username: normalizedMemberNumber }, include: { person: { include: { memberships: { where: { isActive: true } } } } } });
      const activeMembership = account?.person.memberships[0];
      possibleDuplicate = !account || account.person.memberships.length !== 1 || activeMembership?.paroisseId !== origin?.id;
      matchedPersonId = account?.personId ?? null;
    } else {
      const exactPeople = await prisma.person.findMany({
        where: { status: "ACTIVE", firstName: { equals: data.firstName, mode: "insensitive" }, lastName: { equals: data.lastName, mode: "insensitive" }, birthDate },
        select: { id: true },
        take: 2,
      });
      const phoneDigits = normalizePhoneDigits(data.phone);
      const phonePeople = phoneDigits.length >= 8 ? await prisma.$queryRaw<{ id: string }[]>`
        SELECT p.id
        FROM persons p
        WHERE p.status = 'ACTIVE'
          AND CASE WHEN regexp_replace(COALESCE(p.phone, ''), '[^0-9]', '', 'g') LIKE '00%'
            THEN substring(regexp_replace(COALESCE(p.phone, ''), '[^0-9]', '', 'g') FROM 3)
            ELSE regexp_replace(COALESCE(p.phone, ''), '[^0-9]', '', 'g') END = ${phoneDigits}
        LIMIT 2
      ` : [];
      const emailPeople = data.email ? await prisma.person.findMany({ where: { email: { equals: data.email, mode: "insensitive" }, status: "ACTIVE" }, select: { id: true }, take: 2 }) : [];
      const candidateIds = [...new Set([...exactPeople.map((person) => person.id), ...phonePeople.map((person) => person.id), ...emailPeople.map((person) => person.id)])];
      possibleDuplicate = candidateIds.length > 0;
      matchedPersonId = candidateIds.length === 1 ? candidateIds[0]! : null;
    }

    const id = randomUUID();
    const referenceCode = `PR-${new Date().getFullYear()}-${randomBytes(4).toString("hex").toUpperCase()}`;
    const status = possibleDuplicate ? "ARBITRATION" as const : "PENDING" as const;
    await prisma.$transaction(async (tx) => {
      await tx.preRegistration.create({
        data: {
          id, referenceCode, kind: data.kind, status, possibleDuplicate, matchedPersonId,
          firstName: data.firstName, lastName: data.lastName, birthDate, sex: data.sex,
          phone: data.phone, email: data.email ?? null,
          guardianFirstName: data.guardianFirstName ?? null, guardianLastName: data.guardianLastName ?? null,
          guardianPhone: data.guardianPhone ?? null, guardianEmail: data.guardianEmail ?? null,
          guardianRelationship: data.guardianRelationship ?? null,
          originParishId: origin?.id ?? null, originMemberNumber: data.originMemberNumber?.toLocaleUpperCase("fr-FR") ?? null,
          requestedParishId: destination.id, consentedAt: new Date(),
        },
      });
      const approvers = await tx.userRole.findMany({
        where: { endDate: null, role: { code: { in: ["ADMIN_PAROISSE", "CHEF", "ADMIN_DOYENNE", "SUPER_ADMIN"] } }, account: { status: "ACTIVE", person: { status: "ACTIVE" } } },
        select: { accountId: true, role: { select: { code: true } }, scopeType: true, scopeId: true },
      });
      const teamIds = approvers.filter((role) => role.role.code === "CHEF" && role.scopeType === "EQUIPE" && role.scopeId).map((role) => role.scopeId as string);
      const matchingTeams = teamIds.length ? await tx.team.findMany({ where: { id: { in: teamIds }, section: { paroisseId: destination.id } }, select: { id: true } }) : [];
      const recipients = preRegistrationRecipients(
        approvers.map((role) => ({ accountId: role.accountId, roleCode: role.role.code, scopeType: role.scopeType, scopeId: role.scopeId })),
        destination, new Set(matchingTeams.map((team) => team.id)), status === "ARBITRATION",
      );
      if (recipients.size) await tx.notification.createMany({ data: [...recipients].map((accountId) => ({
        accountId, type: status === "ARBITRATION" ? "PRE_REGISTRATION_ARBITRATION" : "PRE_REGISTRATION_PENDING",
        message: status === "ARBITRATION" ? `Une pré-inscription nécessite un contrôle de doublon (${referenceCode}).` : `Une pré-inscription attend une vérification paroissiale (${referenceCode}).`,
        targetLink: "/admin/pre-inscriptions",
      })) });
      await tx.auditLog.create({ data: { action: "SUBMIT", entityType: "PRE_REGISTRATION", entityId: id, after: { kind: data.kind, status, requestedParishId: destination.id } } });
    });
    logger.info("pre_registration_received", { kind: data.kind, status });
    return { reference: referenceCode };
  } catch (error) {
    logger.error("pre_registration_submission_failed", { code: errorCode(error) });
    return { error: "La demande n’a pas pu être enregistrée. Réessayez ou contactez la paroisse choisie." };
  }
}
