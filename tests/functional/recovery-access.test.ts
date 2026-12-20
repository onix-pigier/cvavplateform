import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../lib/generated/prisma/client";
import { assertTestDatabaseUrl } from "../../scripts/test-db-guard";
import { insertTestSession } from "../support/test-session";

// Session ouverte par un code de secours (méthode RECOVERY) : rôle réduit
// CHEF_TERRAIN, activités de l'équipe et appel seulement.
const databaseUrl = process.env.TEST_DATABASE_URL;
const baseUrl = process.env.TEST_BASE_URL;
const recoveryTest = databaseUrl && baseUrl ? test : test.skip;
const prisma = databaseUrl ? new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) }) : null;

assertTestDatabaseUrl(databaseUrl);

function api(path: string, cookie: string, init?: RequestInit) {
  return fetch(`${baseUrl}${path}`, {
    ...init,
    redirect: "manual",
    headers: { Cookie: cookie, ...(init?.body ? { "Content-Type": "application/json" } : {}), ...init?.headers },
  });
}

recoveryTest("une session de secours ne donne accès qu'aux activités et à l'appel de l'équipe", async () => {
  try {
    const chef = await prisma!.account.findUniqueOrThrow({ where: { username: "test-chef-equipe" } });
    const superAdmin = await prisma!.account.findUniqueOrThrow({ where: { username: "test-super-admin" } });
    const chefRole = await prisma!.userRole.findFirstOrThrow({ where: { accountId: chef.id, role: { code: "CHEF" }, endDate: null } });
    const query = (sql: string, params: unknown[]) => prisma!.$executeRawUnsafe(sql, ...params);
    const recovery = await insertTestSession(query, chef, { method: "RECOVERY" });
    const admin = await insertTestSession(query, superAdmin);

    // Tout ce qui n'est pas une activité renvoie vers la liste des activités.
    for (const path of ["/admin/dashboard", "/admin/personnes", "/admin/acces", "/espace", "/militant/dashboard"]) {
      const response = await api(path, recovery.cookie);
      assert.equal(response.status, 307, path);
      assert.equal(new URL(response.headers.get("location")!, baseUrl).pathname, "/admin/activites", path);
    }
    const creation = await api("/admin/activites/nouvelle", recovery.cookie);
    assert.equal(creation.status, 307, "pas de création d'activité en accès de secours");
    for (const path of ["/api/requests", "/api/organisation/paroisses", "/api/identity"]) {
      const response = await api(path, recovery.cookie);
      assert.equal(response.status, 403, path);
    }

    const list = await api(`/admin/activites?role=CHEF_TERRAIN&scopeId=${chefRole.scopeId}`, recovery.cookie);
    assert.equal(list.status, 200);

    // Activité de la section : lecture des présences permise, création d'activité refusée (pas de droit ACTIVITE CREATE).
    const activityType = await prisma!.activityType.findUniqueOrThrow({ where: { name: "Réunion" } });
    const day = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    const body = {
      name: `Test secours ${randomUUID()}`,
      activityTypeId: activityType.id,
      rosterMode: "AUTOMATIC",
      startDate: new Date(day.setUTCHours(9, 0, 0, 0)).toISOString(),
      endDate: new Date(day.setUTCHours(11, 0, 0, 0)).toISOString(),
      location: "Équipe de test",
      scopeType: "SECTION",
      scopeId: chefRole.scopeId,
    };
    const created = await api("/api/activities", admin.cookie, { method: "POST", body: JSON.stringify(body) });
    assert.equal(created.status, 201, await created.clone().text());
    const activity = (await created.json() as { data: { id: string } }).data;
    const presences = await api(`/api/activities/${activity.id}/presences`, recovery.cookie);
    assert.equal(presences.status, 200, await presences.clone().text());
    const forbiddenCreate = await api("/api/activities", recovery.cookie, { method: "POST", body: JSON.stringify({ ...body, name: `Refus ${randomUUID()}` }) });
    assert.equal(forbiddenCreate.status, 403, await forbiddenCreate.clone().text());

    // Gel en secours : permis le jour de l'activité (ici dans 2 jours : refusé), puis permis une fois l'activité à moins de 24 h.
    const tooEarly = await api(`/api/activities/${activity.id}/roster/freeze`, recovery.cookie, { method: "POST", body: JSON.stringify({}) });
    assert.equal(tooEarly.status, 403, await tooEarly.clone().text());
    await prisma!.activity.update({ where: { id: activity.id }, data: { startDate: new Date(Date.now() + 2 * 3_600_000), endDate: new Date(Date.now() + 4 * 3_600_000) } });
    const frozen = await api(`/api/activities/${activity.id}/roster/freeze`, recovery.cookie, { method: "POST", body: JSON.stringify({}) });
    assert.equal(frozen.status, 200, await frozen.clone().text());
    assert.equal((await prisma!.activity.findUniqueOrThrow({ where: { id: activity.id } })).rosterStatus, "FROZEN");
    const register = await api(`/api/activities/${activity.id}/participants`, recovery.cookie, { method: "POST", body: JSON.stringify({ personId: randomUUID() }) });
    assert.equal(register.status, 403, "pas d'inscription en accès de secours");

    // Chaque contrôle d'accès fait en secours est journalisé avec la méthode.
    const audited = await prisma!.auditLog.count({ where: { accountId: chef.id, after: { path: ["via"], equals: "RECOVERY" } } });
    assert.ok(audited > 0, "les actions en accès de secours sont journalisées");

    // Une session de secours révoquée n'ouvre plus rien.
    await prisma!.session.update({ where: { id: recovery.sessionId }, data: { revokedAt: new Date(), revokedReason: "TEST" } });
    const afterRevocation = await api("/admin/activites", recovery.cookie);
    assert.equal(afterRevocation.status, 307);
    assert.equal(new URL(afterRevocation.headers.get("location")!, baseUrl).pathname, "/login");
  } finally {
    await prisma?.$disconnect();
  }
});
