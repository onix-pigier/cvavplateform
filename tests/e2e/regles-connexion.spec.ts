import pg from "pg";
import { expect as baseExpect, test } from "@playwright/test";
import { assertTestDatabaseUrl } from "../../scripts/test-db-guard";
import { e2eHarness, login } from "../support/e2e-harness";

// Réglages Google du diocèse, reconnexion récente avant d'inviter, politique de sécurité du contenu.
const databaseUrl = process.env.TEST_DATABASE_URL;
const baseUrl = process.env.TEST_BASE_URL;
const password = process.env.CVAV_TEST_PASSWORD;
assertTestDatabaseUrl(databaseUrl);
if (!databaseUrl || !baseUrl || !password) throw new Error("Configuration E2E de test incomplète.");

const expect = baseExpect.configure({ timeout: 30_000 });
const db = new pg.Client({ connectionString: databaseUrl });
const ADMIN = "test-super-admin";
const DOMAIN = "exemple-diocese.org";
const settingsRows = async () => (await db.query(`SELECT "allowedGoogleDomains" AS domains, "googleDomainRoles" AS roles, "staffPasswordLoginDisabled" AS disabled FROM diocese_settings`)).rows;
const reset = () => db.query(`UPDATE diocese_settings SET "allowedGoogleDomains" = '{}', "googleDomainRoles" = '{}', "staffPasswordLoginDisabled" = false`);

test.beforeAll(async () => { await db.connect(); });
test.afterAll(async () => { await reset(); await db.end(); });

test("règles de connexion : le diocèse les change, jamais au point d’enfermer l’encadrement dehors, et après une connexion récente", async ({ browser }) => {
  test.setTimeout(180_000);
  const harness = e2eHarness(browser, baseUrl);
  try {
    const page = await harness.open();
    await login(page, baseUrl, ADMIN, password);
    await page.waitForURL((url) => url.pathname !== "/login");
    await page.goto(`${baseUrl}/admin/acces`);
    const rules = page.getByRole("region", { name: "Règles de connexion" });
    const save = rules.getByRole("button", { name: "Enregistrer les règles" });
    const domains = rules.getByLabel("Domaines Google acceptés (facultatif)");

    await domains.fill("pas un domaine");
    await rules.getByLabel("Administrateur paroissial").check();
    await save.click();
    await expect(rules.getByText("Écrivez des domaines comme", { exact: false })).toBeVisible();
    await expect(domains, "la saisie reste après l’erreur").toHaveValue("pas un domaine");

    await domains.fill(`@${DOMAIN.toUpperCase()}`);
    await save.click();
    await expect(rules.getByRole("status")).toHaveText("Règles de connexion enregistrées.");
    expect(await settingsRows()).toEqual([{ domains: [DOMAIN], roles: ["ADMIN_PAROISSE"], disabled: false }]);
    await expect(domains).toHaveValue(DOMAIN);

    // Un encadrant déjà lié à Google hors des domaines ne doit pas être enfermé dehors.
    await db.query(
      `INSERT INTO auth_identities (id, provider, subject, "accountId", "emailAtLink", "lastUsedAt")
       SELECT gen_random_uuid(), 'google', 'test-sub-enferme', id, 'responsable@gmail.com', now() FROM accounts WHERE username = 'test-admin-paroisse'`,
    );
    await domains.fill(DOMAIN);
    await save.click();
    await expect(rules.getByRole("alert")).toContainText("déjà lié");
    expect((await settingsRows())[0].domains).toEqual([DOMAIN]);
    await db.query(`DELETE FROM auth_identities WHERE subject = 'test-sub-enferme'`);

    // Des comptes de test n'ont que leur mot de passe : l'interdire est refusé.
    await rules.getByLabel(/Refuser le mot de passe/).check();
    await save.click();
    await expect(rules.getByRole("alert")).toContainText("Invitez d’abord ces personnes");
    expect((await settingsRows())[0].disabled).toBe(false);

    // Connexion trop ancienne : ni réglage, ni invitation, ni compte créé avec une adresse Google.
    await db.query(`UPDATE sessions SET "createdAt" = now() - interval '16 minutes' WHERE "accountId" = (SELECT id FROM accounts WHERE username = $1) AND "revokedAt" IS NULL`, [ADMIN]);
    await rules.getByLabel(/Refuser le mot de passe/).uncheck();
    await domains.fill("autre.org");
    await save.click();
    await expect(rules.getByRole("alert")).toContainText("Reconnectez-vous d’abord");
    await expect(rules.getByRole("link", { name: "Se reconnecter" })).toHaveAttribute("href", "/login?next=/admin/acces");
    expect((await settingsRows())[0].domains).toEqual([DOMAIN]);

    const invitations = async () => (await db.query(`SELECT count(*)::int AS n FROM account_invitations`)).rows[0].n;
    const before = await invitations();
    const row = page.getByRole("region", { name: "Connexion avec Google" }).getByRole("listitem").filter({ hasText: "test-admin-paroisse" });
    await row.getByLabel(/^Adresse Google de/).fill("invite@exemple.ci");
    await row.getByRole("button", { name: "Créer l’invitation" }).click();
    await expect(row.getByRole("alert")).toContainText("Reconnectez-vous d’abord");
    expect(await invitations()).toBe(before);

    await page.goto(`${baseUrl}/admin/acces/nouveau`);
    await page.getByLabel("Prénom(s)").fill("Essai");
    await page.getByLabel("Nom", { exact: true }).fill("Reconnexion");
    await page.getByLabel("Date de naissance").fill("1990-01-02");
    await page.getByLabel("Sexe").selectOption("F");
    await page.getByLabel("Rôle", { exact: true }).selectOption("ADMIN_PAROISSE");
    await page.getByLabel("Lieu").selectOption({ index: 1 });
    await page.getByLabel("Adresse Google (facultatif)").fill("invite@exemple.ci");
    await page.getByRole("button", { name: "Créer le compte" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Reconnectez-vous d’abord" })).toBeVisible();
    expect((await db.query(`SELECT 1 FROM persons WHERE "lastName" = 'Reconnexion'`)).rowCount, "aucun compte créé à moitié").toBe(0);

    const size = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
    expect(size[0]).toBeLessThanOrEqual(size[1]!);
  } finally {
    await harness.close();
  }
  expect(harness.errors).toEqual([]);
});

test("politique de sécurité du contenu : un code par page, un script injecté ne s’exécute pas", async ({ page }) => {
  const blocked: string[] = [];
  page.on("console", (message) => { if (/Content Security Policy/i.test(message.text())) blocked.push(message.text()); });
  const nonces = new Set<string>();
  for (const path of ["/", "/login", "/legal/cgu", "/page-inconnue"]) {
    const response = await page.goto(`${baseUrl}${path}`);
    const policy = response!.headers()["content-security-policy"] ?? "";
    const nonce = /script-src 'self' 'nonce-([^']+)' 'strict-dynamic'/.exec(policy)?.[1];
    expect(nonce, path).toBeTruthy();
    nonces.add(nonce!);
    await page.waitForLoadState("networkidle");
  }
  expect(nonces.size).toBe(4);
  expect(blocked, "aucune de nos pages ne contredit la politique").toEqual([]);
  const injected = await page.evaluate(() => {
    const holder = document.createElement("div");
    holder.innerHTML = `<img src="x" onerror="window.injecte = true">`;
    document.body.append(holder);
    return new Promise((done) => setTimeout(() => done((window as never as { injecte?: boolean }).injecte ?? false), 1000));
  });
  expect(injected).toBe(false);
  expect(blocked.length, "le navigateur signale le script injecté").toBeGreaterThan(0);
});
