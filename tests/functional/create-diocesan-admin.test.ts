import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import bcrypt from "bcryptjs";
import pg from "pg";
import { assertTestDatabaseUrl } from "../../scripts/test-db-guard";

const databaseUrl = process.env.TEST_DATABASE_URL;
const functionalTest = databaseUrl ? test : test.skip;

const run = (...args: string[]) => spawnSync(process.execPath, ["--import", "tsx", "scripts/create-diocesan-admin.ts", ...args], { env: { ...process.env, DATABASE_URL: databaseUrl }, encoding: "utf8" });

functionalTest("le script serveur crée un administrateur diocésain au mot de passe provisoire, une seule fois et dans la base nommée", async () => {
  assertTestDatabaseUrl(databaseUrl);
  const db = new pg.Client({ connectionString: databaseUrl });
  await db.connect();
  const lastName = `Script${Date.now()}`;
  const person = ["--prenom", "Essai", "--nom", lastName, "--naissance", "1980-05-17", "--sexe", "F"];
  const accounts = async () => (await db.query(`SELECT a.id, a.username, a."passwordHash", a."passwordChangeRequired", p.id AS "personId", r.code, ur."scopeType", ur."scopeId" FROM persons p JOIN accounts a ON a."personId" = p.id JOIN user_roles ur ON ur."accountId" = a.id JOIN roles r ON r.id = ur."roleId" WHERE p."lastName" = $1`, [lastName])).rows;
  try {
    for (const refused of [person, ["--base", "cvav", ...person], ["--base", "app_test", ...person.slice(0, 4)], ["--base", "app_test", ...person, "--inconnu", "x"]]) {
      const result = run(...refused);
      assert.equal(result.status, 1);
      assert.match(result.stderr, /^Refusé : /);
    }
    assert.deepEqual(await accounts(), [], "un refus n’écrit rien");

    const result = run("--base", "app_test", ...person);
    assert.equal(result.status, 0, result.stderr);
    const [account, ...others] = await accounts();
    assert.equal(others.length, 0);
    assert.match(account.username, /^CVAV-\d{4}-\d{6}$/);
    assert.ok(result.stdout.includes(account.username));
    assert.deepEqual([account.code, account.scopeType, account.scopeId, account.passwordChangeRequired], ["SUPER_ADMIN", "DIOCESE", "diocese-daloa", true]);
    assert.ok(await bcrypt.compare(result.stdout.match(/provisoire : (\S+)/)![1]!, account.passwordHash));
    const { rows: journal } = await db.query(`SELECT action FROM audit_logs WHERE "entityId" = $1`, [account.id]);
    assert.deepEqual(journal, [{ action: "CREATE_STAFF_ACCOUNT" }]);

    const again = run("--base", "app_test", ...person);
    assert.equal(again.status, 1);
    assert.match(again.stderr, /déjà enregistrée/);
    assert.equal((await accounts()).length, 1);
  } finally {
    for (const { id, personId } of await accounts()) {
      await db.query(`DELETE FROM audit_logs WHERE "accountId" = $1`, [id]);
      await db.query(`DELETE FROM user_roles WHERE "accountId" = $1`, [id]);
      await db.query(`DELETE FROM person_registry_entries WHERE "personId" = $1`, [personId]);
      await db.query(`DELETE FROM accounts WHERE id = $1`, [id]);
      await db.query(`DELETE FROM persons WHERE id = $1`, [personId]);
    }
    await db.end();
  }
});
