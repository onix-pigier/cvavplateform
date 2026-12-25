/**
 * Crée un administrateur diocésain, premier compte d'une base neuve ou second de secours.
 * Aucun écran ne le permet : le compte d'un administrateur diocésain se crée ici, sur le serveur (docs/DEPLOIEMENT_SECURITE.md).
 *
 * npm run admin:creer -- --base cvav_pilote --prenom "…" --nom "…" --naissance AAAA-MM-JJ --sexe F
 */
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { parseArgs } from "node:util";
import bcrypt from "bcryptjs";
import { createNumberedAccount, findSamePeople } from "../lib/members/enrollment";
import { fieldErrorsOf, identitySchema } from "../lib/members/identity";
import { prisma } from "../lib/prisma";

class Refusal extends Error {}

async function main() {
  const text = { type: "string" } as const;
  const { values } = parseArgs({ options: { base: text, prenom: text, nom: text, naissance: text, sexe: text } });
  // La base est nommée à la main : un .env oublié ne crée pas un administrateur au mauvais endroit.
  const base = new URL(process.env.DATABASE_URL ?? "postgresql://localhost/").pathname.slice(1);
  if (!values.base || values.base !== base) throw new Refusal(`DATABASE_URL désigne la base « ${base || "aucune"} ». Confirmez-la avec --base ${base || "<nom>"}, ou corrigez DATABASE_URL.`);
  const identity = identitySchema.safeParse({ firstName: values.prenom, lastName: values.nom, birthDate: values.naissance, sex: values.sexe });
  if (!identity.success) throw new Refusal(`${Object.values(fieldErrorsOf(identity.error)).join(" ")} Options : --prenom, --nom, --naissance AAAA-MM-JJ, --sexe M ou F.`);

  const temporaryPassword = randomBytes(18).toString("base64url");
  const passwordHash = await bcrypt.hash(temporaryPassword, 12);
  const username = await prisma.$transaction(async (tx) => {
    const [role, diocese] = await Promise.all([tx.role.findUnique({ where: { code: "SUPER_ADMIN" } }), tx.diocese.findFirst({ select: { id: true } })]);
    if (!role || !diocese) throw new Refusal("Cette base n’a ni rôles ni diocèse : lancez d’abord les migrations, puis npm run prisma:seed.");
    if ((await findSamePeople(tx, identity.data)).length) throw new Refusal("Une personne du même nom et de la même date de naissance est déjà enregistrée.");
    const { firstName, lastName, birthDate, sex } = identity.data;
    const person = await tx.person.create({ data: { firstName, lastName, birthDate, sex }, select: { id: true } });
    const account = await createNumberedAccount(tx, person.id, passwordHash);
    await tx.personRegistryEntry.create({ data: { personId: person.id, scopeType: "DIOCESE", scopeId: diocese.id, createdByAccountId: account.id } });
    const userRole = await tx.userRole.create({ data: { accountId: account.id, roleId: role.id, scopeType: "DIOCESE", scopeId: diocese.id }, select: { id: true } });
    await tx.auditLog.create({ data: { accountId: account.id, action: "CREATE_STAFF_ACCOUNT", entityType: "ACCOUNT", entityId: account.id, after: { userRoleId: userRole.id, personId: person.id, role: "SUPER_ADMIN", scopeType: "DIOCESE", scopeId: diocese.id, by: "SCRIPT_SERVEUR" } } });
    return account.username;
  }, { isolationLevel: "Serializable" });

  console.log(`Administrateur diocésain créé dans la base « ${base} ».
Matricule              : ${username}
Mot de passe provisoire : ${temporaryPassword}
Notez-les maintenant : le mot de passe ne sera plus jamais affiché.
Ensuite : se connecter, choisir son mot de passe, puis « Mes appareils et Google » → « Lier mon compte Google ».`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Refusal || (error as { code?: string }).code?.startsWith("ERR_PARSE_ARGS") ? `Refusé : ${(error as Error).message}` : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
