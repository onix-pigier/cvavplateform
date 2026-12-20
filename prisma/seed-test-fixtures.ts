import { config } from "dotenv";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client";
import { assertTestDatabaseUrl } from "../scripts/test-db-guard";

config({ path: ".env.test", override: true });
const databaseUrl = process.env.DATABASE_URL;
assertTestDatabaseUrl(databaseUrl);

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
const pastoralYear = "2026-2027";
const parishId = "paroisse-doyenne-mgr-alphonse-kirmann-cathedrale-christ-roi";
const sectionId = "3b2ecf6d-4928-4c38-b687-0a164ee8b02c";
const teamId = "316404bc-87b0-42db-b64d-7fe4e4e9c5f4";

const people = [
  { key: "superAdmin", id: "b75f2c1d-6bb9-493b-8952-0216d270bf44", username: "test-super-admin", role: "SUPER_ADMIN", firstName: "Admin", lastName: "Diocèse", scopeType: "DIOCESE" as const, scopeId: null },
  { key: "adminDeanery", id: "0e4de355-6053-4760-ad41-fad0bd19b937", username: "test-admin-doyenne", role: "ADMIN_DOYENNE", firstName: "Admin", lastName: "Doyenné", scopeType: "DOYENNE" as const, scopeId: null },
  { key: "adminOtherParish", id: "10df92e7-99f7-457f-834a-59f971e05cbd", username: "test-admin-autre-paroisse", role: "ADMIN_PAROISSE", firstName: "Admin", lastName: "Autre paroisse", scopeType: "PAROISSE" as const, scopeId: null },
  { key: "adminOtherDeanery", id: "7e62c266-1d03-4e95-8bac-d80e30b49903", username: "test-admin-autre-doyenne", role: "ADMIN_DOYENNE", firstName: "Admin", lastName: "Autre doyenné", scopeType: "DOYENNE" as const, scopeId: null },
  { key: "admin", id: "ae68f4dd-379e-4fc0-9433-dcc318a8bce9", username: "test-admin-paroisse", role: "ADMIN_PAROISSE", firstName: "Admin", lastName: "Paroisse", scopeType: "PAROISSE" as const, scopeId: parishId },
  { key: "chef", id: "8eb4c133-901d-49ce-8e43-7bde202baabf", username: "test-chef-equipe", role: "CHEF", firstName: "Chef", lastName: "Équipe", scopeType: "SECTION" as const, scopeId: sectionId },
  { key: "militant", id: "5ddc0227-d633-45a4-9bc4-75a5b8a8ab5a", username: "test-militant", role: "MILITANT", firstName: "Militant", lastName: "Test", scopeType: "SELF" as const, scopeId: "5ddc0227-d633-45a4-9bc4-75a5b8a8ab5a" },
  { key: "accessTarget", id: "78504455-39c7-4eb7-b2ea-1eaded3cc065", username: "test-target-militant", role: "MILITANT", firstName: "Cible", lastName: "Contrôle accès", scopeType: "SELF" as const, scopeId: "78504455-39c7-4eb7-b2ea-1eaded3cc065" },
];

async function upsertTestAccount(personData: (typeof people)[number], passwordHash: string, scopeId: string | null) {
  const role = await prisma.role.findUniqueOrThrow({ where: { code: personData.role } });
  const person = await prisma.person.upsert({
    where: { id: personData.id },
    update: { firstName: personData.firstName, lastName: personData.lastName, birthDate: new Date("2000-01-01T00:00:00.000Z"), sex: "M", status: "ACTIVE" },
    create: { id: personData.id, firstName: personData.firstName, lastName: personData.lastName, birthDate: new Date("2000-01-01T00:00:00.000Z"), sex: "M" },
  });
  const account = await prisma.account.upsert({
    where: { username: personData.username },
    update: { personId: person.id, passwordHash, status: "ACTIVE", passwordChangeRequired: false },
    create: { personId: person.id, username: personData.username, passwordHash, passwordChangeRequired: false },
  });
  await prisma.userRole.upsert({
    where: { id: `test-role-${personData.key}` },
    update: { accountId: account.id, roleId: role.id, scopeType: personData.scopeType, scopeId, endDate: null },
    create: { id: `test-role-${personData.key}`, accountId: account.id, roleId: role.id, scopeType: personData.scopeType, scopeId },
  });
  return { person, account };
}

async function main() {
  const password = process.env.CVAV_TEST_PASSWORD;
  if (!password || password.length < 12) throw new Error("CVAV_TEST_PASSWORD doit faire au moins 12 caractères.");
  const passwordHash = await bcrypt.hash(password, 10);
  const parish = await prisma.paroisse.findUniqueOrThrow({ where: { id: parishId }, select: { id: true, doyenneId: true, doyenne: { select: { dioceseId: true } } } });
  const otherParishSameDeanery = await prisma.paroisse.findFirstOrThrow({ where: { isActive: true, doyenneId: parish.doyenneId, id: { not: parish.id } }, select: { id: true } });
  const foreignParish = await prisma.paroisse.findFirstOrThrow({
    where: { isActive: true, doyenneId: { not: parish.doyenneId } },
    select: { id: true, doyenneId: true },
  });
  // Les tests travaillent sur leurs propres sections : celles du seed ne doivent pas s'y ajouter.
  await prisma.section.updateMany({ where: { id: { in: [`section-${parish.id}`, `section-${foreignParish.id}`] } }, data: { isActive: false } });
  const section = await prisma.section.upsert({
    where: { id: sectionId },
    update: { name: "Section de test", paroisseId: parish.id, isActive: true },
    create: { id: sectionId, name: "Section de test", paroisseId: parish.id },
  });
  const team = await prisma.team.upsert({
    where: { id: teamId },
    update: { name: "Équipe de test", sectionId: section.id, isActive: true },
    create: { id: teamId, name: "Équipe de test", sectionId: section.id },
  });

  const fixtureAccounts = new Map<string, { personId: string; accountId: string }>();
  for (const personData of people) {
    const scopeId = personData.key === "superAdmin" ? parish.doyenne.dioceseId
      : personData.key === "adminDeanery" ? parish.doyenneId
      : personData.key === "adminOtherParish" ? otherParishSameDeanery.id
      : personData.key === "adminOtherDeanery" ? foreignParish.doyenneId
      : personData.scopeId;
    const result = await upsertTestAccount(personData, passwordHash, scopeId);
    fixtureAccounts.set(personData.key, { personId: result.person.id, accountId: result.account.id });
  }

  const foreignSection = await prisma.section.upsert({
    where: { id: "test-foreign-section-cvav" },
    update: { name: "Section hors périmètre", paroisseId: foreignParish.id, isActive: true },
    create: { id: "test-foreign-section-cvav", name: "Section hors périmètre", paroisseId: foreignParish.id },
  });
  await prisma.team.upsert({
    where: { id: "test-foreign-team-cvav" },
    update: { name: "Équipe hors périmètre", sectionId: foreignSection.id, isActive: true },
    create: { id: "test-foreign-team-cvav", name: "Équipe hors périmètre", sectionId: foreignSection.id },
  });

  // Date d'adhésion fixe et ancienne : sans elle, une base vierge daterait les
  // adhésions du jour du seed et les activités de test passées n'auraient
  // aucun participant éligible.
  const FIXTURE_MEMBERSHIP_START = new Date("2025-09-01T00:00:00.000Z");
  const militant = fixtureAccounts.get("militant")!;
  const chef = fixtureAccounts.get("chef")!;
  await prisma.membership.upsert({
    where: { id: "chef-test-membership-cvav" },
    update: { personId: chef.personId, paroisseId: parish.id, sectionId: section.id, teamId: team.id, pastoralYear, isActive: true, endDate: null, startDate: FIXTURE_MEMBERSHIP_START },
    create: { id: "chef-test-membership-cvav", personId: chef.personId, paroisseId: parish.id, sectionId: section.id, teamId: team.id, pastoralYear, isActive: true, startDate: FIXTURE_MEMBERSHIP_START },
  });
  await prisma.membership.upsert({
    where: { id: "b5a47492-9919-4505-a145-8c179760b2c7" },
    update: { personId: militant.personId, paroisseId: parish.id, sectionId: section.id, teamId: team.id, pastoralYear, isActive: true, endDate: null, startDate: FIXTURE_MEMBERSHIP_START },
    create: { id: "b5a47492-9919-4505-a145-8c179760b2c7", personId: militant.personId, paroisseId: parish.id, sectionId: section.id, teamId: team.id, pastoralYear, isActive: true, startDate: FIXTURE_MEMBERSHIP_START },
  });
  const accessTarget = fixtureAccounts.get("accessTarget")!;
  await prisma.membership.upsert({
    where: { id: "390b5813-5eae-4f55-8994-82dd2a3d0615" },
    update: { personId: accessTarget.personId, paroisseId: parish.id, sectionId: section.id, teamId: team.id, pastoralYear, isActive: true, endDate: null, startDate: FIXTURE_MEMBERSHIP_START },
    create: { id: "390b5813-5eae-4f55-8994-82dd2a3d0615", personId: accessTarget.personId, paroisseId: parish.id, sectionId: section.id, teamId: team.id, pastoralYear, isActive: true, startDate: FIXTURE_MEMBERSHIP_START },
  });

  console.log("Fixtures déterministes app_test prêtes : paroisse, section, équipe et comptes de test.");
}

main()
  .catch((error) => { console.error("Échec du seed de test.", error); process.exitCode = 1; })
  .finally(async () => { await prisma.$disconnect(); });
