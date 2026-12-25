"use server";

import { randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { getSession, hashPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { isPossibleDuplicateCandidate } from "@/lib/members/pre-registration-matching";
import { canDecideForParish, decisionErrorMessage, decisionSchema, isDiocesanArbiter, type RoleScope } from "@/lib/members/pre-registration-review";
import { decisionNoteError } from "@/lib/members/decision-note";
import { enrollMember } from "@/lib/members/enrollment";
import { holdsDutiesInParish, leaveParish, notifyParishLeft } from "@/lib/members/parish-change";
import { clientIp } from "@/lib/client-ip";

export type ReviewState = { error?: string; success?: { username: string; temporaryPassword?: string; reference: string; proposalSubmitted?: boolean; proposalRejected?: boolean; arbitrationResolution?: "LINK_EXISTING" | "FALSE_POSITIVE" | "REJECTED" } };

// Seuls l'admin de la paroisse quittée, de son doyenné ou le diocèse peuvent retirer ces fonctions : le message les nomme.
const dutiesMessage = (parish: string) => `Cette personne a encore des fonctions dans la paroisse ${parish || "de provenance"}. Demandez à son administrateur (ou au diocèse) de les retirer dans « Comptes et accès », puis validez le changement.`;

async function canReview(roles: RoleScope[], parish: { id: string; doyenneId: string }) {
  const arbitration = isDiocesanArbiter(roles);
  const isParishAdmin = canDecideForParish(roles, parish);
  if (arbitration || isParishAdmin) return { allowed: true, arbitration, isParishAdmin, isChef: false, chefSectionIds: [] as string[] };
  const sectionIds = roles.filter((role) => role.roleCode === "CHEF" && role.scopeType === "SECTION" && role.scopeId).map((role) => role.scopeId as string);
  if (sectionIds.length) {
    const sections = await prisma.section.findMany({ where: { id: { in: sectionIds }, isActive: true, paroisseId: parish.id }, select: { id: true } });
    if (sections.length) return { allowed: true, arbitration: false, isParishAdmin: false, isChef: true, chefSectionIds: sections.map((section) => section.id) };
  }
  return { allowed: false, arbitration: false, isParishAdmin: false, isChef: false, chefSectionIds: [] as string[] };
}

export async function reviewPreRegistration(_previous: ReviewState, formData: FormData): Promise<ReviewState> {
  const session = await getSession();
  if (!session) return { error: "Votre session a expiré. Reconnectez-vous." };
  const parsed = decisionSchema.safeParse({
    requestId: formData.get("requestId"), decision: formData.get("decision"),
    matchedPersonId: formData.get("matchedPersonId"),
    sectionId: formData.get("sectionId"), teamId: formData.get("teamId"), note: formData.get("note"),
  });
  if (!parsed.success) return { error: decisionErrorMessage(parsed.error) };

  const request = await prisma.preRegistration.findUnique({ where: { id: parsed.data.requestId }, include: { requestedParish: { select: { id: true, name: true, doyenneId: true } } } });
  if (!request) return { error: "Cette demande n’existe plus." };
  const permission = await canReview(session.roles, request.requestedParish);
  if (!permission.allowed || (request.status === "ARBITRATION" && !permission.arbitration)) {
    return { error: "Vous n’êtes pas autorisé à traiter cette demande ou son arbitrage." };
  }
  const noteError = decisionNoteError(parsed.data.note, parsed.data.decision, request.status === "ARBITRATION");
  if (noteError) return { error: noteError };
  const ip = clientIp(await headers());
  const guardian = { firstName: request.guardianFirstName, lastName: request.guardianLastName, phone: request.guardianPhone, email: request.guardianEmail, relationship: request.guardianRelationship };

  // A diocesan arbitration is an explicit human decision: either link the
  // existing identity, or record a false positive and create a new identity.
  if (request.status === "ARBITRATION" && request.kind === "NEW_MEMBER" && parsed.data.decision !== "REJECT") {
    if (!permission.arbitration) return { error: "Seul l’administrateur diocésain peut résoudre ce doublon." };
    if (!["LINK_EXISTING", "CREATE_NEW", "REJECT"].includes(parsed.data.decision)) {
      return { error: "Choisissez explicitement : rattacher à une personne existante, confirmer un faux positif ou rejeter le dossier." };
    }
    if (!parsed.data.sectionId) return { error: "Choisissez une section active de la paroisse avant de résoudre l’arbitrage." };
    const section = await prisma.section.findFirst({ where: { id: parsed.data.sectionId, paroisseId: request.requestedParishId, isActive: true }, select: { id: true } });
    if (!section) return { error: "La section choisie n’est pas active dans la paroisse demandée." };
    if (parsed.data.teamId) {
      const team = await prisma.team.findFirst({ where: { id: parsed.data.teamId, sectionId: section.id, isActive: true }, select: { id: true } });
      if (!team) return { error: "L’équipe choisie ne dépend pas de la section sélectionnée." };
    }

    const selectedPersonId = parsed.data.matchedPersonId ?? request.matchedPersonId;
    if (parsed.data.decision === "LINK_EXISTING" && !selectedPersonId) {
      return { error: "Sélectionnez la personne existante à rattacher." };
    }
    const generatedTemporaryPassword = randomBytes(18).toString("base64url");
    const generatedPasswordHash = await hashPassword(generatedTemporaryPassword);

    let originName = "";
    try {
      const result = await prisma.$transaction(async (tx) => {
        const claim = await tx.preRegistration.updateMany({
          where: { id: request.id, status: "ARBITRATION", createdAccountId: null },
          data: { status: "IN_REVIEW", reviewedById: session.accountId },
        });
        if (claim.count !== 1) throw new Error("REQUEST_ALREADY_CLAIMED");

        let personId: string;
        let existingAccount: { id: string; username: string } | null = null;
        let auditMatchId: string | null = selectedPersonId ?? null;

        if (parsed.data.decision === "LINK_EXISTING") {
          const person = await tx.person.findUnique({
            where: { id: selectedPersonId! },
            include: { memberships: { where: { isActive: true } }, account: true },
          });
          if (!person || person.status !== "ACTIVE") throw new Error("ARBITRATION_PERSON_UNAVAILABLE");
          if (!isPossibleDuplicateCandidate(person, request)) throw new Error("ARBITRATION_IDENTITY_MISMATCH");
          if (person.memberships.length > 1) throw new Error("MULTIPLE_ACTIVE_MEMBERSHIPS");
          if (person.memberships[0]?.paroisseId === request.requestedParishId) throw new Error("ALREADY_ACTIVE_IN_DESTINATION");
          if (person.account && person.account.status !== "ACTIVE") throw new Error("ARBITRATION_ACCOUNT_INACTIVE");

          const left = person.memberships[0];
          if (left) {
            const origin = await tx.paroisse.findUniqueOrThrow({ where: { id: left.paroisseId }, select: { id: true, doyenneId: true, name: true } });
            originName = origin.name;
            if (await holdsDutiesInParish(tx, person.id, origin, request.requestedParish)) throw new Error("PARISH_DUTIES_ACTIVE");
            await leaveParish(tx, person.id, left.id, origin, request.requestedParish);
            await notifyParishLeft(tx, origin, `${person.firstName} ${person.lastName} a rejoint la paroisse ${request.requestedParish.name} (dossier ${request.referenceCode}).`);
          }
          personId = person.id;
          auditMatchId = person.id;
          existingAccount = person.account;
        } else {
          if (selectedPersonId) {
            const reviewedCandidate = await tx.person.findUnique({ where: { id: selectedPersonId }, select: { firstName: true, lastName: true, birthDate: true, phone: true, email: true, status: true } });
            if (!reviewedCandidate || reviewedCandidate.status !== "ACTIVE") throw new Error("ARBITRATION_PERSON_UNAVAILABLE");
            if (!isPossibleDuplicateCandidate(reviewedCandidate, request)) throw new Error("ARBITRATION_IDENTITY_MISMATCH");
          }
          const person = await tx.person.create({ data: {
            firstName: request.firstName, lastName: request.lastName, birthDate: request.birthDate,
            sex: request.sex, phone: request.phone, email: request.email,
          } });
          personId = person.id;
        }

        const { accountId, username, createdNewAccount } = await enrollMember(tx, {
          personId, account: existingAccount, passwordHash: generatedPasswordHash,
          parishId: request.requestedParishId, sectionId: section.id, teamId: parsed.data.teamId ?? null, guardian,
        });

        const resolution = parsed.data.decision === "LINK_EXISTING" ? "LINK_EXISTING" as const : "FALSE_POSITIVE" as const;
        await tx.preRegistration.update({ where: { id: request.id }, data: {
          status: "ACCOUNT_CREATED", createdAccountId: accountId, matchedPersonId: auditMatchId,
          arbitrationResolution: resolution, arbitratedByAccountId: session.accountId, arbitratedAt: new Date(),
          reviewedById: session.accountId, reviewedAt: new Date(), decisionNote: parsed.data.note!,
        } });
        await tx.auditLog.create({ data: {
          accountId: session.accountId, action: resolution === "LINK_EXISTING" ? "PRE_REGISTRATION_ARBITRATION_LINK_EXISTING" : "PRE_REGISTRATION_ARBITRATION_FALSE_POSITIVE",
          entityType: "PRE_REGISTRATION", entityId: request.id,
          before: { status: "ARBITRATION", matchedPersonId: request.matchedPersonId },
          after: { status: "ACCOUNT_CREATED", resolution, matchedPersonId: auditMatchId, createdAccountId: accountId, note: parsed.data.note! }, ipAddress: ip,
        } });
        return { accountId, username, createdNewAccount, resolution };
      });

      revalidatePath("/admin/pre-inscriptions");
      return { success: {
        username: result.username,
        temporaryPassword: result.createdNewAccount ? generatedTemporaryPassword : undefined,
        reference: request.referenceCode,
        arbitrationResolution: result.resolution,
      } };
    } catch (error) {
      const code = error instanceof Error ? error.message : "UNKNOWN";
      const messages: Record<string, string> = {
        REQUEST_ALREADY_CLAIMED: "Le dossier vient d’être traité. Actualisez la liste.",
        ARBITRATION_PERSON_UNAVAILABLE: "La personne sélectionnée n’existe plus ou n’est pas active.",
        ARBITRATION_IDENTITY_MISMATCH: "La personne sélectionnée ne correspond pas à l’identité déclarée. Vérifiez votre choix.",
        MULTIPLE_ACTIVE_MEMBERSHIPS: "Cette personne possède plusieurs appartenances actives. Corrigez ce dossier avant de la changer de paroisse.",
        ALREADY_ACTIVE_IN_DESTINATION: "Cette personne possède déjà une appartenance active dans la paroisse demandée.",
        ARBITRATION_ACCOUNT_INACTIVE: "Le compte de cette personne n’est pas actif. L’arbitrage ne peut pas créer un second compte.",
        MEMBER_NUMBER_SEQUENCE_UNAVAILABLE: "La séquence des matricules est indisponible.",
        PARISH_DUTIES_ACTIVE: dutiesMessage(originName),
        MILITANT_ROLE_NOT_CONFIGURED: "Le rôle militant n’est pas configuré. Contactez l’administrateur diocésain.",
      };
      logger.error("pre_registration_arbitration_failed", { requestId: request.id, code });
      return { error: messages[code] ?? "La décision d’arbitrage n’a pas pu être enregistrée." };
    }
  }

  if (["LINK_EXISTING", "CREATE_NEW"].includes(parsed.data.decision)) return { error: "Cette décision est réservée aux dossiers de nouvelle adhésion en arbitrage diocésain." };
  if (parsed.data.decision === "PROPOSE") {
    if (!permission.isChef || request.status === "ARBITRATION" || !["PENDING", "IN_REVIEW"].includes(request.status)) return { error: "Seul le responsable d’une section de la paroisse peut proposer un rattachement, pour une demande en attente." };
    if (!parsed.data.sectionId) return { error: "Choisissez une section active de la paroisse pour soumettre la proposition." };
    const proposedSection = await prisma.section.findFirst({ where: { id: parsed.data.sectionId, paroisseId: request.requestedParishId, isActive: true }, select: { id: true } });
    if (!proposedSection) return { error: "La section proposée n’est pas active dans la paroisse demandée." };
    if (!permission.chefSectionIds.includes(proposedSection.id)) return { error: "Un responsable ne peut proposer un rattachement qu’à sa section." };
    if (parsed.data.teamId) {
      const proposedTeam = await prisma.team.findFirst({ where: { id: parsed.data.teamId, sectionId: proposedSection.id, isActive: true }, select: { id: true } });
      if (!proposedTeam) return { error: "L’équipe proposée ne dépend pas de la section sélectionnée." };
    }
    const proposed = await prisma.$transaction(async (tx) => {
      const changed = await tx.preRegistration.updateMany({ where: { id: request.id, status: request.status, createdAccountId: null }, data: {
        status: "PENDING_PROPOSAL", proposalSectionId: proposedSection.id, proposalTeamId: parsed.data.teamId ?? null,
        proposalById: session.accountId, proposalSubmittedAt: new Date(), proposalDecisionNote: parsed.data.note || null,
      } });
      if (changed.count !== 1) return false;
      await tx.auditLog.create({ data: { accountId: session.accountId, action: "PROPOSE_PRE_REGISTRATION_MEMBERSHIP", entityType: "PRE_REGISTRATION", entityId: request.id, before: { status: request.status }, after: { status: "PENDING_PROPOSAL", sectionId: proposedSection.id, teamId: parsed.data.teamId ?? null }, ipAddress: ip } });
      return true;
    });
    if (!proposed) return { error: "La demande vient d’être modifiée. Actualisez la liste." };
    revalidatePath("/admin/pre-inscriptions");
    return { success: { username: "", reference: request.referenceCode, proposalSubmitted: true } };
  }

  if (request.status === "PENDING_PROPOSAL") {
    if (!permission.isParishAdmin && !permission.arbitration) return { error: "Seul l’administrateur de la paroisse ou de son doyenné peut décider sur cette proposition." };
    if (parsed.data.decision === "REJECT") {
      const rejected = await prisma.$transaction(async (tx) => {
        const changed = await tx.preRegistration.updateMany({ where: { id: request.id, status: "PENDING_PROPOSAL", createdAccountId: null }, data: {
          status: "PENDING", proposalSectionId: null, proposalTeamId: null, proposalDecisionNote: parsed.data.note!,
          proposalReviewedById: session.accountId, proposalReviewedAt: new Date(),
        } });
        if (changed.count !== 1) return false;
        await tx.auditLog.create({ data: { accountId: session.accountId, action: "REJECT_PRE_REGISTRATION_MEMBERSHIP_PROPOSAL", entityType: "PRE_REGISTRATION", entityId: request.id, before: { status: "PENDING_PROPOSAL", sectionId: request.proposalSectionId, teamId: request.proposalTeamId }, after: { status: "PENDING", note: parsed.data.note! }, ipAddress: ip } });
        return true;
      });
      if (!rejected) return { error: "La proposition vient d’être décidée. Actualisez la liste." };
      revalidatePath("/admin/pre-inscriptions");
      return { success: { username: "", reference: request.referenceCode, proposalRejected: true } };
    }
  } else if (!["PENDING", "IN_REVIEW", "ARBITRATION"].includes(request.status)) return { error: "Cette demande a déjà été traitée." };

  if (permission.isChef) return { error: "Un responsable peut soumettre une proposition, mais la validation finale appartient à l’administrateur de la paroisse ou du doyenné." };
  if (request.status === "PENDING_PROPOSAL" && parsed.data.decision !== "APPROVE") return { error: "Décision de proposition invalide." };

  let originName = "";
  try {
    if (parsed.data.decision === "REJECT") {
      const updated = await prisma.$transaction(async (tx) => {
        const result = await tx.preRegistration.updateMany({
          where: { id: request.id, status: request.status, createdAccountId: null },
          data: {
            status: "REJECTED", decisionNote: parsed.data.note!, reviewedById: session.accountId, reviewedAt: new Date(),
            ...(request.status === "ARBITRATION" ? { arbitrationResolution: "REJECTED" as const, arbitratedByAccountId: session.accountId, arbitratedAt: new Date() } : {}),
          },
        });
        if (result.count === 1) await tx.auditLog.create({ data: { accountId: session.accountId, action: request.status === "ARBITRATION" ? "PRE_REGISTRATION_ARBITRATION_REJECT" : "REJECT", entityType: "PRE_REGISTRATION", entityId: request.id, before: { status: request.status }, after: { status: "REJECTED", arbitrationResolution: request.status === "ARBITRATION" ? "REJECTED" : null, note: parsed.data.note! }, ipAddress: ip } });
        return result;
      });
      if (updated.count !== 1) return { error: "La demande a été modifiée par un autre responsable. Actualisez la liste." };
      revalidatePath("/admin/pre-inscriptions");
      return { success: { username: "", reference: request.referenceCode, ...(request.status === "ARBITRATION" ? { arbitrationResolution: "REJECTED" as const } : {}) } };
    }

    const sectionId = request.status === "PENDING_PROPOSAL" ? request.proposalSectionId : parsed.data.sectionId;
    const teamId = request.status === "PENDING_PROPOSAL" ? request.proposalTeamId : parsed.data.teamId;
    if (!sectionId) return { error: "Choisissez une section active de la paroisse avant d’approuver." };
    const section = await prisma.section.findFirst({ where: { id: sectionId, paroisseId: request.requestedParishId, isActive: true }, select: { id: true } });
    if (!section) return { error: "La section choisie n’est pas active dans cette paroisse." };
    if (teamId) {
      const team = await prisma.team.findFirst({ where: { id: teamId, sectionId: section.id, isActive: true }, select: { id: true } });
      if (!team) return { error: "L’équipe choisie ne dépend pas de la section sélectionnée." };
    }

    // Le secret temporaire n'est jamais écrit en base ni dans les journaux.
    const temporaryPassword = randomBytes(18).toString("base64url");
    const passwordHash = await hashPassword(temporaryPassword);
    const outcome = await prisma.$transaction(async (tx) => {
      const claimed = await tx.preRegistration.updateMany({
        where: { id: request.id, status: request.status, createdAccountId: null },
        data: { status: "IN_REVIEW", reviewedById: session.accountId },
      });
      if (claimed.count !== 1) throw new Error("REQUEST_ALREADY_CLAIMED");

      let personId: string;
      let existingAccount: { id: string; username: string } | null;
      let closedMembershipId: string | null = null;

      if (request.kind === "TRANSFER") {
        const memberNumber = request.originMemberNumber?.toLocaleUpperCase("fr-FR");
        // Sans matricule, seul le diocèse peut retrouver la personne (arbitrage).
        if (!request.originParishId || (!memberNumber && !permission.arbitration)) throw new Error("TRANSFER_DATA_INCOMPLETE");
        const withMemberships = { person: { include: { memberships: { where: { isActive: true } } } } } as const;
        // En arbitrage, le diocèse désigne la fiche : jamais de recherche automatique par l'identité déclarée.
        if (request.status === "ARBITRATION" && !parsed.data.matchedPersonId) throw new Error("TRANSFER_PERSON_NOT_CHOSEN");
        const account = request.status === "ARBITRATION"
          ? await tx.account.findUnique({ where: { personId: parsed.data.matchedPersonId! }, include: withMemberships })
          : memberNumber ? await tx.account.findUnique({ where: { username: memberNumber }, include: withMemberships }) : null;
        if (!account || account.status !== "ACTIVE" || account.person.status !== "ACTIVE") throw new Error("TRANSFER_ACCOUNT_NOT_FOUND");
        if (account.person.firstName.trim().toLocaleLowerCase("fr-FR") !== request.firstName.trim().toLocaleLowerCase("fr-FR") || account.person.lastName.trim().toLocaleLowerCase("fr-FR") !== request.lastName.trim().toLocaleLowerCase("fr-FR") || account.person.birthDate.toISOString().slice(0, 10) !== request.birthDate.toISOString().slice(0, 10)) throw new Error("TRANSFER_IDENTITY_MISMATCH");
        const activeOriginMembership = account.person.memberships[0];
        if (account.person.memberships.length !== 1 || !activeOriginMembership || activeOriginMembership.paroisseId !== request.originParishId) throw new Error("TRANSFER_ORIGIN_MISMATCH");
        // Les coordonnées de la fiche ne changent pas : celles de la demande restent sur le dossier, à confirmer par la paroisse.
        const origin = await tx.paroisse.findUniqueOrThrow({ where: { id: request.originParishId }, select: { id: true, doyenneId: true, name: true } });
        originName = origin.name;
        if (await holdsDutiesInParish(tx, account.personId, origin, request.requestedParish)) throw new Error("PARISH_DUTIES_ACTIVE");
        await leaveParish(tx, account.personId, activeOriginMembership.id, origin, request.requestedParish);
        await notifyParishLeft(tx, origin, `${account.person.firstName} ${account.person.lastName} a rejoint la paroisse ${request.requestedParish.name} (dossier ${request.referenceCode}).`);
        closedMembershipId = activeOriginMembership.id;
        personId = account.personId;
        existingAccount = account;
      } else {
        const existingPeople = await tx.person.findMany({ where: { firstName: { equals: request.firstName, mode: "insensitive" }, lastName: { equals: request.lastName, mode: "insensitive" }, birthDate: request.birthDate }, include: { account: true, memberships: { where: { isActive: true } } }, take: 2 });
        if (existingPeople.length > 1 || existingPeople.some((person) => person.memberships.length)) throw new Error("POSSIBLE_DUPLICATE_NEEDS_MANUAL_REVIEW");
        existingAccount = existingPeople[0]?.account ?? null;
        if (existingPeople[0]?.account && (!permission.arbitration || existingPeople[0].account.status !== "ACTIVE")) throw new Error("POSSIBLE_DUPLICATE_NEEDS_MANUAL_REVIEW");
        const existingPerson = existingPeople[0];
        const person = existingPerson
          // Coordonnées existantes jamais écrasées : on complète seulement les champs vides.
          ? await tx.person.update({ where: { id: existingPerson.id }, data: { phone: existingPerson.phone || request.phone, email: existingPerson.email ?? request.email } })
          : await tx.person.create({ data: { firstName: request.firstName, lastName: request.lastName, birthDate: request.birthDate, sex: request.sex, phone: request.phone, email: request.email } });
        personId = person.id;
      }

      const { accountId, username, createdNewAccount } = await enrollMember(tx, {
        personId, account: existingAccount, passwordHash,
        parishId: request.requestedParishId, sectionId: section.id, teamId: teamId ?? null, guardian,
      });

      await tx.preRegistration.update({ where: { id: request.id }, data: { status: "ACCOUNT_CREATED", createdAccountId: accountId, reviewedById: session.accountId, reviewedAt: new Date(), decisionNote: parsed.data.note || null, ...(request.status === "PENDING_PROPOSAL" ? { proposalReviewedById: session.accountId, proposalReviewedAt: new Date() } : {}) } });
      await tx.auditLog.create({ data: { accountId: session.accountId, action: request.status === "PENDING_PROPOSAL" ? "APPROVE_PRE_REGISTRATION_MEMBERSHIP_PROPOSAL" : request.kind === "TRANSFER" ? "TRANSFER_APPROVE" : "APPROVE_AND_CREATE_ACCOUNT", entityType: "PRE_REGISTRATION", entityId: request.id, before: { status: request.status }, after: { status: "ACCOUNT_CREATED", createdAccountId: accountId, username, sectionId: section.id, teamId: teamId ?? null, ...(closedMembershipId ? { originParishId: request.originParishId, closedMembershipId } : {}) }, ipAddress: ip } });
      await tx.notification.createMany({ data: [{ accountId: session.accountId, type: "PRE_REGISTRATION_APPROVED", message: `La demande ${request.referenceCode} a été approuvée.`, targetLink: "/admin/pre-inscriptions" }] });
      return { accountId, username, createdNewAccount };
    });
    logger.info("pre_registration_approved", { requestId: request.id, accountId: outcome.accountId, kind: request.kind });
    revalidatePath("/admin/pre-inscriptions");
    return { success: { username: outcome.username, temporaryPassword: outcome.createdNewAccount ? temporaryPassword : undefined, reference: request.referenceCode } };
  } catch (error) {
    const code = error instanceof Error ? error.message : "UNKNOWN";
    logger.error("pre_registration_decision_failed", { requestId: request.id, code });
    const messages: Record<string, string> = {
      REQUEST_ALREADY_CLAIMED: "La demande vient d’être traitée par un autre responsable. Actualisez la liste.",
      TRANSFER_PERSON_NOT_CHOSEN: "Choisissez la fiche de la personne qui change de paroisse.",
      TRANSFER_DATA_INCOMPLETE: "Les informations du changement de paroisse sont incomplètes. Soumettez le dossier à l’arbitrage.",
      TRANSFER_ACCOUNT_NOT_FOUND: "Le matricule ne correspond à aucun compte actif. Vérifiez-le ou soumettez le dossier à l’arbitrage.",
      TRANSFER_IDENTITY_MISMATCH: "Le matricule et l’identité fournie ne correspondent pas. Aucun compte n’a été déplacé; un arbitrage est nécessaire.",
      TRANSFER_ORIGIN_MISMATCH: "Le compte n’a pas un rattachement actif unique dans la paroisse d’origine déclarée.",
      POSSIBLE_DUPLICATE_NEEDS_MANUAL_REVIEW: "Une personne ou un compte correspondant existe déjà. Aucun doublon n’a été créé; vérifiez le dossier manuellement.",
      MILITANT_ROLE_NOT_CONFIGURED: "Le rôle militant n’est pas configuré. Contactez l’administrateur diocésain.",
      PARISH_DUTIES_ACTIVE: dutiesMessage(originName),
    };
    return { error: messages[code] ?? "La décision n’a pas pu être enregistrée. Actualisez la page puis réessayez." };
  }
}
