import { randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import { expect as baseExpect, test, type Page } from "@playwright/test";
import { assertTestDatabaseUrl } from "../../scripts/test-db-guard";
import { e2eHarness, login } from "../support/e2e-harness";

// Parcours Google complet : le vrai code de l'application, face à un Google joué par
// tests/support/fake-google.mjs (échange du code, clés) et par la page de choix du compte ci-dessous.
const databaseUrl = process.env.TEST_DATABASE_URL;
const baseUrl = process.env.TEST_BASE_URL;
const password = process.env.CVAV_TEST_PASSWORD;
assertTestDatabaseUrl(databaseUrl);
if (!databaseUrl || !baseUrl || !password) throw new Error("Configuration E2E de test incomplète.");

const expect = baseExpect.configure({ timeout: 30_000 });
const db = new pg.Client({ connectionString: databaseUrl });
const mark = randomBytes(4).toString("hex");
const personIds: string[] = [];
type GoogleUser = { sub: string; email: string };
const googleUser = (name: string): GoogleUser => ({ sub: `essai-${mark}-${name}`, email: `${name}.${mark}@exemple.ci` });

/** Administrateur paroissial neuf, avec le mot de passe des comptes de test. */
async function insertParishAdmin(name: string) {
  const personId = randomUUID();
  const accountId = randomUUID();
  const username = `qa-google-${name}-${mark}`;
  personIds.push(personId);
  await db.query(`INSERT INTO persons (id, "firstName", "lastName", "birthDate", sex, status, "createdAt", "updatedAt") VALUES ($1,$2,$3,'1985-01-01','F','ACTIVE',now(),now())`, [personId, `Qa${name}`, `Google${mark}`]);
  await db.query(`INSERT INTO accounts (id, "personId", username, "passwordHash", status, "sessionVersion", "passwordChangeRequired", "createdAt") SELECT $1,$2,$3,"passwordHash",'ACTIVE',1,false,now() FROM accounts WHERE username = 'test-admin-paroisse'`, [accountId, personId, username]);
  await db.query(`INSERT INTO user_roles (id, "accountId", "roleId", "scopeType", "scopeId", "startDate") SELECT $1,$2,ur."roleId",ur."scopeType",ur."scopeId",now() - interval '1 day' FROM user_roles ur JOIN accounts a ON a.id = ur."accountId" JOIN roles r ON r.id = ur."roleId" WHERE a.username = 'test-admin-paroisse' AND r.code = 'ADMIN_PAROISSE' AND ur."endDate" IS NULL LIMIT 1`, [randomUUID(), accountId]);
  return { accountId, username };
}

/** Le visiteur choisit ce compte sur la page de Google, qui le renvoie vers l'application. Le navigateur ne va jamais chez Google. */
async function chooseGoogleAccount(page: Page, user: GoogleUser) {
  await page.route("**/auth/google/start**", async (route) => {
    // Playwright n'intercepte pas la cible d'une redirection : on la lit ici, à la place du navigateur.
    const response = await route.fetch({ maxRedirects: 0 });
    const google = new URL(response.headers().location!, baseUrl);
    expect(google.origin).toBe("https://accounts.google.com");
    const back = new URL(google.searchParams.get("redirect_uri")!);
    back.searchParams.set("code", Buffer.from(JSON.stringify({ ...user, nonce: google.searchParams.get("nonce"), challenge: google.searchParams.get("code_challenge") })).toString("base64url"));
    back.searchParams.set("state", google.searchParams.get("state")!);
    return route.fulfill({ status: 200, contentType: "text/html", headers: { "set-cookie": response.headers()["set-cookie"]! }, body: `<script>location.replace(${JSON.stringify(back.toString())})</script>` });
  });
}

const identities = async (accountId: string) => (await db.query(`SELECT subject FROM auth_identities WHERE "accountId" = $1`, [accountId])).rows.map((row) => row.subject);
const audited = async (accountId: string) => (await db.query(`SELECT action FROM audit_logs WHERE "entityId" = $1 AND action LIKE 'GOOGLE_%'`, [accountId])).rows.map((row) => row.action);

test.beforeAll(async () => { await db.connect(); });
test.afterAll(async () => {
  const accountIds = (await db.query(`SELECT id FROM accounts WHERE "personId" = ANY($1)`, [personIds])).rows.map((row) => row.id);
  await db.query(`DELETE FROM audit_logs WHERE "accountId" = ANY($1) OR "entityId" = ANY($1)`, [accountIds]);
  for (const table of ["sessions", "user_roles", "auth_identities", "account_invitations", "notifications"]) await db.query(`DELETE FROM ${table} WHERE "accountId" = ANY($1)`, [accountIds]);
  await db.query(`DELETE FROM accounts WHERE id = ANY($1)`, [accountIds]);
  await db.query(`DELETE FROM persons WHERE id = ANY($1)`, [personIds]);
  await db.end();
});

test("lier son compte depuis « Mes appareils », se connecter avec Google, puis mot de passe refusé", async ({ browser }) => {
  test.setTimeout(180_000);
  const harness = e2eHarness(browser, baseUrl);
  try {
    const owner = await insertParishAdmin("lien");
    const mine = googleUser("lien");
    const page = await harness.open();
    await chooseGoogleAccount(page, mine);

    await page.goto(`${baseUrl}/login`);
    await page.getByRole("link", { name: "Continuer avec Google" }).click();
    await expect(page.getByText("n'est lié à aucun compte CV-AV"), "compte Google inconnu : refusé, aucun compte créé").toBeVisible();

    await login(page, baseUrl, owner.username, password);
    await page.waitForURL((url) => url.pathname !== "/login");
    await page.goto(`${baseUrl}/espace/appareils`);
    await page.getByRole("link", { name: "Lier mon compte Google" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Votre compte Google est maintenant lié." })).toBeVisible();
    expect(await identities(owner.accountId)).toEqual([mine.sub]);
    expect(await audited(owner.accountId)).toEqual(["GOOGLE_LINKED_BY_OWNER"]);

    const visitor = await harness.open();
    await login(visitor, baseUrl, owner.username, password);
    await expect(visitor.getByRole("alert").filter({ hasText: "impose la connexion avec Google" }), "le mot de passe ne marche plus").toBeVisible();
    await chooseGoogleAccount(visitor, { ...mine, email: "adresse.changee@exemple.ci" });
    await visitor.getByRole("link", { name: "Continuer avec Google" }).click();
    await visitor.waitForURL((url) => url.pathname.startsWith("/admin"));
    const { rows } = await db.query(`SELECT method FROM sessions WHERE "accountId" = $1 AND "revokedAt" IS NULL ORDER BY "createdAt" DESC LIMIT 1`, [owner.accountId]);
    expect(rows, "reconnu par son identifiant Google, même si l’adresse a changé").toEqual([{ method: "GOOGLE" }]);

    const other = await insertParishAdmin("second");
    const thief = await harness.open();
    await chooseGoogleAccount(thief, mine);
    await login(thief, baseUrl, other.username, password);
    await thief.waitForURL((url) => url.pathname !== "/login");
    await thief.goto(`${baseUrl}/auth/google/start?lier=1`);
    await expect(thief.getByText("est déjà lié à un autre compte CV-AV")).toBeVisible();
    expect(await identities(other.accountId)).toEqual([]);
    expect(harness.errors).toEqual([]);
  } finally {
    await harness.close();
  }
});

test("invitation : refusée avec un autre compte Google, acceptée avec le bon, une seule fois", async ({ browser }) => {
  test.setTimeout(180_000);
  const harness = e2eHarness(browser, baseUrl, { width: 1280, height: 900 });
  try {
    const invited = await insertParishAdmin("invite");
    const right = googleUser("invite");
    const wrong = googleUser("autre");
    const admin = await harness.open();
    await login(admin, baseUrl, "test-super-admin", password);
    await admin.waitForURL((url) => url.pathname !== "/login");
    await admin.goto(`${baseUrl}/admin/acces`);
    const row = admin.getByRole("region", { name: "Connexion avec Google" }).getByRole("listitem").filter({ hasText: invited.username });
    await row.getByLabel(/^Adresse Google de/).fill(right.email);
    await row.getByRole("button", { name: "Créer l’invitation" }).click();
    const link = (await row.getByRole("status").locator("code").innerText()).trim();

    const accept = async (user: GoogleUser) => {
      const page = await harness.open();
      await chooseGoogleAccount(page, user);
      await page.goto(link);
      await page.locator("a[href^='/auth/google/start?invitation=']").click();
      return page;
    };

    await expect((await accept(wrong)).getByText("ne correspond pas à l'invitation")).toBeVisible();
    expect(await identities(invited.accountId), "rien n’est lié").toEqual([]);

    await (await accept(right)).waitForURL((url) => url.pathname.startsWith("/admin"));
    expect(await identities(invited.accountId)).toEqual([right.sub]);
    expect(await audited(invited.accountId)).toContain("GOOGLE_LINKED_BY_INVITATION");

    const late = await harness.open();
    await late.goto(link);
    await expect(late.locator("a[href^='/auth/google/start?invitation=']"), "le lien ne sert qu’une fois").toHaveCount(0);
    expect(harness.errors).toEqual([]);
  } finally {
    await harness.close();
  }
});
