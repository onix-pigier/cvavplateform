import { randomBytes } from "node:crypto";
import pg from "pg";
import { expect as baseExpect, test, type Page } from "@playwright/test";
import { assertTestDatabaseUrl } from "../../scripts/test-db-guard";
import { expectAdminMenu, lockDirectoryForWriting, unlockDirectory } from "../support/admin-panel";
import { e2eHarness } from "../support/e2e-harness";
import { insertTestSession, TEST_SESSION_COOKIE } from "../support/test-session";

// Panel d'administration : menu de chaque rôle, recherche, doyennés et paroisses.
// Le menu de l'accès de secours est vérifié dans recovery-access.spec.ts, avec un vrai code.
const databaseUrl = process.env.TEST_DATABASE_URL;
const baseUrl = process.env.TEST_BASE_URL;
assertTestDatabaseUrl(databaseUrl);
if (!databaseUrl || !baseUrl) throw new Error("Configuration E2E de test incomplète.");

// Le serveur de test tourne en mode dev : la première visite d’une page la compile.
const expect = baseExpect.configure({ timeout: 30_000 });
const db = new pg.Client({ connectionString: databaseUrl });
const mobile = { width: 360, height: 800 };
const desktop = { width: 1280, height: 900 };

test.beforeAll(async () => db.connect());
test.afterAll(async () => db.end());

/** Ouvre un onglet connecté et ferme tout à la fin, erreurs navigateur comprises. */
async function withPanel(browser: Parameters<typeof e2eHarness>[0], username: string, viewport: typeof mobile, work: (page: Page) => Promise<void>) {
  const harness = e2eHarness(browser, baseUrl!, viewport);
  try {
    const { rows: [account] } = await db.query(`SELECT id, "sessionVersion" FROM accounts WHERE username = $1`, [username]);
    const { token } = await insertTestSession((sql, params) => db.query(sql, params), account);
    const page = await harness.open();
    await page.context().addCookies([{ name: TEST_SESSION_COOKIE, value: token, url: baseUrl! }]);
    await work(page);
  } finally {
    await harness.close();
    expect.soft(harness.errors, "aucune erreur de console ni de rendu attendue").toEqual([]);
  }
}

async function open(page: Page, path: string) {
  const response = await page.goto(`${baseUrl}${path}`);
  expect(response?.status(), path).toBe(200);
  await page.waitForLoadState("networkidle");
}

/** Blocs repliés compris : ni débordement, ni « chef » (hors nom et matricule du compte de test). */
async function expectCleanPage(page: Page, viewports = [mobile, desktop]) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const path = new URL(page.url()).pathname;
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    const seen = await page.evaluate(() => {
      const overflow = () => document.documentElement.scrollWidth - document.documentElement.clientWidth;
      const folded = [...document.querySelectorAll<HTMLDetailsElement>("details:not([open])")];
      const closed = overflow();
      for (const item of folded) item.open = true;
      const result = { closed, opened: overflow(), text: document.body.innerText };
      for (const item of folded) item.open = false;
      return result;
    });
    const step = `${path} à ${viewport.width} px`;
    expect.soft(Math.max(seen.closed, seen.opened), `débordement horizontal : ${step}`).toBeLessThanOrEqual(0);
    const text = seen.text.replaceAll("Chef Équipe", "").replaceAll("test-chef-equipe", "");
    expect.soft(text.match(/.*(\bchefs?\b|responsables? d[’']équipe).*/gi), `vocabulaire interdit : ${step}`).toBeNull();
  }
}

const menus: Record<string, string[]> = {
  "test-super-admin": ["Accueil", "Pré-inscriptions", "Attestations et cérémonies", "Activités et appel", "Membres", "Doyennés et paroisses", "Comptes et accès", "Mots de passe oubliés", "Statistiques", "Journal des actions"],
  "test-admin-doyenne": ["Accueil", "Pré-inscriptions", "Attestations et cérémonies", "Activités et appel", "Membres", "Doyennés et paroisses", "Comptes et accès", "Statistiques"],
  "test-admin-paroisse": ["Accueil", "Pré-inscriptions", "Attestations et cérémonies", "Activités et appel", "Membres", "Ma paroisse", "Comptes et accès", "Mots de passe oubliés", "Statistiques"],
  "test-chef-equipe": ["Accueil", "Activités et appel", "Mes membres", "Pré-inscriptions", "Attestations et cérémonies"],
};
/** Pages de travail ouvertes depuis celles du menu. */
const doyenneId = "doyenne-doyenne-mgr-alphonse-kirmann";
const parishPage = "/admin/organisation/paroisses/paroisse-doyenne-mgr-alphonse-kirmann-cathedrale-christ-roi";
const otherPages: Record<string, string[]> = {
  "test-super-admin": ["/admin/personnes/nouvelle", "/admin/acces/nouveau", `/admin/organisation/doyennes/${doyenneId}`, parishPage, "/admin/organisation?ajout=paroisse"],
  "test-admin-doyenne": ["/admin/personnes/nouvelle", "/admin/acces/nouveau", "/admin/demandes/nouvelle", `/admin/organisation/doyennes/${doyenneId}`, parishPage],
  "test-admin-paroisse": ["/admin/personnes/nouvelle", "/admin/acces/nouveau", "/admin/demandes/nouvelle", parishPage],
  "test-chef-equipe": ["/admin/demandes/nouvelle"],
};

for (const [username, labels] of Object.entries(menus)) {
  test(`${username} : son menu, et des pages sans débordement ni « chef »`, async ({ browser }) => {
    test.setTimeout(300_000);
    await withPanel(browser, username, mobile, async (page) => {
      await open(page, "/admin/dashboard");
      await expectAdminMenu(page, labels);
      const hrefs = await page.getByRole("navigation", { name: "Navigation d’administration" }).filter({ visible: true }).getByRole("link")
        .evaluateAll((links) => links.map((link) => link.getAttribute("href")!));
      for (const href of [...hrefs, ...otherPages[username]!]) {
        await open(page, href);
        expect(new URL(page.url()).pathname, "la page s’ouvre sans renvoi ailleurs").toBe(href.split("?")[0]);
        await expectCleanPage(page);
      }
    });
  });
}

test("seul le diocèse voit les boutons d’ajout et de correction", async ({ browser }) => {
  test.setTimeout(180_000);
  const { rows: [parish] } = await db.query(`SELECT "scopeId" AS id FROM user_roles ur JOIN accounts a ON a.id = ur."accountId" WHERE a.username = 'test-admin-paroisse' AND ur."endDate" IS NULL`);
  for (const username of ["test-admin-doyenne", "test-admin-paroisse"]) {
    await withPanel(browser, username, mobile, async (page) => {
      // Formulaires demandés par l'adresse : ils ne s'ouvrent pas non plus.
      for (const path of ["", "?ajout=paroisse", "?ajout=doyenne", `?modifier=${parish.id}`, `/paroisses/${parish.id}`]) {
        await open(page, `/admin/organisation${path}`);
        const content = page.getByRole("main");
        await expect(content.getByRole("heading", { level: 2 }).first()).toBeVisible();
        for (const viewport of [mobile, desktop]) {
          await page.setViewportSize(viewport);
          for (const role of ["link", "button"] as const) await expect(content.getByRole(role, { name: /ajouter|corriger|enregistrer/i }), `${username} ${path}`).toHaveCount(0);
        }
      }
    });
  }
});

for (const viewport of [mobile, desktop]) {
  test(`en ${viewport.width} px, un membre trouvé depuis l’en-tête ouvre sa fiche`, async ({ browser }) => {
    test.setTimeout(180_000);
    const { rows: [member] } = await db.query(`SELECT p.id, p."firstName" || ' ' || p."lastName" AS name FROM accounts a JOIN persons p ON p.id = a."personId" WHERE a.username = 'test-target-militant'`);
    await withPanel(browser, "test-super-admin", viewport, async (page) => {
      await open(page, "/admin/dashboard");
      const search = page.getByRole("searchbox", { name: "Rechercher dans le panel" });
      await search.fill(member.name);
      await search.press("Enter");
      await page.waitForURL((url) => url.pathname === "/admin/recherche");
      await expect(search).toHaveValue(member.name);
      await expectCleanPage(page, [viewport]);
      await page.getByRole("region", { name: "Membres" }).getByRole("link", { name: member.name }).click();
      await page.waitForURL((url) => url.pathname === `/admin/personnes/${member.id}`);
      await expect(page.getByRole("heading", { level: 1, name: member.name })).toBeVisible();
      await expectCleanPage(page, [viewport]);
    });
  });

  test(`en ${viewport.width} px, le diocèse ajoute un doyenné et une paroisse, puis la rattache ailleurs`, async ({ browser }) => {
    test.setTimeout(1_200_000);
    const mark = `Qa${Array.from(randomBytes(6), (byte) => String.fromCharCode(97 + (byte % 26))).join("")}`;
    const town = `Ville ${mark}`;
    const parishName = `Saint-Étienne ${mark}`;
    const { rows: [target] } = await db.query(`SELECT id, name FROM doyennes WHERE "dioceseId" = 'diocese-daloa' AND "isActive" ORDER BY name LIMIT 1`);
    const findDeanery = async () => (await db.query(`SELECT id FROM doyennes WHERE name = $1`, [`Doyenné ${mark}`])).rows[0];
    await lockDirectoryForWriting(db);
    try {
      await withPanel(browser, "test-super-admin", viewport, async (page) => {
        try {
          // 1. Doyenné
          await open(page, "/admin/organisation");
          await page.getByRole("link", { name: "Ajouter un doyenné" }).click();
          await page.getByLabel("Nom du doyenné").fill(mark);
          await expectCleanPage(page, [viewport]);
          await page.getByRole("button", { name: "Ajouter le doyenné" }).click();
          await expect(page.getByRole("status").filter({ hasText: `Doyenné ${mark} est ajouté.` })).toBeVisible();
          const deanery = await findDeanery();
          expect(deanery, "doyenné enregistré en base").toBeTruthy();

          // 2. Paroisse de ce doyenné, dans une ville nouvelle
          await page.getByRole("link", { name: "Ajouter une paroisse", exact: true }).click();
          const form = page.getByRole("region", { name: "Ajouter une paroisse" });
          const fillParish = async (name: string) => {
            await form.getByLabel("Nom de la paroisse").fill(name);
            await form.getByLabel("Doyenné", { exact: true }).selectOption({ label: `Doyenné ${mark}` });
            await form.getByLabel("Ville ou village").selectOption({ label: "Ajouter une ville absente de la liste" });
            await form.getByLabel("Nom de la nouvelle ville").fill(town);
            await form.getByLabel("Adresse").fill("Près du marché");
          };
          await fillParish(parishName);
          await expectCleanPage(page, [viewport]);
          await form.getByRole("button", { name: "Ajouter la paroisse" }).click();
          await expect(form.getByRole("status")).toHaveText(`La paroisse ${parishName} et sa section CV-AV sont ajoutées.`);
          const readParish = async () => (await db.query(`
            SELECT p.id, p."doyenneId", p.address, v.name AS town, (SELECT json_agg(json_build_object('name', s.name, 'isActive', s."isActive")) FROM sections s WHERE s."paroisseId" = p.id) AS sections
            FROM paroisses p JOIN villes v ON v.id = p."villeId" WHERE v.name = $1`, [town])).rows;
          const added = { doyenneId: deanery.id, address: "Près du marché", town, sections: [{ name: "Section CV-AV", isActive: true }] };
          const [parish, ...others] = await readParish();
          expect(parish).toMatchObject(added);
          expect(others).toEqual([]);

          // 3. Doublon refusé : rien n'est écrit, toute la saisie reste.
          const duplicate = `saint etienne ${mark.toUpperCase()}`;
          await fillParish(duplicate);
          await form.getByRole("button", { name: "Ajouter la paroisse" }).click();
          await expect(form.getByRole("alert")).toHaveText("Une paroisse de cette ville porte déjà ce nom.");
          await expect(form.getByLabel("Nom de la paroisse")).toHaveAttribute("aria-invalid", "true");
          await expect(form.getByLabel("Nom de la paroisse")).toHaveValue(duplicate);
          await expect(form.getByLabel("Doyenné", { exact: true })).toHaveValue(deanery.id);
          await expect(form.getByLabel("Nom de la nouvelle ville")).toHaveValue(town);
          await expect(form.getByLabel("Adresse")).toHaveValue("Près du marché");
          expect(await readParish()).toHaveLength(1);

          // 4. Rattachement à un autre doyenné
          await form.getByRole("link", { name: "Annuler" }).click();
          await expect(form).toHaveCount(0);
          await page.getByLabel("Filtrer la liste").fill(mark);
          await page.getByRole("button", { name: "Filtrer" }).click();
          await page.getByRole("link", { name: parishName, exact: true }).click();
          await page.getByRole("link", { name: `Corriger ${parishName}` }).click();
          const edition = page.getByRole("region", { name: `Corriger la paroisse ${parishName}` });
          await edition.getByLabel("Doyenné", { exact: true }).selectOption(target.id);
          await edition.getByRole("button", { name: "Enregistrer la paroisse" }).click();
          await expect(edition.getByRole("status")).toHaveText(`La paroisse ${parishName} est à jour.`);
          expect(await readParish(), "seul le doyenné change").toEqual([{ ...parish, doyenneId: target.id }]);

          // 5. Annuaire public : sous son nouveau doyenné
          await open(page, `/paroisses?doyenneId=${encodeURIComponent(target.id)}`);
          await page.getByRole("main").getByRole("link", { name: parishName }).click();
          await page.waitForURL((url) => url.pathname === `/paroisses/${parish.id}`);
          await expect(page.getByRole("heading", { level: 1 })).toContainText(parishName);
        } finally {
          // Seule une écriture réussie vide le cache de l'annuaire : sans elle,
          // ces lieux y resteraient cinq minutes après leur suppression en base.
          const deanery = await findDeanery();
          if (deanery) {
            await open(page, `/admin/organisation?modifier=${deanery.id}`);
            await page.getByRole("button", { name: "Enregistrer le nom" }).click();
            await expect(page.getByRole("status").filter({ hasText: `Doyenné ${mark} est à jour.` })).toBeVisible();
          }
        }
      });
    } finally {
      const { rows } = await db.query(`SELECT id FROM paroisses WHERE name ILIKE $1 UNION SELECT id FROM doyennes WHERE name ILIKE $1`, [`%${mark}%`]);
      const ids = rows.map((row) => row.id);
      await db.query(`DELETE FROM audit_logs WHERE "entityType" IN ('PARISH', 'DEANERY') AND "entityId" = ANY($1)`, [ids]);
      await db.query(`DELETE FROM sections WHERE "paroisseId" = ANY($1)`, [ids]);
      await db.query(`DELETE FROM paroisses WHERE id = ANY($1)`, [ids]);
      await db.query(`DELETE FROM doyennes WHERE id = ANY($1)`, [ids]);
      await db.query(`DELETE FROM villes WHERE name = $1`, [town]);
      await unlockDirectory(db);
    }
  });
}
