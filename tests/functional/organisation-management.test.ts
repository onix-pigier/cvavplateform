import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../lib/generated/prisma/client";
import { assertTestDatabaseUrl } from "../../scripts/test-db-guard";
import { insertTestSession } from "../support/test-session";

// Doyennés et paroisses : seul l'administrateur diocésain ajoute et corrige.
// Les actions sont appelées comme le navigateur les appelle, sans dépendre de l'écran.
const databaseUrl = process.env.TEST_DATABASE_URL;
const baseUrl = process.env.TEST_BASE_URL;
const organisationTest = databaseUrl && baseUrl ? test : test.skip;
const prisma = databaseUrl ? new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) }) : null;

assertTestDatabaseUrl(databaseUrl);

const PAGE = "/admin/organisation";
const MARK = "Essai Territoire";
const TOWN = "Ville Essai Territoire";

async function cookieFor(username: string) {
  const account = await prisma!.account.findUniqueOrThrow({ where: { username } });
  return (await insertTestSession((sql, params) => prisma!.$executeRawUnsafe(sql, ...params), account)).cookie;
}

async function get(path: string, cookie = "") {
  const response = await fetch(`${baseUrl}${path}`, { headers: { Cookie: cookie }, redirect: "manual" });
  return { status: response.status, html: await response.text() };
}

/** Identifiants des actions, lus dans le manifeste du serveur de test (scripts/run-test-db-suite.ts). */
async function actionIds() {
  const manifest = JSON.parse(await readFile(".next-test/dev/server/server-reference-manifest.json", "utf8")) as { node: Record<string, { exportedName: string; filename: string }> };
  return Object.fromEntries(Object.entries(manifest.node)
    .filter(([, action]) => action.filename === "app/admin/organisation/actions.ts")
    .map(([id, action]) => [action.exportedName, id]));
}

async function cleanup() {
  const db = prisma!;
  const parishes = await db.paroisse.findMany({ where: { name: { contains: MARK } }, select: { id: true } });
  const deaneries = await db.doyenne.findMany({ where: { name: { contains: MARK } }, select: { id: true } });
  await db.auditLog.deleteMany({ where: { entityType: { in: ["PARISH", "DEANERY"] }, entityId: { in: [...parishes, ...deaneries].map(({ id }) => id) } } });
  await db.section.deleteMany({ where: { paroisseId: { in: parishes.map(({ id }) => id) } } });
  await db.paroisse.deleteMany({ where: { id: { in: parishes.map(({ id }) => id) } } });
  await db.doyenne.deleteMany({ where: { id: { in: deaneries.map(({ id }) => id) } } });
  await db.ville.deleteMany({ where: { name: TOWN } });
}

organisationTest("le diocèse ajoute et corrige doyennés et paroisses ; les autres rôles sont refusés", async () => {
  const db = prisma!;
  await cleanup();
  try {
    const diocese = await cookieFor("test-super-admin");
    assert.equal((await get(PAGE, diocese)).status, 200);
    const ids = await actionIds();

    const submit = async (action: string, cookie: string, fields: Record<string, string>) => {
      assert.ok(ids[action], `${action} doit être branchée sur ${PAGE}`);
      const body = new FormData();
      for (const [name, value] of Object.entries(fields)) body.append(`_1_${name}`, value);
      body.append("0", JSON.stringify([{ status: "idle" }, "$K1"]));
      const response = await fetch(`${baseUrl}${PAGE}`, { method: "POST", headers: { Cookie: cookie, Origin: baseUrl!, "Next-Action": ids[action]! }, body, redirect: "manual" });
      const text = await response.text();
      const state = text.match(/\{"status":"(?:success|error)".*\}/)?.[0];
      assert.ok(state, `réponse inattendue (${response.status}) : ${text.slice(0, 300)}`);
      return JSON.parse(state) as { status: string; message: string; fieldErrors?: Record<string, string> };
    };

    // Création d'un doyenné, visible tout de suite sur l'annuaire public malgré son cache.
    assert.equal((await get("/paroisses")).status, 200);
    assert.equal((await submit("createDeaneryAction", diocese, { name: MARK })).status, "success");
    const deanery = await db.doyenne.findFirstOrThrow({ where: { name: `Doyenné ${MARK}` } });
    assert.ok((await get("/paroisses")).html.includes(deanery.id), "annuaire public rafraîchi");

    const duplicate = await submit("createDeaneryAction", diocese, { name: `DOYENNE ${MARK.toUpperCase()}` });
    assert.equal(duplicate.fieldErrors?.name, "Un doyenné porte déjà ce nom.");
    assert.equal((await submit("updateDeaneryAction", diocese, { id: deanery.id, name: `${MARK} corrigé` })).status, "success");

    // Paroisse dans une ville existante, puis doublon aux accents et à la casse près.
    const parishFields = { name: `Saint-Étienne ${MARK}`, doyenneId: deanery.id, villeId: "ville-daloa" };
    assert.equal((await submit("createParishAction", diocese, parishFields)).status, "success");
    const parish = await db.paroisse.findFirstOrThrow({ where: { doyenneId: deanery.id } });
    assert.equal(parish.confidence, "CONFIRMED_CURRENT");
    assert.equal(parish.source, "Administration diocésaine");
    assert.ok(parish.sourceDate && parish.verifiedAt);
    const sections = await db.section.findMany({ where: { paroisseId: parish.id }, select: { name: true, isActive: true } });
    assert.deepEqual(sections, [{ name: "Section CV-AV", isActive: true }], "la paroisse naît avec sa section");
    const sameParish = await submit("createParishAction", diocese, { ...parishFields, name: `saint etienne ${MARK}`, doyenneId: "doyenne-doyenne-louis-ble" });
    assert.equal(sameParish.fieldErrors?.name, "Une paroisse de cette ville porte déjà ce nom.");
    assert.ok((await submit("createParishAction", diocese, { ...parishFields, name: `Autre ${MARK}`, doyenneId: "inconnu" })).fieldErrors?.doyenneId);

    // Correction : autre doyenné et nouvelle ville.
    const target = await db.doyenne.findFirstOrThrow({ where: { isActive: true, id: { not: deanery.id } } });
    assert.equal((await submit("updateParishAction", diocese, { ...parishFields, id: parish.id, doyenneId: target.id, villeName: TOWN })).status, "success");
    const moved = await db.paroisse.findUniqueOrThrow({ where: { id: parish.id }, include: { ville: true } });
    assert.deepEqual([moved.doyenneId, moved.ville.name], [target.id, TOWN]);

    // Journal : une ligne par changement réussi, aucune pour les refus.
    const journal = await db.auditLog.findMany({ where: { entityId: { in: [deanery.id, parish.id] }, entityType: { in: ["DEANERY", "PARISH"] } }, orderBy: { timestamp: "asc" } });
    assert.deepEqual(journal.map((line) => line.action), ["CREATE_DEANERY", "UPDATE_DEANERY", "CREATE_PARISH", "UPDATE_PARISH"]);
    assert.equal((journal[3]!.before as { doyenneId: string }).doyenneId, deanery.id);

    // À l'écran, les contrôles de droits n'encombrent pas le journal mais restent consultables.
    const journalPage = (await get("/admin/audit", diocese)).html;
    assert.ok(journalPage.includes("Paroisse corrigée") && !journalPage.includes("Droit vérifié"));
    assert.ok((await get("/admin/audit?q=CREATE:ACTIVITE", diocese)).html.includes("</time>"), "une activité créée reste une vraie action");
    assert.ok((await get("/admin/audit?q=DROITS_VERIFIES", diocese)).html.includes("Droit vérifié"));

    // Refus au doyenné et à la paroisse, y compris en appelant l'action directement.
    for (const username of ["test-admin-doyenne", "test-admin-paroisse"]) {
      const cookie = await cookieFor(username);
      const attempts: Record<string, Record<string, string>> = {
        createDeaneryAction: { name: `${MARK} refusé` },
        updateDeaneryAction: { id: deanery.id, name: `${MARK} refusé` },
        createParishAction: { ...parishFields, name: `${MARK} refusée` },
        updateParishAction: { ...parishFields, id: parish.id, name: `${MARK} refusée` },
      };
      for (const [action, fields] of Object.entries(attempts)) assert.equal((await submit(action, cookie, fields)).status, "error", `${username} : ${action}`);
    }
    assert.equal(await db.doyenne.count({ where: { name: { contains: `${MARK} refusé` } } }), 0);
    assert.equal(await db.paroisse.count({ where: { name: { contains: `${MARK} refusée` } } }), 0);
  } finally {
    await cleanup();
  }
});

organisationTest("la recherche suit le périmètre du rôle", async () => {
  const db = prisma!;
  const militant = await db.account.findUniqueOrThrow({ where: { username: "test-militant" }, include: { person: true } });
  const { firstName, lastName } = militant.person;
  const search = async (username: string, query: string) => {
    const { status, html } = await get(`/admin/recherche?q=${encodeURIComponent(query)}`, await cookieFor(username));
    assert.equal(status, 200);
    return html;
  };
  try {
    for (const username of ["test-super-admin", "test-admin-doyenne", "test-admin-paroisse", "test-chef-equipe"]) {
      for (const query of [`${firstName} ${lastName}`, `${lastName} ${firstName}`]) {
        assert.ok((await search(username, query)).includes(militant.personId), `${username} trouve « ${query} »`);
      }
    }
    assert.ok(!(await search("test-admin-autre-paroisse", `${firstName} ${lastName}`)).includes(militant.personId), "membre d'une autre paroisse introuvable");
    assert.ok(!(await search("test-admin-autre-doyenne", `${firstName} ${lastName}`)).includes(militant.personId), "membre d'un autre doyenné introuvable");

    const parishId = "paroisse-doyenne-mgr-alphonse-kirmann-cathedrale-christ-roi";
    assert.ok((await search("test-admin-doyenne", "cathedrale")).includes(parishId));
    assert.ok(!(await search("test-admin-autre-doyenne", "cathedrale")).includes(parishId), "paroisse d'un autre doyenné introuvable");
    assert.ok(!(await search("test-chef-equipe", "cathedrale")).includes(parishId), "un responsable ne lit pas la liste des paroisses");
  } finally {
    await db.$disconnect();
  }
});
