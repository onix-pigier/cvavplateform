import type { Prisma } from "@/lib/generated/prisma/client";
import { isSamePersonName } from "@/lib/members/identity";

/** Personnes déjà enregistrées avec le même nom et la même date de naissance. */
export async function findSamePeople(tx: Prisma.TransactionClient, identity: { firstName: string; lastName: string; birthDate: Date }) {
  const people = await tx.person.findMany({
    where: { birthDate: identity.birthDate },
    select: { id: true, firstName: true, lastName: true, memberships: { where: { isActive: true }, take: 1, select: { paroisse: { select: { name: true } } } } },
  });
  return people.filter((person) => isSamePersonName(person, identity));
}

/** Compte au matricule suivant. Le mot de passe provisoire n'est connu que de l'appelant, jamais écrit. */
export async function createNumberedAccount(tx: Prisma.TransactionClient, personId: string, passwordHash: string) {
  const [sequenceRow] = await tx.$queryRaw<{ next: bigint }[]>`SELECT nextval('cvav_member_number_seq') AS next`;
  if (!sequenceRow) throw new Error("MEMBER_NUMBER_SEQUENCE_UNAVAILABLE");
  const username = `CVAV-${new Date().getFullYear()}-${String(sequenceRow.next).padStart(6, "0")}`;
  return tx.account.create({ data: { personId, username, passwordHash, status: "ACTIVE", passwordChangeRequired: true }, select: { id: true, username: true } });
}

export type Guardian = { firstName: string | null; lastName: string | null; phone: string | null; email: string | null; relationship: string | null };

/**
 * Fait d'une personne un membre : compte (créé s'il manque), rôle militant, appartenance et tuteur.
 * L'appelant a déjà contrôlé les droits, les doublons et l'ancienne appartenance.
 */
export async function enrollMember(tx: Prisma.TransactionClient, input: {
  personId: string;
  account: { id: string; username: string } | null;
  passwordHash: string;
  parishId: string;
  sectionId: string;
  teamId: string | null;
  guardian: Guardian;
}) {
  const { personId } = input;
  const account = input.account ?? await createNumberedAccount(tx, personId, input.passwordHash);
  const militantRole = await tx.role.findUnique({ where: { code: "MILITANT" }, select: { id: true } });
  if (!militantRole) throw new Error("MILITANT_ROLE_NOT_CONFIGURED");
  const hasMilitantRole = await tx.userRole.findFirst({ where: { accountId: account.id, roleId: militantRole.id, endDate: null } });
  if (!hasMilitantRole) await tx.userRole.create({ data: { accountId: account.id, roleId: militantRole.id, scopeType: "SELF", scopeId: personId } });

  const year = new Date().getFullYear();
  await tx.membership.create({ data: { personId, paroisseId: input.parishId, sectionId: input.sectionId, teamId: input.teamId, pastoralYear: `${year}-${year + 1}`, isActive: true } });

  const { firstName, lastName, phone, email, relationship } = input.guardian;
  if (firstName && lastName && phone && relationship) {
    const tutorData = { firstName, lastName, phone, email, relationship };
    const existingTutor = await tx.tutor.findFirst({ where: { minorPersonId: personId }, select: { id: true } });
    if (existingTutor) await tx.tutor.update({ where: { id: existingTutor.id }, data: tutorData });
    else await tx.tutor.create({ data: { minorPersonId: personId, ...tutorData } });
  }
  return { accountId: account.id, username: account.username, createdNewAccount: !input.account };
}
