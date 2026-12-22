import test from "node:test";
import assert from "node:assert/strict";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../lib/generated/prisma/client";
import { assertTestDatabaseUrl } from "../../scripts/test-db-guard";
import { insertTestSession } from "../support/test-session";

// Lier Google donne tous les rôles du compte : un admin paroissial ne doit
// jamais pouvoir inviter un responsable qui détient aussi un rôle supérieur,
// ou une responsabilité hors de sa paroisse.
const databaseUrl = process.env.TEST_DATABASE_URL;
const baseUrl = process.env.TEST_BASE_URL;
const authorityTest = databaseUrl && baseUrl ? test : test.skip;
const prisma = databaseUrl ? new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) }) : null;

assertTestDatabaseUrl(databaseUrl);

const EXTRA_ROLE_ID = "test-role-cumul-invitation";

authorityTest("un admin paroissial ne peut pas inviter un compte qui cumule un rôle hors de son autorité", async () => {
  const db = prisma!;
  try {
    const chef = await db.account.findUniqueOrThrow({ where: { username: "test-chef-equipe" } });
    const admin = await db.account.findUniqueOrThrow({ where: { username: "test-admin-paroisse" } });
    const adminRole = await db.userRole.findFirstOrThrow({ where: { accountId: admin.id, role: { code: "ADMIN_PAROISSE" }, endDate: null } });
    const deaneryRole = await db.userRole.findUniqueOrThrow({ where: { id: "test-role-adminDeanery" } });
    const chefRole = await db.role.findUniqueOrThrow({ where: { code: "CHEF" } });
    const session = await insertTestSession((sql, params) => db.$executeRawUnsafe(sql, ...params), admin);
    const chefIsListed = async () => {
      const response = await fetch(`${baseUrl}/admin/acces?role=ADMIN_PAROISSE&scopeId=${adminRole.scopeId}`, { headers: { Cookie: session.cookie }, redirect: "manual" });
      assert.equal(response.status, 200);
      return (await response.text()).includes(chef.id);
    };

    assert.equal(await chefIsListed(), true, "le responsable de la paroisse est invitable");

    const cumuls = [
      { label: "rôle supérieur", roleId: deaneryRole.roleId, scopeType: deaneryRole.scopeType, scopeId: deaneryRole.scopeId, startDate: new Date() },
      { label: "rôle supérieur à venir", roleId: deaneryRole.roleId, scopeType: deaneryRole.scopeType, scopeId: deaneryRole.scopeId, startDate: new Date(Date.now() + 86_400_000) },
      { label: "responsabilité dans une autre paroisse", roleId: chefRole.id, scopeType: "SECTION" as const, scopeId: "test-foreign-section-cvav", startDate: new Date() },
    ];
    for (const { label, ...data } of cumuls) {
      await db.userRole.create({ data: { id: EXTRA_ROLE_ID, accountId: chef.id, ...data } });
      assert.equal(await chefIsListed(), false, label);
      await db.userRole.delete({ where: { id: EXTRA_ROLE_ID } });
    }
    assert.equal(await chefIsListed(), true, "de nouveau invitable une fois le cumul retiré");
  } finally {
    await db.userRole.deleteMany({ where: { id: EXTRA_ROLE_ID } });
    await db.$disconnect();
  }
});
