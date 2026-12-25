import pg from "pg";
import { expect as baseExpect, test, type Page } from "@playwright/test";
import { assertTestDatabaseUrl } from "../../scripts/test-db-guard";
import { lockDirectoryForReading } from "../support/admin-panel";
import { e2eHarness } from "../support/e2e-harness";

// Refonte du portail public : accueil « / » et annuaire « /paroisses ».
// Lecture seule : la base de test sert d'oracle (doyennés, paroisses, villes).
const databaseUrl = process.env.TEST_DATABASE_URL;
const baseUrl = process.env.TEST_BASE_URL;
assertTestDatabaseUrl(databaseUrl);
if (!databaseUrl || !baseUrl) throw new Error("Configuration E2E de test incomplète.");

// Le serveur de test tourne en mode dev : la première visite d'une page la compile.
const expect = baseExpect.configure({ timeout: 30_000 });
test.setTimeout(180_000);
const db = new pg.Client({ connectionString: databaseUrl });
const shots = "test-results/public-portal";
const mobile = { width: 360, height: 800 };
const desktop = { width: 1440, height: 900 };
type Harness = ReturnType<typeof e2eHarness>;
type Row = { doyenneId: string; doyenne: string; parishId: string; parish: string; ville: string };

let rows: Row[] = [];
const doyenneIds = () => [...new Set(rows.map((row) => row.doyenneId))];
const maurice = "doyenne-doyenne-mgr-maurice-konan-kouassi";

// Oracle indépendant du code produit : minuscules, sans accents, tirets et apostrophes en espaces.
function normalize(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[\s'’-]+/g, " ").trim();
}
function expectedParishes(query: string, doyenneId?: string) {
  const needle = normalize(query);
  return rows
    .filter((row) => !doyenneId || row.doyenneId === doyenneId)
    .filter((row) => normalize(`${row.parish} ${row.ville} ${row.doyenne}`).includes(needle))
    .map((row) => row.parish)
    .sort();
}
const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? "s" : ""}`;

test.beforeAll(async () => {
  await db.connect();
  await lockDirectoryForReading(db);
  const result = await db.query(`
    SELECT d.id AS "doyenneId", d.name AS doyenne, p.id AS "parishId", p.name AS parish, v.name AS ville
    FROM doyennes d
    JOIN paroisses p ON p."doyenneId" = d.id AND p."isActive"
    JOIN villes v ON v.id = p."villeId"
    WHERE d."dioceseId" = 'diocese-daloa' AND d."isActive"`);
  rows = result.rows;
  expect(rows.length, "la base de test doit contenir l'annuaire").toBeGreaterThan(0);
});
test.afterAll(async () => db.end());

async function closeHarness(harness: Harness) {
  await harness.close();
  if (harness.errors.length) console.log(`Erreurs navigateur (${test.info().title}) :\n${harness.errors.join("\n")}`);
  expect.soft(harness.errors, "aucune erreur de console ni de rendu attendue").toEqual([]);
  expect.soft(harness.googleFontRequests, "aucune requête vers Google Fonts").toEqual([]);
}

// Image, quel que soit le type déclaré par Chrome (le logo sert aussi d'icône,
// demandée en « other ») : fichier image ou passage par l'optimiseur de Next.
function isImageRequest(request: { resourceType(): string; url(): string }) {
  if (request.resourceType() === "image") return true;
  const { pathname } = new URL(request.url());
  return pathname === "/_next/image" || /\.(?:png|jpe?g|webp|avif|gif|svg|ico)$/i.test(pathname);
}

// Requêtes en cours par onglet : « networkidle » de Playwright ne dit pas laquelle bloque.
const pendingByPage = new WeakMap<Page, Map<object, string>>();
function track(page: Page) {
  if (pendingByPage.has(page)) return pendingByPage.get(page)!;
  const pending = new Map<object, string>();
  pendingByPage.set(page, pending);
  // Les images sont exclues : Chrome met en attente les images en chargement
  // différé sous la ligne de flottaison sans jamais terminer leur requête
  // (logo du pied de page, portraits du bento). Les couvertures sont vérifiées à part.
  page.on("request", (request) => { if (!isImageRequest(request)) pending.set(request, `${request.method()} ${request.url().replace(baseUrl!, "")}`); });
  page.on("requestfinished", (request) => pending.delete(request));
  page.on("requestfailed", (request) => pending.delete(request));
  return pending;
}

// Attend 500 ms sans requête en cours ; au-delà de 20 s, relève les requêtes pendantes sans bloquer le test.
async function settle(page: Page, step: string) {
  const pending = track(page);
  const deadline = Date.now() + 20_000;
  let quietSince = Date.now();
  while (Date.now() < deadline) {
    if (pending.size > 0) quietSince = Date.now();
    else if (Date.now() - quietSince >= 500) return;
    await page.waitForTimeout(100);
  }
  expect.soft([...pending.values()], `requêtes jamais terminées (${step})`).toEqual([]);
}

async function visit(page: Page, path: string) {
  track(page);
  const response = await page.goto(`${baseUrl}${path}`);
  expect(response?.status(), `${path} doit répondre 200`).toBe(200);
  await settle(page, path);
}

async function expectNoHorizontalOverflow(page: Page, step: string) {
  const size = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, page: document.documentElement.scrollWidth }));
  expect.soft(size.page, `débordement horizontal (${step}) : ${JSON.stringify(size)}`).toBeLessThanOrEqual(size.viewport);
}

// Défile jusqu'en bas par paliers pour déclencher le chargement différé des images.
async function scrollThrough(page: Page) {
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  const step = await page.evaluate(() => window.innerHeight * 0.8);
  for (let y = 0; y <= height; y += step) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await settle(page, `défilement ${Math.round(y)}`);
  }
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await settle(page, "bas de page");
}

const ageRanges = [/\d+\s*(?:à|-|–|—)\s*\d+\s*ans\b/i, /dès\s+\d+\s*ans\b/i, /\b\d{1,2}\s*ans\b/i];
async function expectNoAgeRange(page: Page, step: string) {
  const text = await page.evaluate(() => document.body.innerText + " " + document.body.textContent);
  for (const pattern of ageRanges) expect.soft(text.match(pattern)?.[0] ?? null, `âge affiché publiquement (${step}) : ${pattern}`).toBeNull();
}

function listedParishes(page: Page) {
  return page.locator('#liste a[href^="/paroisses/"] > span:first-child');
}

async function expectList(page: Page, query: string, doyenneId?: string) {
  // Après un clic, l'écran d'attente précède la liste.
  await expect(page.locator("#liste")).toBeVisible({ timeout: 30_000 });
  const expected = expectedParishes(query, doyenneId);
  const listed = await listedParishes(page).allInnerTexts();
  expect(listed.map((name) => name.trim()).sort(), `liste pour « ${query} »${doyenneId ? ` (${doyenneId})` : ""}`).toEqual(expected);
  return expected;
}

test.describe("accueil", () => {
  for (const [device, viewport] of [["mobile", mobile], ["desktop", desktop]] as const) {
    test(`/ en ${viewport.width} px : un seul h1, pas de débordement, aucun âge, totaux de la base`, async ({ browser }) => {
      const harness = e2eHarness(browser, baseUrl, viewport);
      try {
        const page = await harness.open();
        await visit(page, "/");
        await expect(page.locator("h1")).toHaveCount(1);
        await expectNoHorizontalOverflow(page, `accueil ${device}`);
        await expectNoAgeRange(page, `accueil ${device}`);
        const totals = `${plural(doyenneIds().length, "doyenné")} · ${plural(rows.length, "paroisse")}`;
        await expect(page.locator("#territoire").getByText(totals, { exact: true })).toBeVisible();
        for (const id of doyenneIds()) await expect(page.locator(`a[data-tile="${id}"]`)).toHaveCount(1);
        await scrollThrough(page);
        await expectNoHorizontalOverflow(page, `accueil ${device} après défilement`);
        await page.screenshot({ path: `${shots}/${device}-accueil.png`, fullPage: true });
      } finally {
        await closeHarness(harness);
      }
    });
  }

  test("/paroisses en 360 et 1440 px : un seul h1, pas de débordement, aucun âge", async ({ browser }) => {
    for (const viewport of [mobile, desktop]) {
      const harness = e2eHarness(browser, baseUrl, viewport);
      try {
        const page = await harness.open();
        await visit(page, "/paroisses");
        await expect(page.locator("h1")).toHaveCount(1);
        await expectNoHorizontalOverflow(page, `annuaire ${viewport.width}`);
        await expectNoAgeRange(page, `annuaire ${viewport.width}`);
        await expect(page.getByText(`${plural(rows.length, "paroisse")} dans ${plural(doyenneIds().length, "doyenné")}`)).toBeVisible();
        await expectList(page, "");
        await page.screenshot({ path: `${shots}/${viewport.width}-annuaire.png`, fullPage: true });
      } finally {
        await closeHarness(harness);
      }
    }
  });
});

test.describe("recherche", () => {
  test("la recherche de l'accueil « bouafle » ouvre l'annuaire filtré", async ({ browser }) => {
    const harness = e2eHarness(browser, baseUrl, mobile);
    try {
      const page = await harness.open();
      await visit(page, "/");
      await page.getByLabel("Trouver ma paroisse").fill("bouafle");
      await page.getByRole("button", { name: "Rechercher une paroisse" }).click();
      await page.waitForURL((url) => url.pathname === "/paroisses" && url.searchParams.get("q") === "bouafle");
      const expected = await expectList(page, "bouafle");
      expect(expected.length, "Bouaflé a des paroisses dans la base de test").toBeGreaterThan(0);
      await expect(page.getByRole("heading", { name: "Paroisses pour « bouafle »" })).toBeVisible();
      await expectNoHorizontalOverflow(page, "annuaire bouafle");
    } finally {
      await closeHarness(harness);
    }
  });

  for (const query of ["MISERICORDE", "saint michel", "doyenne mgr maurice"]) {
    test(`?q=${query} donne des résultats`, async ({ browser }) => {
      const harness = e2eHarness(browser, baseUrl, mobile);
      try {
        const page = await harness.open();
        await visit(page, `/paroisses?q=${encodeURIComponent(query)}`);
        const expected = await expectList(page, query);
        expect(expected.length, `« ${query} » doit trouver au moins une paroisse`).toBeGreaterThan(0);
      } finally {
        await closeHarness(harness);
      }
    });
  }

  test("?q=xyz affiche un état vide compréhensible", async ({ browser }) => {
    const harness = e2eHarness(browser, baseUrl, mobile);
    try {
      const page = await harness.open();
      await visit(page, "/paroisses?q=xyz");
      await expect(listedParishes(page)).toHaveCount(0);
      await expect(page.getByText("Aucune paroisse ne correspond.")).toBeVisible();
      await expect(page.getByText(/Essayez le nom de la ville/)).toBeVisible();
      await page.getByRole("link", { name: "Afficher tout l’annuaire" }).click();
      await page.waitForURL((url) => url.pathname === "/paroisses" && !url.search);
      await expect(listedParishes(page)).toHaveCount(rows.length);
      await page.screenshot({ path: `${shots}/mobile-annuaire-vide.png`, fullPage: false });
    } finally {
      await closeHarness(harness);
    }
  });
});

test.describe("bento", () => {
  test("le filtre en direct estompe les doyennés hors recherche et annonce le résultat", async ({ browser }) => {
    const harness = e2eHarness(browser, baseUrl, desktop);
    try {
      const page = await harness.open();
      await page.emulateMedia({ reducedMotion: "reduce" });
      await visit(page, "/paroisses");
      const input = page.getByLabel("Nom de paroisse, ville ou doyenné");
      const status = page.locator('[role="status"], [aria-live]').filter({ hasText: /doyenné/ }).first();
      for (const ville of ["Sinfra", "Daloa"]) {
        const matching = new Set(rows.filter((row) => row.ville === ville).map((row) => row.doyenneId));
        await input.fill(ville.toLowerCase());
        await expect(status).toHaveText(`${plural(matching.size, "doyenné")} pour « ${ville.toLowerCase()} »`);
        for (const id of doyenneIds()) {
          const tile = page.locator(`a[data-tile="${id}"]`);
          if (matching.has(id)) await expect(tile, `${id} reste net pour ${ville}`).not.toHaveClass(/est-estompee/);
          else await expect(tile, `${id} estompé pour ${ville}`).toHaveClass(/est-estompee/);
        }
      }
      await page.screenshot({ path: `${shots}/desktop-bento-filtre.png` });
      // Un nom de paroisse ne correspond à aucun doyenné : rien n'est estompé, la recherche est proposée.
      await input.fill("misericorde");
      await expect(status).toContainText("Aucun doyenné ne porte ce nom");
      await expect(page.locator("a[data-tile].est-estompee")).toHaveCount(0);
      await input.fill("");
      await expect(status).toHaveText(`${plural(doyenneIds().length, "doyenné")} · ${plural(rows.length, "paroisse")}`);
      await expect(page.locator("a[data-tile].est-estompee")).toHaveCount(0);
    } finally {
      await closeHarness(harness);
    }
  });

  test("après « ?q=bouafle », « Afficher toutes les paroisses » remet le bento à zéro et liste tout", async ({ browser }) => {
    const harness = e2eHarness(browser, baseUrl, mobile);
    try {
      const page = await harness.open();
      await page.emulateMedia({ reducedMotion: "reduce" });
      await visit(page, "/paroisses?q=bouafle");
      const input = page.getByLabel("Nom de paroisse, ville ou doyenné");
      await expect(input).toHaveValue("bouafle");
      await expect(page.locator("a[data-tile].est-estompee").first(), "la recherche estompe des doyennés").toBeAttached();
      await expectList(page, "bouafle");
      await page.getByRole("link", { name: "Afficher toutes les paroisses" }).click();
      await page.waitForURL((url) => url.pathname === "/paroisses" && !url.search);
      await expect(input).toHaveValue("");
      await expect(page.locator("a[data-tile].est-estompee")).toHaveCount(0);
      await expect(page.locator('[role="status"], [aria-live]').filter({ hasText: /doyenné/ }).first())
        .toHaveText(`${plural(doyenneIds().length, "doyenné")} · ${plural(rows.length, "paroisse")}`);
      await expect(listedParishes(page)).toHaveCount(rows.length);
      await expect(page.getByRole("heading", { name: "Toutes les paroisses" })).toBeVisible();
    } finally {
      await closeHarness(harness);
    }
  });

  test("à 360 px, l'ordre de tabulation des tuiles suit l'ordre visuel", async ({ browser }) => {
    const harness = e2eHarness(browser, baseUrl, mobile);
    try {
      const page = await harness.open();
      await page.emulateMedia({ reducedMotion: "reduce" });
      await visit(page, "/paroisses");
      const tiles = page.locator("a[data-tile]");
      const total = await tiles.count();
      const visual = await tiles.evaluateAll((nodes) => nodes
        .map((node) => ({ id: (node as HTMLElement).dataset.tile!, top: Math.round(node.getBoundingClientRect().top + window.scrollY), left: Math.round(node.getBoundingClientRect().left) }))
        .sort((a, b) => a.top - b.top || a.left - b.left)
        .map((tile) => tile.id));
      await page.getByLabel("Nom de paroisse, ville ou doyenné").focus();
      const tabbed: string[] = [];
      for (let index = 0; index < 80 && tabbed.length < total; index += 1) {
        await page.keyboard.press("Tab");
        const id = await page.evaluate(() => (document.activeElement as HTMLElement | null)?.closest("a[data-tile]")?.getAttribute("data-tile") ?? null);
        if (id && !tabbed.includes(id)) tabbed.push(id);
      }
      expect(tabbed, "ordre de tabulation des tuiles = ordre visuel (haut puis gauche)").toEqual(visual);
    } finally {
      await closeHarness(harness);
    }
  });
});

test.describe("fiches", () => {
  async function expectSharedChrome(page: Page) {
    await expect(page.getByRole("banner").getByRole("link", { name: "Accueil CV-AV Daloa" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Navigation principale" })).toBeVisible();
    await expect(page.getByRole("contentinfo").getByRole("navigation", { name: "Explorer le portail" })).toBeAttached();
  }

  test("« Filtrer l'annuaire » de la fiche doyenné filtre la liste ; fiches 200 avec en-tête et pied communs", async ({ browser }) => {
    const harness = e2eHarness(browser, baseUrl, mobile);
    try {
      const page = await harness.open();
      const coverRequests: string[] = [];
      page.on("request", (request) => { if (decodeURIComponent(request.url()).includes("couverture.webp")) coverRequests.push(request.url()); });
      await visit(page, `/doyennes/${maurice}`);
      await expectSharedChrome(page);
      await expect(page.locator("h1")).toHaveCount(1);
      await expectNoHorizontalOverflow(page, "fiche doyenné");
      await page.getByRole("link", { name: /Filtrer l’annuaire/ }).click();
      await page.waitForURL((url) => url.pathname === "/paroisses" && url.searchParams.get("doyenneId") === maurice);
      const expected = await expectList(page, "", maurice);
      expect(expected.length).toBeGreaterThan(0);
      await expect(page.locator("#liste section")).toHaveCount(1);
      // Le filtre se combine avec la recherche.
      await visit(page, `/paroisses?doyenneId=${maurice}&q=bouafle`);
      await expectList(page, "bouafle", maurice);

      for (const id of doyenneIds()) {
        const response = await page.request.get(`${baseUrl}/doyennes/${encodeURIComponent(id)}`);
        expect.soft(response.status(), `/doyennes/${id}`).toBe(200);
      }
      const gonate = rows.find((row) => row.ville === "Gonaté");
      expect(gonate?.doyenneId, "Saint-Jean de Gonaté est rattachée au doyenné Mgr Maurice Konan Kouassi").toBe(maurice);
      await visit(page, `/paroisses/${encodeURIComponent(gonate!.parishId)}`);
      await expectSharedChrome(page);
      await expect(page.locator("h1")).toHaveCount(1);
      await expectNoHorizontalOverflow(page, "fiche paroisse");
      await expectNoAgeRange(page, "fiche paroisse");
      // Fiches de toutes les paroisses du doyenné Mgr Maurice (certaines sans photo) : aucune couverture devinée.
      for (const row of rows.filter((item) => item.doyenneId === maurice)) await visit(page, `/paroisses/${encodeURIComponent(row.parishId)}`);
      expect(coverRequests, "aucune requête couverture.webp sur les fiches").toEqual([]);
      for (const row of rows) {
        const response = await page.request.get(`${baseUrl}/paroisses/${encodeURIComponent(row.parishId)}`);
        expect.soft(response.status(), `/paroisses/${row.parishId}`).toBe(200);
      }
    } finally {
      await closeHarness(harness);
    }
  });
});

test.describe("en-tête mobile", () => {
  test("sous 640 px, le menu <details> contient « Espace membre » et des cibles de 44 px", async ({ browser }) => {
    const harness = e2eHarness(browser, baseUrl, mobile);
    try {
      const page = await harness.open();
      await visit(page, "/");
      const header = page.getByRole("banner");
      const menu = header.locator("details");
      await expect(header.getByRole("link", { name: "Espace membre" }).filter({ visible: true })).toHaveCount(0);
      await menu.locator("summary").click();
      await expect(menu).toHaveAttribute("open", "");
      const links = menu.getByRole("link");
      await expect(menu.getByRole("link", { name: "Espace membre" })).toBeVisible();
      for (const link of await links.all()) {
        await expect(link).toBeVisible();
        const box = (await link.boundingBox())!;
        const name = (await link.innerText()).trim();
        expect.soft(box.height, `hauteur de « ${name} »`).toBeGreaterThanOrEqual(44);
        expect.soft(box.width, `largeur de « ${name} »`).toBeGreaterThanOrEqual(44);
      }
      const summaryBox = (await menu.locator("summary").boundingBox())!;
      expect.soft(summaryBox.height, "hauteur du bouton Menu").toBeGreaterThanOrEqual(44);
      await expectNoHorizontalOverflow(page, "menu ouvert");
      await page.screenshot({ path: `${shots}/mobile-menu.png` });
      await menu.getByRole("link", { name: "Paroisses" }).click();
      await page.waitForURL((url) => url.pathname === "/paroisses");
    } finally {
      await closeHarness(harness);
    }
  });
});

test.describe("mouvement", () => {
  const piste = ".defile-piste";
  const animation = (page: Page) => page.locator(piste).evaluate((node) => {
    const style = getComputedStyle(node);
    return { name: style.animationName, state: style.animationPlayState };
  });

  test("mouvement réduit : la bande ne défile pas et les tuiles sont visibles", async ({ browser }) => {
    const harness = e2eHarness(browser, baseUrl, mobile);
    try {
      const page = await harness.open();
      await page.emulateMedia({ reducedMotion: "reduce" });
      await visit(page, "/");
      await expect(page.locator(piste)).toHaveCount(1);
      const { name, state } = await animation(page);
      expect(name === "none" || state === "paused", `bande animée en mouvement réduit : ${name} / ${state}`).toBe(true);
      await expect(page.locator('.defile-liste[aria-hidden="true"]'), "la copie de la bande est masquée").toBeHidden();
      for (const tile of await page.locator("[data-tile]").all()) {
        await tile.scrollIntoViewIfNeeded();
        await expect(tile).toBeVisible();
        await expect(tile).toHaveCSS("opacity", "1");
      }
      await expectNoHorizontalOverflow(page, "mouvement réduit");
    } finally {
      await closeHarness(harness);
    }
  });

  test("mouvement normal : la bande défile, et toutes les tuiles finissent visibles après défilement", async ({ browser }) => {
    const harness = e2eHarness(browser, baseUrl, desktop);
    try {
      const page = await harness.open();
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await visit(page, "/");
      expect((await animation(page)).name).toBe("portail-defile");
      await scrollThrough(page);
      for (const tile of await page.locator("[data-tile]").all()) {
        await tile.scrollIntoViewIfNeeded();
        await expect(tile, `${await tile.getAttribute("data-tile")} révélée`).toHaveCSS("opacity", "1");
      }
    } finally {
      await closeHarness(harness);
    }
  });
});

test.describe("clavier", () => {
  async function tabUntil(page: Page, selector: string, max = 60) {
    for (let index = 0; index < max; index += 1) {
      await page.keyboard.press("Tab");
      if (await page.evaluate((target) => document.activeElement?.matches(target) ?? false, selector)) return true;
    }
    return false;
  }
  const outline = (page: Page) => page.evaluate(() => {
    const style = getComputedStyle(document.activeElement!);
    return { style: style.outlineStyle, width: parseFloat(style.outlineWidth), focusVisible: document.activeElement!.matches(":focus-visible") };
  });

  test("focus visible sur une tuile du bento ; la bande se met en pause au focus", async ({ browser }) => {
    const harness = e2eHarness(browser, baseUrl, desktop);
    try {
      const page = await harness.open();
      await visit(page, "/");
      const running = await page.locator(".defile-piste").evaluate((node) => getComputedStyle(node).animationPlayState);
      expect(running).toBe("running");
      expect(await tabUntil(page, "section.defile"), "la bande est atteignable au clavier").toBe(true);
      expect(await page.locator(".defile-piste").evaluate((node) => getComputedStyle(node).animationPlayState)).toBe("paused");
      const ticker = await outline(page);
      expect.soft(ticker.focusVisible && ticker.style !== "none" && ticker.width >= 2, `contour de la bande : ${JSON.stringify(ticker)}`).toBe(true);

      expect(await tabUntil(page, "a[data-tile]"), "une tuile du bento est atteignable au clavier").toBe(true);
      await page.evaluate(() => document.activeElement!.scrollIntoView({ block: "center" }));
      const tile = await outline(page);
      expect(tile.focusVisible && tile.style !== "none" && tile.width >= 2, `contour de la tuile : ${JSON.stringify(tile)}`).toBe(true);
      await page.screenshot({ path: `${shots}/desktop-focus-tuile.png` });
    } finally {
      await closeHarness(harness);
    }
  });
});

test.describe("images", () => {
  for (const [device, viewport] of [["mobile", mobile], ["desktop", desktop]] as const) {
    for (const path of ["/", "/paroisses"]) {
      test(`${path} en ${device} : logo du pied de page chargé, toutes les images ont un alt et se chargent`, async ({ browser }) => {
        const harness = e2eHarness(browser, baseUrl, viewport);
        try {
          const page = await harness.open();
          await visit(page, path);
          await scrollThrough(page);
          const logo = page.getByRole("contentinfo").locator("img").first();
          await expect(logo).toBeVisible();
          await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth), { message: "logo du pied de page chargé" }).toBeGreaterThan(0);
          await logo.screenshot({ path: `${shots}/${device}${path.replace(/\//g, "-")}-logo-pied.png` });

          const images = await page.locator("img").evaluateAll((nodes) => nodes.map((node) => {
            const img = node as HTMLImageElement;
            const box = img.getBoundingClientRect();
            const style = getComputedStyle(img);
            return { src: img.currentSrc || img.src, alt: img.getAttribute("alt"), rendered: box.width > 0 && box.height > 0 && style.visibility !== "hidden" && style.display !== "none" };
          }));
          for (const image of images) expect.soft(image.alt, `alt manquant : ${image.src}`).not.toBeNull();
          for (const image of images.filter((item) => item.rendered)) {
            await expect.poll(
              () => page.locator("img").evaluateAll((nodes, src) => nodes.filter((node) => (node as HTMLImageElement).currentSrc === src).every((node) => (node as HTMLImageElement).complete && (node as HTMLImageElement).naturalWidth > 0), image.src),
              { message: `image non chargée : ${image.src}` },
            ).toBe(true);
          }
        } finally {
          await closeHarness(harness);
        }
      });
    }
  }
});
