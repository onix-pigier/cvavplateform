import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../lib/generated/prisma/client";
import { assertTestDatabaseUrl } from "../../scripts/test-db-guard";
import { insertTestSession } from "../support/test-session";

// Inscrire un membre, nommer l'encadrement, faire une demande : parcours réussis et refus.
// Les actions sont appelées comme le navigateur les appelle (voir organisation-management.test.ts).
const databaseUrl = process.env.TEST_DATABASE_URL;
const baseUrl = process.env.TEST_BASE_URL;
const panelTest = databaseUrl && baseUrl ? test : test.skip;
const prisma = databaseUrl ? new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) }) : null;

assertTestDatabaseUrl(databaseUrl);

const MARK = "Essai-Panel";
const PARISH = "paroisse-doyenne-mgr-alphonse-kirmann-cathedrale-christ-roi";
const SECTION = "3b2ecf6d-4928-4c38-b687-0a164ee8b02c";
const FOREIGN_SECTION = "test-foreign-section-cvav";

type State = {
  status: string; message?: string; fieldErrors?: Record<string, string>;
  created?: { personId: string; username: string; temporaryPassword?: string; invitationUrl?: string };
  duplicates?: { personId: string | null; name: string; place: string }[];
};

async function signIn(username: string) {
  const account = await prisma!.account.findUniqueOrThrow({ where: { username }, include: { userRoles: { where: { id: { startsWith: "test-role-" } }, include: { role: true } } } });
  const { cookie } = await insertTestSession((sql, params) => prisma!.$executeRawUnsafe(sql, ...params), account);
  const role = account.userRoles[0]!;
  return { accountId: account.id, personId: account.personId, cookie, actor: { role: role.role.code, scopeId: role.scopeId ?? "" } };
}
type User = Awaited<ReturnType<typeof signIn>>;

const get = async (path: string, user: User) => {
  const separator = path.includes("?") ? "&" : "?";
  const response = await fetch(`${baseUrl}${path}${separator}${new URLSearchParams(user.actor)}`, { headers: { Cookie: user.cookie }, redirect: "manual" });
  return { status: response.status, html: await response.text() };
};

/** Page refusée. Son statut reste 200 : app/admin/loading.tsx fait partir la réponse avant le refus. */
async function assertNotFound(path: string, user: User, hidden: string) {
  const { html } = await get(path, user);
  assert.match(html, /NEXT_HTTP_ERROR_FALLBACK;404/, path);
  assert.ok(!html.includes(hidden), `« ${hidden} » ne doit pas apparaître`);
}

const pages: Record<string, string> = {
  registerMemberAction: "/admin/personnes/nouvelle",
  createStaffAccountAction: "/admin/acces/nouveau",
  removeStaffRoleAction: "/admin/acces",
  createRequestAction: "/admin/demandes/nouvelle",
};

async function submit(action: string, user: User, fields: Record<string, string>): Promise<State> {
  const page = pages[action]!;
  const manifest = JSON.parse(await readFile(".next-test/dev/server/server-reference-manifest.json", "utf8")) as { node: Record<string, { exportedName: string }> };
  const id = Object.entries(manifest.node).find(([, item]) => item.exportedName === action)?.[0];
  assert.ok(id, `${action} doit être branchée sur ${page}`);
  const body = new FormData();
  for (const [name, value] of Object.entries({ ...user.actor, ...fields })) body.append(`_1_${name}`, value);
  body.append("0", JSON.stringify([{ status: "idle" }, "$K1"]));
  const response = await fetch(`${baseUrl}${page}`, { method: "POST", headers: { Cookie: user.cookie, Origin: baseUrl!, "Next-Action": id }, body, redirect: "manual" });
  const text = await response.text();
  const state = text.match(/\{"status":"(?:success|error)".*\}/)?.[0];
  assert.ok(state, `réponse inattendue (${response.status}) : ${text.slice(0, 300)}`);
  return JSON.parse(state) as State;
}

/** Compile les pages une fois : le manifeste des actions se remplit à la première visite. */
async function openPages() {
  const diocese = await signIn("test-super-admin");
  const parish = await signIn("test-admin-paroisse");
  for (const page of Object.values(pages)) assert.equal((await get(page, page.includes("demandes") ? parish : diocese)).status, 200, page);
}

async function cleanup() {
  const db = prisma!;
  const people = await db.person.findMany({ where: { lastName: { contains: MARK, mode: "insensitive" } }, select: { id: true, account: { select: { id: true } } } });
  const personId = { in: people.map(({ id }) => id) };
  const accountId = { in: people.flatMap(({ account }) => account ? [account.id] : []) };
  const requests = await db.certificateRequest.findMany({ where: { requesterId: personId }, select: { id: true } });
  await db.certificate.deleteMany({ where: { certificateRequestId: { in: requests.map(({ id }) => id) } } });
  await db.certificateRequest.deleteMany({ where: { requesterId: personId } });
  await db.gradeHistory.deleteMany({ where: { personId } });
  await db.membership.deleteMany({ where: { personId } });
  await db.tutor.deleteMany({ where: { minorPersonId: personId } });
  await db.personRegistryEntry.deleteMany({ where: { personId } });
  await db.accountInvitation.deleteMany({ where: { accountId } });
  await db.userRole.deleteMany({ where: { accountId } });
  await db.session.deleteMany({ where: { accountId } });
  await db.account.deleteMany({ where: { id: accountId } });
  await db.person.deleteMany({ where: { id: personId } });
}

const adult = (firstName: string) => ({ firstName, lastName: MARK, birthDate: "1995-03-12", sex: "F", phone: "", email: "" });
const peopleNamed = (firstName: string) => prisma!.person.count({ where: { lastName: MARK, firstName } });

test.after(async () => { await prisma?.$disconnect(); });

panelTest("inscrire un membre : tout est créé d'un coup, ou rien", async () => {
  const db = prisma!;
  await cleanup();
  try {
    await openPages();
    const [parish, deanery, otherDeanery, chef] = await Promise.all(["test-admin-paroisse", "test-admin-doyenne", "test-admin-autre-doyenne", "test-chef-equipe"].map(signIn)) as [User, User, User, User];
    const grade = await db.grade.findFirstOrThrow({ where: { isActive: true }, orderBy: { order: "asc" } });
    const minor = { firstName: "Awa", lastName: MARK, birthDate: "2015-05-04", sex: "F", parishId: PARISH, gradeId: grade.id };
    const guardian = { guardianFirstName: "Paul", guardianLastName: MARK, guardianPhone: "0700000000", guardianRelationship: "PERE" };

    const withoutGuardian = await submit("registerMemberAction", parish, minor);
    assert.deepEqual(Object.keys(withoutGuardian.fieldErrors ?? {}).sort(), Object.keys(guardian).sort());
    const { doyenneId } = await db.paroisse.findUniqueOrThrow({ where: { id: PARISH } });
    const slugSection = await db.section.findFirstOrThrow({ where: { id: { startsWith: "section-paroisse-" }, isActive: true, paroisse: { doyenneId, isActive: true, sections: { none: { isActive: true, id: { not: { startsWith: "section-paroisse-" } } } } } } });
    assert.ok((await submit("registerMemberAction", parish, { ...minor, ...guardian, parishId: slugSection.paroisseId })).fieldErrors?.parishId, "autre paroisse");
    assert.ok((await submit("registerMemberAction", otherDeanery, { ...minor, ...guardian })).fieldErrors?.parishId, "autre doyenné");
    assert.equal((await submit("registerMemberAction", chef, { ...minor, ...guardian })).status, "error", "un responsable n'inscrit pas");
    assert.equal((await submit("registerMemberAction", { ...chef, actor: parish.actor }, { ...minor, ...guardian })).status, "error", "rôle emprunté");
    assert.equal(await peopleNamed("Awa"), 0, "aucun refus ne laisse de fiche");

    const done = await submit("registerMemberAction", parish, { ...minor, ...guardian });
    assert.equal(done.status, "success", JSON.stringify(done));
    assert.match(done.created!.username, /^CVAV-\d{4}-\d{6}$/);
    const person = await db.person.findUniqueOrThrow({ where: { id: done.created!.personId }, include: { account: { include: { userRoles: { include: { role: true } } } }, memberships: true } });
    assert.equal(person.account!.passwordChangeRequired, true);
    assert.deepEqual(person.account!.userRoles.map(({ role, scopeType, scopeId }) => [role.code, scopeType, scopeId]), [["MILITANT", "SELF", person.id]]);
    assert.deepEqual(person.memberships.map(({ paroisseId, sectionId, isActive }) => [paroisseId, sectionId, isActive]), [[PARISH, SECTION, true]]);
    assert.equal((await db.tutor.findFirstOrThrow({ where: { minorPersonId: person.id } })).firstName, "Paul");
    assert.equal((await db.gradeHistory.findFirstOrThrow({ where: { personId: person.id } })).gradeId, grade.id);
    const journal = await db.auditLog.findFirstOrThrow({ where: { action: "REGISTER_MEMBER", entityId: person.id } });
    assert.ok(!JSON.stringify(journal).includes(done.created!.temporaryPassword!), "le mot de passe ne va pas au journal");

    assert.match((await get(`/admin/personnes/${person.id}`, chef)).html, /<option[^>]*>Meneur<\/option>/, "un membre déjà inscrit peut être proposé Meneur");

    // Doublon aux accents, à la casse et à l'ordre des mots près ; hors périmètre, le lieu reste caché.
    const same = { ...minor, ...guardian, firstName: MARK.toUpperCase(), lastName: "awa" };
    assert.equal((await submit("registerMemberAction", parish, same)).duplicates?.[0]?.personId, person.id);
    const foreignParish = await db.paroisse.findFirstOrThrow({ where: { isActive: true, doyenneId: otherDeanery.actor.scopeId, sections: { some: { isActive: true } } } });
    const hidden = await submit("registerMemberAction", otherDeanery, { ...same, parishId: foreignParish.id });
    assert.equal(hidden.duplicates?.length, 1);
    assert.equal(hidden.duplicates![0]!.personId, null);
    assert.equal(hidden.duplicates![0]!.place, "Ailleurs dans le diocèse");

    // Section du référentiel (identifiant « section-… »), et deux envois simultanés : une seule fiche.
    const figures = async (path: string, name: string) => {
      const { status, html } = await get(path, deanery);
      assert.equal(status, 200);
      const list = html.split(`aria-label="Branches, ${name}"`)[1]!.split("</ul>")[0]!;
      const total = Number(html.match(/tabular-nums text-marine-950">(\d+)<\/strong>/)![1]);
      return { total, sum: [...list.matchAll(/tabular-nums[^>]*>(\d+)<\/span>/g)].reduce((sum, match) => sum + Number(match[1]), 0) };
    };
    const slugParish = await db.paroisse.findUniqueOrThrow({ where: { id: slugSection.paroisseId } });
    const parishPage = `/admin/organisation/paroisses/${slugParish.id}`;
    const before = await figures(parishPage, slugParish.name);
    const twin = { ...adult("Jumelle"), parishId: slugParish.id, gradeId: "" };
    const twice = await Promise.all([submit("registerMemberAction", deanery, twin), submit("registerMemberAction", deanery, twin)]);
    assert.deepEqual(twice.map(({ status }) => status).sort(), ["error", "success"]);
    assert.equal(await peopleNamed("Jumelle"), 1);
    assert.equal((await db.membership.findFirstOrThrow({ where: { person: { lastName: MARK, firstName: "Jumelle" } } })).sectionId, slugSection.id);

    // Effectifs : le nouveau membre, sans branche, compte une fois, et les branches font le total.
    const after = await figures(parishPage, slugParish.name);
    assert.equal(after.total, before.total + 1);
    assert.equal(after.sum, after.total);
    const { name } = await db.doyenne.findUniqueOrThrow({ where: { id: doyenneId } });
    assert.equal((await get(`/admin/organisation/doyennes/${doyenneId}`, deanery)).html.includes(name.replace(/^Doyenné\s+/, "")), true);
    await assertNotFound(parishPage, parish, slugParish.name);
    await assertNotFound(parishPage, otherDeanery, slugParish.name);
  } finally {
    await cleanup();
  }
});

panelTest("nommer l'encadrement : chacun ne donne et ne retire que ce qu'il domine", async () => {
  const db = prisma!;
  await cleanup();
  try {
    await openPages();
    const [diocese, deanery, parish, otherParish] = await Promise.all(["test-super-admin", "test-admin-doyenne", "test-admin-paroisse", "test-admin-autre-paroisse"].map(signIn)) as [User, User, User, User];
    const chefHere = { targetRole: "CHEF", targetScopeId: SECTION };

    assert.ok((await submit("createStaffAccountAction", parish, { ...adult("Haut"), targetRole: "ADMIN_PAROISSE", targetScopeId: PARISH })).fieldErrors?.targetRole, "rôle trop haut");
    assert.ok((await submit("createStaffAccountAction", parish, { ...adult("Haut"), ...chefHere, targetScopeId: FOREIGN_SECTION })).fieldErrors?.targetScopeId, "lieu hors périmètre");
    assert.ok((await submit("createStaffAccountAction", deanery, { ...adult("Haut"), targetRole: "ADMIN_PAROISSE", targetScopeId: (await db.section.findUniqueOrThrow({ where: { id: FOREIGN_SECTION } })).paroisseId })).fieldErrors?.targetScopeId, "autre doyenné");
    assert.ok((await submit("createStaffAccountAction", diocese, { ...adult("Haut"), targetRole: "SUPER_ADMIN", targetScopeId: diocese.actor.scopeId })).fieldErrors?.targetRole, "jamais un autre administrateur diocésain");
    assert.equal(await peopleNamed("Haut"), 0);
    assert.match((await submit("createStaffAccountAction", parish, { personId: parish.personId, ...chefHere })).message!, /vous-même/);

    const done = await submit("createStaffAccountAction", parish, { ...adult("Responsable"), ...chefHere });
    assert.equal(done.status, "success", JSON.stringify(done));
    assert.ok(done.created!.temporaryPassword);
    const account = await db.account.findUniqueOrThrow({ where: { username: done.created!.username }, include: { userRoles: { include: { role: true } } } });
    assert.equal(account.passwordChangeRequired, true);
    assert.deepEqual(account.userRoles.map(({ role, scopeType, scopeId }) => [role.code, scopeType, scopeId]), [["CHEF", "SECTION", SECTION]]);
    const journal = await db.auditLog.findFirstOrThrow({ where: { action: "CREATE_STAFF_ACCOUNT", entityId: account.id } });
    assert.ok(!JSON.stringify(journal).includes(done.created!.temporaryPassword!));
    assert.ok((await get("/admin/acces", parish)).html.includes(account.username));
    assert.ok(!(await get("/admin/acces", otherParish)).html.includes(account.username), "invisible pour une autre paroisse");
    assert.equal((await submit("createStaffAccountAction", parish, { personId: account.personId, ...chefHere })).status, "error", "même rôle au même endroit");

    // Un cumul hors de portée bloque tout changement de la part de la paroisse.
    const userRoleId = account.userRoles[0]!.id;
    assert.equal((await submit("removeStaffRoleAction", otherParish, { userRoleId })).status, "error", "autre paroisse");
    const deaneryRole = await db.role.findUniqueOrThrow({ where: { code: "ADMIN_DOYENNE" } });
    const extra = await db.userRole.create({ data: { accountId: account.id, roleId: deaneryRole.id, scopeType: "DOYENNE", scopeId: deanery.actor.scopeId } });
    assert.equal((await submit("removeStaffRoleAction", parish, { userRoleId })).status, "error", "compte au-dessus de l'auteur");
    await db.userRole.delete({ where: { id: extra.id } });
    assert.equal((await db.userRole.findUniqueOrThrow({ where: { id: userRoleId } })).endDate, null);
    assert.match((await submit("removeStaffRoleAction", diocese, { userRoleId: "test-role-superAdmin" })).message!, /vos propres rôles/);

    // Retrait : session fermée, invitation révoquée.
    await db.account.update({ where: { id: account.id }, data: { passwordChangeRequired: false } });
    const { cookie } = await insertTestSession((sql, params) => db.$executeRawUnsafe(sql, ...params), account);
    const dashboard = () => fetch(`${baseUrl}/api/activities`, { headers: { Cookie: cookie }, redirect: "manual" }).then(({ status }) => status);
    assert.equal(await dashboard(), 200);
    await db.accountInvitation.create({ data: { accountId: account.id, email: "essai-panel@exemple.ci", tokenHash: `essai-${account.id}`, createdByAccountId: parish.accountId, expiresAt: new Date(Date.now() + 86_400_000) } });
    const removed = await submit("removeStaffRoleAction", parish, { userRoleId });
    assert.equal(removed.status, "success", JSON.stringify(removed));
    assert.equal(await dashboard(), 401);
    assert.ok((await db.accountInvitation.findFirstOrThrow({ where: { accountId: account.id } })).revokedAt);
    assert.equal(await db.auditLog.count({ where: { action: "REMOVE_STAFF_ROLE", entityId: account.id } }), 1);

    // Le diocèse nomme à tous les niveaux, y compris une personne déjà enregistrée.
    const again = await submit("createStaffAccountAction", diocese, { personId: account.personId, targetRole: "ADMIN_PAROISSE", targetScopeId: PARISH });
    assert.equal(again.status, "success", JSON.stringify(again));
    assert.equal(again.created!.temporaryPassword, undefined, "un compte existant garde son mot de passe");
  } finally {
    await cleanup();
  }
});

panelTest("faire une demande : pour un membre de son périmètre, décidée par le diocèse", async () => {
  const db = prisma!;
  await cleanup();
  try {
    await openPages();
    const [diocese, parish, otherDeanery, chef, militant] = await Promise.all(["test-super-admin", "test-admin-paroisse", "test-admin-autre-doyenne", "test-chef-equipe", "test-militant"].map(signIn)) as [User, User, User, User, User];
    const member = await submit("registerMemberAction", parish, { ...adult("Formée"), parishId: PARISH });
    const beneficiaryId = member.created!.personId;
    const types = Object.fromEntries((await db.requestType.findMany()).map((type) => [type.code ?? type.name, type.id]));
    const training = { requestTypeId: types["Attestation de fin de formation"]!, beneficiaryId };
    const ceremony = { requestTypeId: types.CEREMONY!, beneficiaryId };

    assert.equal((await submit("createRequestAction", otherDeanery, training)).status, "error", "autre doyenné");
    assert.equal((await submit("createRequestAction", { ...chef, actor: parish.actor }, training)).status, "error", "rôle emprunté");
    await assert.rejects(submit("createRequestAction", militant, training), /307/, "un militant est renvoyé vers son espace");
    assert.ok((await submit("createRequestAction", chef, { ...training, requestTypeId: types.ACTIVITY_AUTHORIZATION_PARISH! })).fieldErrors?.requestTypeId, "autorisation d'activité");
    assert.ok((await submit("createRequestAction", chef, ceremony)).fieldErrors?.details, "cérémonie sans précisions");
    assert.equal(await db.certificateRequest.count({ where: { requesterId: beneficiaryId } }), 0);

    const done = await submit("createRequestAction", chef, { ...training, details: "Session d'août." });
    assert.equal(done.status, "success", JSON.stringify(done));
    assert.equal((await submit("createRequestAction", parish, training)).status, "error", "double demande");
    const request = await db.certificateRequest.findFirstOrThrow({ where: { requesterId: beneficiaryId }, include: { validationSteps: true } });
    assert.deepEqual([request.status, request.requiredValidationLevel, request.details, request.createdById], ["DOYENNE_APPROVED", "DIOCESE", "Session d'août.", chef.personId]);
    assert.deepEqual(request.validationSteps.map(({ level, status }) => [level, status]), [["DIOCESE", "PENDING"]]);
    assert.equal((await submit("createRequestAction", chef, { ...ceremony, details: "Le 14 février à la cathédrale." })).status, "success", "un autre type reste possible");

    const decide = (user: User, decision: string, body?: object) => fetch(`${baseUrl}/api/requests/${request.id}/${decision}`, { method: "POST", headers: { Cookie: user.cookie, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body && JSON.stringify(body) }).then(({ status }) => status);
    assert.equal(await decide(parish, "approve"), 403, "la paroisse ne décide pas");
    // Ni l'auteur ni le bénéficiaire ne décident, même avec le bon rôle.
    for (const field of ["createdById", "requesterId"] as const) {
      await db.certificateRequest.update({ where: { id: request.id }, data: { [field]: diocese.personId } });
      assert.equal(await decide(diocese, "approve"), 403, field);
      assert.equal(await decide(diocese, "reject", { reason: "Essai de refus" }), 403, field);
      assert.equal(await decide(diocese, "override", { reason: "Essai de dérogation" }), 403, field);
      await db.certificateRequest.update({ where: { id: request.id }, data: { [field]: request[field] } });
    }
    assert.equal(await decide(diocese, "approve"), 200);
    const approved = await db.certificateRequest.findUniqueOrThrow({ where: { id: request.id }, include: { certificate: true } });
    assert.equal(approved.status, "APPROVED");
    assert.equal(approved.certificate?.status, "VALID", "la fin de formation donne une attestation");
  } finally {
    await cleanup();
  }
});
