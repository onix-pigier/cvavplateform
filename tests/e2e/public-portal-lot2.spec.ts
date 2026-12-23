import { randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import { expect as baseExpect, test, type Page, type Route } from "@playwright/test";
import { assertTestDatabaseUrl } from "../../scripts/test-db-guard";
import { lockDirectoryForReading } from "../support/admin-panel";
import { e2eHarness } from "../support/e2e-harness";

// Lot 2 de la refonte du portail public : fiches doyenné et paroisse,
// pré-inscription et contact. La base de test sert d'oracle et de fixture.
const databaseUrl = process.env.TEST_DATABASE_URL;
const baseUrl = process.env.TEST_BASE_URL;
assertTestDatabaseUrl(databaseUrl);
if (!databaseUrl || !baseUrl) throw new Error("Configuration E2E de test incomplète.");

const expect = baseExpect.configure({ timeout: 30_000 });
test.setTimeout(180_000);
const db = new pg.Client({ connectionString: databaseUrl });
const shots = "test-results/public-portal-lot2";
const mobile = { width: 360, height: 800 };
const desktop = { width: 1440, height: 900 };
type Harness = ReturnType<typeof e2eHarness>;

const cathedrale = "paroisse-doyenne-mgr-alphonse-kirmann-cathedrale-christ-roi";
const meynier = "doyenne-doyenne-pere-jean-meynier";
// Données créées, supprimées en fin de fichier.
const created = { leadershipIds: [] as string[], requestIds: [] as string[], references: [] as string[] };

test.beforeAll(async () => {
  await db.connect();
  await lockDirectoryForReading(db);
});
test.afterAll(async () => {
  await db.query(`DELETE FROM team_leaderships WHERE id = ANY($1)`, [created.leadershipIds]);
  await db.query(`DELETE FROM audit_logs WHERE "entityId" = ANY($1)`, [created.requestIds]);
  await db.query(`DELETE FROM notifications WHERE message LIKE ANY($1)`, [created.references.map((reference) => `%${reference}%`)]);
  await db.query(`DELETE FROM pre_registrations WHERE id = ANY($1)`, [created.requestIds]);
  await db.end();
});

async function closeHarness(harness: Harness) {
  await harness.close();
  if (harness.errors.length) console.log(`Erreurs navigateur (${test.info().title}) :\n${harness.errors.join("\n")}`);
  expect.soft(harness.errors, "aucune erreur de console ni de rendu attendue").toEqual([]);
  expect.soft(harness.googleFontRequests, "aucune requête vers Google Fonts").toEqual([]);
}

async function expectNoHorizontalOverflow(page: Page, step: string) {
  const size = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, page: document.documentElement.scrollWidth }));
  expect.soft(size.page, `débordement horizontal (${step}) : ${JSON.stringify(size)}`).toBeLessThanOrEqual(size.viewport);
}

// Chargement complet : défile jusqu'en bas pour déclencher les images différées.
async function visitAndScroll(page: Page, path: string) {
  const response = await page.goto(`${baseUrl}${path}`);
  expect(response?.status(), `${path} doit répondre 200`).toBe(200);
  await page.waitForLoadState("load");
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y <= height; y += 600) await page.evaluate((top) => window.scrollTo(0, top), y);
  await page.waitForLoadState("networkidle");
}

function newPhone() {
  return `+225 07${Array.from(randomBytes(8), (byte) => String(byte % 10)).join("")}`;
}

test.describe("fiches à 360 px", () => {
  test("aucune requête de portrait, aucune réponse en erreur, aucun débordement sur toutes les fiches", async ({ browser }) => {
    test.setTimeout(600_000);
    // Fixture : un responsable actif sur l'équipe de la cathédrale, pour afficher la liste des responsables.
    const { rows: [team] } = await db.query(`SELECT t.id, (SELECT max("pastoralYear") FROM team_leaderships) AS year FROM teams t JOIN sections s ON s.id = t."sectionId" WHERE s."paroisseId" = $1 AND t."isActive" LIMIT 1`, [cathedrale]);
    const { rows: [person] } = await db.query(`SELECT id, "firstName", "lastName" FROM persons WHERE status = 'ACTIVE' ORDER BY "createdAt" LIMIT 1`);
    expect(team, "la cathédrale a une équipe active dans la base de test").toBeTruthy();
    const leadershipId = randomUUID();
    await db.query(`INSERT INTO team_leaderships (id, "teamId", "personId", role, "pastoralYear", "updatedAt") VALUES ($1, $2, $3, 'LEADER', $4, now())`, [leadershipId, team.id, person.id, team.year ?? "2026-2027"]);
    created.leadershipIds.push(leadershipId);

    const { rows: doyennes } = await db.query(`SELECT id FROM doyennes WHERE "dioceseId" = 'diocese-daloa' AND "isActive"`);
    const { rows: parishes } = await db.query(`SELECT p.id FROM paroisses p JOIN doyennes d ON d.id = p."doyenneId" WHERE p."isActive" AND d."isActive" AND d."dioceseId" = 'diocese-daloa'`);
    const harness = e2eHarness(browser, baseUrl, mobile);
    try {
      const page = await harness.open();
      const portraits: string[] = [];
      const failures: string[] = [];
      page.on("request", (request) => { if (decodeURIComponent(request.url()).includes("/assets/public/responsables/")) portraits.push(request.url()); });
      page.on("response", (response) => { if (response.status() >= 400) failures.push(`${response.status()} ${decodeURIComponent(response.url().replace(baseUrl, ""))}`); });

      await visitAndScroll(page, `/paroisses/${cathedrale}`);
      await expect(page.getByRole("list", { name: /Responsables de l’équipe/ }).getByText(`${person.firstName} ${person.lastName}`)).toBeVisible();
      await page.screenshot({ path: `${shots}/mobile-fiche-cathedrale.png`, fullPage: true });

      for (const { id } of [...doyennes.map((row) => ({ id: `/doyennes/${encodeURIComponent(row.id)}` })), ...parishes.map((row) => ({ id: `/paroisses/${encodeURIComponent(row.id)}` }))]) {
        await visitAndScroll(page, id);
        await expect(page.locator("h1")).toHaveCount(1);
        await expectNoHorizontalOverflow(page, id);
      }
      await visitAndScroll(page, `/doyennes/${meynier}`);
      await page.screenshot({ path: `${shots}/mobile-fiche-doyenne.png`, fullPage: true });
      expect(portraits, "aucune requête vers /assets/public/responsables/").toEqual([]);
      expect(failures, "aucune réponse 4xx/5xx sur les fiches").toEqual([]);
    } finally {
      await closeHarness(harness);
    }
  });

  for (const viewport of [mobile, desktop]) {
    test(`fiche doyenné en ${viewport.width} px : l'ordre du focus des tuiles de paroisse suit l'ordre visuel`, async ({ browser }) => {
      const harness = e2eHarness(browser, baseUrl, viewport);
      try {
        const page = await harness.open();
        await visitAndScroll(page, `/doyennes/${meynier}`);
        const tiles = page.getByRole("region", { name: "Les paroisses du doyenné." }).locator('a[href^="/paroisses/"]');
        const total = await tiles.count();
        expect(total).toBeGreaterThan(2);
        const visual = await tiles.evaluateAll((nodes) => nodes
          .map((node) => { const box = node.getBoundingClientRect(); return { href: node.getAttribute("href")!, top: Math.round(box.top + window.scrollY), left: Math.round(box.left) }; })
          .sort((a, b) => a.top - b.top || a.left - b.left)
          .map((tile) => tile.href));
        await page.getByRole("link", { name: /Filtrer l’annuaire/ }).focus();
        const tabbed: string[] = [];
        for (let index = 0; index < 40 && tabbed.length < total; index += 1) {
          await page.keyboard.press("Tab");
          const href = await page.evaluate(() => document.activeElement?.closest('[aria-labelledby="paroisses-titre"] a[href^="/paroisses/"]')?.getAttribute("href") ?? null);
          if (href && !tabbed.includes(href)) tabbed.push(href);
        }
        expect(tabbed, "ordre de tabulation = ordre visuel (haut puis gauche)").toEqual(visual);
        const outline = await page.evaluate(() => { const style = getComputedStyle(document.activeElement!); return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) }; });
        expect(outline.style !== "none" && outline.width >= 2, `contour de focus de la tuile : ${JSON.stringify(outline)}`).toBe(true);
      } finally {
        await closeHarness(harness);
      }
    });
  }
});

test.describe("pré-inscription", () => {
  async function fillValid(page: Page, phone = newPhone()) {
    const letters = Array.from(randomBytes(6), (byte) => String.fromCharCode(97 + (byte % 26))).join("");
    await page.getByLabel("Prénom(s) *").fill(`Qa${letters}`);
    await page.getByLabel("Nom *").fill(`Lot${letters.slice(0, 3)}`);
    await page.getByLabel("Date de naissance *").fill("2001-03-14");
    await page.getByLabel("Sexe *").selectOption("F");
    await page.getByLabel("Téléphone de contact *").fill(phone);
    // Le doyenné d'abord : la paroisse reste désactivée tant qu'il n'est pas choisi.
    const { rows: [parish] } = await db.query(`SELECT "doyenneId" FROM paroisses WHERE id = $1`, [cathedrale]);
    await page.getByLabel("Doyenné *", { exact: true }).selectOption(parish.doyenneId);
    await page.getByLabel("Paroisse souhaitée *").selectOption(cathedrale);
    await page.getByLabel(/Je confirme l’exactitude/).check();
    return { firstName: `Qa${letters}`, phone };
  }
  const summary = (page: Page) => page.getByRole("alert").filter({ hasText: "La demande n’a pas été envoyée" });

  test("erreurs reliées à leur champ, et le lien du récapitulatif amène le focus sur le champ", async ({ browser }) => {
    const harness = e2eHarness(browser, baseUrl, mobile);
    try {
      const page = await harness.open();
      await page.goto(`${baseUrl}/pre-inscription`);
      await fillValid(page);
      // Valeurs acceptées par le navigateur mais refusées par le serveur.
      await page.getByLabel("Prénom(s) *").fill("A");
      await page.getByLabel("Téléphone de contact *").fill("12");
      await page.getByRole("button", { name: "Envoyer la demande" }).click();
      await expect(summary(page)).toBeVisible();
      await expectNoHorizontalOverflow(page, "pré-inscription en erreur");
      await page.screenshot({ path: `${shots}/mobile-preinscription-erreurs.png`, fullPage: true });

      for (const [id, label] of [["firstName", "Prénom(s) *"], ["phone", "Téléphone de contact *"]] as const) {
        const input = page.getByLabel(label);
        await expect(input).toHaveAttribute("aria-invalid", "true");
        await expect(input).toHaveAttribute("aria-describedby", `${id}-error`);
        await expect(page.locator(`#${id}-error`)).toHaveText(/\S.*\.$/);
        // Le nom accessible de la description est bien celui du message d'erreur.
        await expect(input).toHaveAccessibleDescription(await page.locator(`#${id}-error`).innerText());
      }
      await expect(page.getByLabel("Nom *")).not.toHaveAttribute("aria-invalid", "true");

      const links = summary(page).getByRole("link");
      expect(await links.count()).toBe(2);
      for (const href of await links.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href")!))) {
        expect(await page.evaluate((target) => document.getElementById(target.slice(1)) !== null, href), `cible du lien ${href}`).toBe(true);
      }
      await summary(page).getByRole("link", { name: /^Téléphone de contact/ }).click();
      await expect(page.getByLabel("Téléphone de contact *")).toBeFocused();
      await summary(page).getByRole("link", { name: /^Prénom/ }).click();
      await expect(page.getByLabel("Prénom(s) *")).toBeFocused();
      // Les autres saisies sont conservées après le refus du serveur.
      expect.soft(await page.getByLabel("Nom *").inputValue(), "le nom saisi est conservé après une erreur").not.toBe("");
    } finally {
      await closeHarness(harness);
    }
  });

  test("la confirmation non cochée est signalée et son lien mène à la case", async ({ browser }) => {
    const harness = e2eHarness(browser, baseUrl, mobile);
    try {
      const page = await harness.open();
      await page.goto(`${baseUrl}/pre-inscription`);
      await fillValid(page);
      // Simule un navigateur sans validation native : seule la validation serveur répond.
      const consent = page.getByLabel(/Je confirme l’exactitude/);
      await consent.uncheck();
      await consent.evaluate((node) => node.removeAttribute("required"));
      await page.getByRole("button", { name: "Envoyer la demande" }).click();
      await expect(summary(page)).toBeVisible();
      await expect(consent).toHaveAttribute("aria-invalid", "true");
      await expect(consent).toHaveAccessibleDescription(/Cochez la case de confirmation/);
      const link = summary(page).getByRole("link", { name: /^Confirmation/ });
      const href = (await link.getAttribute("href"))!;
      expect(await page.evaluate((target) => document.getElementById(target.slice(1)) !== null, href), `cible du lien ${href}`).toBe(true);
      await link.click();
      await expect(consent).toBeFocused();
    } finally {
      await closeHarness(harness);
    }
  });

  test("état d'envoi (bouton occupé) puis carte de succès avec la référence", async ({ browser }) => {
    const harness = e2eHarness(browser, baseUrl, mobile);
    try {
      const page = await harness.open();
      await page.goto(`${baseUrl}/pre-inscription`);
      const identity = await fillValid(page);
      // Retient l'action serveur pour observer l'état d'envoi, puis la laisse passer vers la base de test.
      let release!: () => void;
      const held = new Promise<void>((resolve) => { release = resolve; });
      await page.route((url) => url.pathname === "/pre-inscription", async (route: Route) => {
        if (route.request().method() !== "POST") return route.continue();
        await held;
        return route.continue();
      });
      await page.getByRole("button", { name: "Envoyer la demande" }).click();
      const busy = page.getByRole("button", { name: "Transmission…" });
      await expect(busy).toBeDisabled();
      await expect(page.locator("form[aria-busy='true']")).toHaveCount(1);
      await page.screenshot({ path: `${shots}/mobile-preinscription-envoi.png` });
      release();
      const confirmation = page.getByRole("status").filter({ hasText: "Merci. Votre demande est enregistrée." });
      await expect(confirmation).toBeVisible();
      const reference = (await confirmation.locator("strong.font-mono").innerText()).trim();
      expect(reference).toMatch(/^PR-\d{4}-[0-9A-F]{8}$/);
      const { rows: [request] } = await db.query(`SELECT id, "firstName", phone FROM pre_registrations WHERE "referenceCode" = $1`, [reference]);
      expect(request, "la demande est enregistrée en base de test").toBeTruthy();
      created.requestIds.push(request.id);
      created.references.push(reference);
      expect(request.firstName).toBe(identity.firstName);
      await expect(confirmation.getByRole("link", { name: /Retour au portail/ })).toBeVisible();
      await expectNoHorizontalOverflow(page, "pré-inscription envoyée");
      await page.screenshot({ path: `${shots}/mobile-preinscription-succes.png`, fullPage: true });
    } finally {
      await closeHarness(harness);
    }
  });
});

test.describe("contact", () => {
  async function openContact(page: Page) {
    await page.goto(`${baseUrl}/#contact`);
    const refuse = page.getByRole("button", { name: "Refuser l’optionnel" });
    if (await refuse.isVisible()) await refuse.click();
    // Le pied de page a aussi un champ « E-mail » (lettre d'information) : on reste dans la section contact.
    const contact = page.locator("#contact");
    await contact.getByLabel("Nom et prénom").fill("Qa Contact");
    await contact.getByLabel("E-mail").fill("qa.contact@example.test");
    await contact.getByLabel("Votre message").fill("Message de test simulé, jamais transmis.");
    await contact.getByLabel(/J’accepte que le diocèse/).check();
  }
  const sent: string[] = [];

  test("attente puis succès : le formulaire est vidé et le succès annoncé", async ({ browser }) => {
    const harness = e2eHarness(browser, baseUrl, mobile);
    try {
      const page = await harness.open();
      let release!: () => void;
      const held = new Promise<void>((resolve) => { release = resolve; });
      await page.route("**/api/public/contact", async (route) => {
        sent.push(route.request().postData() ?? "");
        await held;
        return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
      });
      await openContact(page);
      await page.getByRole("button", { name: "Envoyer le message" }).click();
      const busy = page.getByRole("button", { name: "Envoi en cours…" });
      await expect(busy).toBeDisabled();
      await expect(page.locator("form[aria-busy='true']")).toHaveCount(1);
      release();
      await expect(page.getByRole("status").filter({ hasText: "Votre message a bien été transmis" })).toBeVisible();
      await expect(page.getByLabel("Nom et prénom")).toHaveValue("");
      await expect(page.getByRole("button", { name: "Envoyer le message" })).toBeEnabled();
      expect(JSON.parse(sent.at(-1)!)).toMatchObject({ fullName: "Qa Contact", consent: true });
      await expectNoHorizontalOverflow(page, "contact envoyé");
      await page.locator("#contact").screenshot({ path: `${shots}/mobile-contact-succes.png` });
    } finally {
      await closeHarness(harness);
    }
  });

  for (const failure of ["500", "réseau"] as const) {
    test(`erreur ${failure} : message d'erreur et saisie conservée`, async ({ browser }) => {
      const harness = e2eHarness(browser, baseUrl, mobile);
      try {
        const page = await harness.open();
        await page.route("**/api/public/contact", (route) => failure === "500"
          ? route.fulfill({ status: 500, contentType: "application/json", body: "{}" })
          : route.abort("internetdisconnected"));
        await openContact(page);
        await page.getByRole("button", { name: "Envoyer le message" }).click();
        await expect(page.getByRole("alert").filter({ hasText: "Votre message n’a pas pu être transmis" })).toBeVisible();
        await expect(page.getByLabel("Nom et prénom")).toHaveValue("Qa Contact");
        await expect(page.getByLabel("Votre message")).toHaveValue("Message de test simulé, jamais transmis.");
        await expect(page.getByRole("button", { name: "Envoyer le message" })).toBeEnabled();
        await page.locator("#contact").screenshot({ path: `${shots}/mobile-contact-erreur-${failure}.png` });
      } finally {
        // Une requête interrompue est relevée par la console du navigateur : seule l'erreur simulée est tolérée.
        if (failure === "réseau") harness.errors.splice(0, harness.errors.length, ...harness.errors.filter((error) => !/net::ERR_INTERNET_DISCONNECTED/.test(error)));
        if (failure === "500") harness.errors.splice(0, harness.errors.length, ...harness.errors.filter((error) => !/status of 500/.test(error)));
        await closeHarness(harness);
      }
    });
  }
});
