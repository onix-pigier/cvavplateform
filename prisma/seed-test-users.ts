import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client";

const databaseUrl = process.env.DATABASE_URL;
if (process.env.NODE_ENV === "production" || process.env.ALLOW_TEST_USERS !== "YES" || !databaseUrl) {
  throw new Error("Refusé : définissez ALLOW_TEST_USERS=YES et utilisez une base locale hors production.");
}
const database = new URL(databaseUrl);
if (!(["localhost", "127.0.0.1", "::1"].includes(database.hostname))) {
  throw new Error("Refusé : le seed de comptes de test est limité à une base sur localhost.");
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
const roleCodes = ["SUPER_ADMIN", "ADMIN_DOYENNE", "ADMIN_PAROISSE", "CHEF", "MILITANT", "AUMONIER_DIOCESE", "AUMONIER_DOYENNE", "AUMONIER_PAROISSE", "PARRAIN_MARRAINE"] as const;
const usernameEnv: Record<(typeof roleCodes)[number], string> = {
  SUPER_ADMIN: "CVAV_TEST_USER_SUPER_ADMIN", ADMIN_DOYENNE: "CVAV_TEST_USER_ADMIN_DOYENNE", ADMIN_PAROISSE: "CVAV_TEST_USER_ADMIN_PAROISSE",
  CHEF: "CVAV_TEST_USER_CHEF", MILITANT: "CVAV_TEST_USER_MILITANT", AUMONIER_DIOCESE: "CVAV_TEST_USER_AUMONIER_DIOCESE",
  AUMONIER_DOYENNE: "CVAV_TEST_USER_AUMONIER_DOYENNE", AUMONIER_PAROISSE: "CVAV_TEST_USER_AUMONIER_PAROISSE", PARRAIN_MARRAINE: "CVAV_TEST_USER_PARRAIN_MARRAINE",
};
const labels: Record<(typeof roleCodes)[number], string> = {
  SUPER_ADMIN: "Administrateur diocésain", ADMIN_DOYENNE: "Administrateur doyenné", ADMIN_PAROISSE: "Administrateur paroisse",
  CHEF: "Chef", MILITANT: "Militant", AUMONIER_DIOCESE: "Aumônier diocésain", AUMONIER_DOYENNE: "Aumônier doyenné",
  AUMONIER_PAROISSE: "Aumônier paroisse", PARRAIN_MARRAINE: "Parrain marraine",
};

async function main() {
  const password = process.env.CVAV_TEST_PASSWORD ?? "";
  const usernames = Object.fromEntries(roleCodes.map((code) => [code, process.env[usernameEnv[code]]?.trim() ?? ""])) as Record<(typeof roleCodes)[number], string>;
  if (password.length < 12 || roleCodes.some((code) => !/^[A-Za-z0-9][A-Za-z0-9_-]{3,39}$/.test(usernames[code])) || new Set(Object.values(usernames)).size !== roleCodes.length) {
    throw new Error("Configurez CVAV_TEST_PASSWORD (12 caractères minimum) et un identifiant valide pour chacun des neuf rôles dans .env.");
  }
  const passwordHash = await bcrypt.hash(password, 12);
  const diocese = await prisma.diocese.findFirstOrThrow({ select: { id: true } });
  const paroisse = await prisma.paroisse.findFirstOrThrow({ where: { doyenne: { dioceseId: diocese.id } }, orderBy: { name: "asc" }, select: { id: true, doyenneId: true } });
  const doyenne = { id: paroisse.doyenneId };
  const section = await prisma.section.upsert({ where: { id: "test-only-section-cvav" }, update: { isActive: true }, create: { id: "test-only-section-cvav", name: " comptes de démonstration", paroisseId: paroisse.id } });
  const team = await prisma.team.upsert({ where: { id: "test-only-team-cvav" }, update: { isActive: true }, create: { id: "test-only-team-cvav", name: " — équipe de démonstration", sectionId: section.id } });
  const scopeFor = (code: (typeof roleCodes)[number]) => {
    if (code === "SUPER_ADMIN" || code === "AUMONIER_DIOCESE") return { scopeType: "DIOCESE" as const, scopeId: diocese.id };
    if (code === "ADMIN_DOYENNE" || code === "AUMONIER_DOYENNE") return { scopeType: "DOYENNE" as const, scopeId: doyenne.id };
    if (code === "ADMIN_PAROISSE" || code === "AUMONIER_PAROISSE") return { scopeType: "PAROISSE" as const, scopeId: paroisse.id };
    if (code === "CHEF") return { scopeType: "EQUIPE" as const, scopeId: team.id };
    if (code === "PARRAIN_MARRAINE") return { scopeType: "SECTION" as const, scopeId: section.id };
    return { scopeType: "SELF" as const, scopeId: null };
  };

  for (const code of roleCodes) {
    const username = usernames[code];
    const existing = await prisma.account.findUnique({ where: { username }, select: { id: true } });
    const account = existing
      ? await prisma.account.update({ where: { id: existing.id }, data: { passwordHash, status: "ACTIVE" } })
      : await prisma.account.create({ data: {
        username, passwordHash,
        person: { create: { firstName: "Compte test", lastName: labels[code], birthDate: new Date("2000-01-01T00:00:00.000Z"), sex: "M" } },
      } });
    const role = await prisma.role.findUniqueOrThrow({ where: { code } });
    const scope = scopeFor(code);
    const assignment = await prisma.userRole.findFirst({ where: { accountId: account.id, roleId: role.id, endDate: null, scopeType: scope.scopeType, scopeId: scope.scopeId } });
    if (!assignment) await prisma.userRole.create({ data: { accountId: account.id, roleId: role.id, ...scope } });
  }

  console.log("Comptes locaux de test créés/mis à jour (ne pas utiliser en production) :");
  for (const code of roleCodes) console.log(`${code}\t${usernames[code]}`);
  console.log("Mot de passe défini dans CVAV_TEST_PASSWORD (non affiché).");
}

main().catch((error) => { console.error("Échec du seed de comptes de test.", error); process.exitCode = 1; }).finally(async () => { await prisma.$disconnect(); });
