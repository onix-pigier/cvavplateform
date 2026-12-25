import { randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import { expect as baseExpect, test, type Browser, type Page } from "@playwright/test";
import { assertTestDatabaseUrl } from "../../scripts/test-db-guard";
import { expectCleanPage, lockDirectoryForWriting, unlockDirectory } from "../support/admin-panel";
import { e2eHarness, login } from "../support/e2e-harness";
import { insertTestSession, TEST_SESSION_COOKIE } from "../support/test-session";

// Mot de passe et photo par la personne elle-même, exports, page publique écrite par chaque lieu,
// et navigation sans que le menu disparaisse.
const databaseUrl = process.env.TEST_DATABASE_URL;
const baseUrl = process.env.TEST_BASE_URL;
const password = process.env.CVAV_TEST_PASSWORD;
assertTestDatabaseUrl(databaseUrl);
if (!databaseUrl || !baseUrl || !password) throw new Error("Configuration E2E de test incomplète.");

const expect = baseExpect.configure({ timeout: 30_000 });
test.setTimeout(300_000);
test.use({ actionTimeout: 30_000 });
const db = new pg.Client({ connectionString: databaseUrl });
const mobile = { width: 360, height: 800 };
const desktop = { width: 1280, height: 900 };
const both = [mobile, desktop];
const mark = Array.from(randomBytes(5), (byte) => String.fromCharCode(97 + (byte % 26))).join("");
// Une photo déjà publiée dans l'annuaire, faute d'image d'essai.
const picture = "public/assets/public/paroisse/Saint-Martin Daloa.jpg";
const parish = "paroisse-doyenne-mgr-alphonse-kirmann-cathedrale-christ-roi";
const deanery = "doyenne-doyenne-mgr-alphonse-kirmann";
const people: { personId: string; accountId: string }[] = [];
let foreignParish: string;

test.beforeAll(async () => {
  await db.connect();
  foreignParish = (await db.query(`SELECT "paroisseId" FROM sections WHERE id = 'test-foreign-section-cvav'`)).rows[0].paroisseId;
});

test.afterAll(async () => {
  const accounts = people.map((item) => item.accountId), persons = people.map((item) => item.personId);
  await db.query(`DELETE FROM audit_logs WHERE "accountId" = ANY($1) OR "entityId" = ANY($2)`, [accounts, [...accounts, ...persons]]);
  for (const table of ["sessions", "user_roles"]) await db.query(`DELETE FROM ${table} WHERE "accountId" = ANY($1)`, [accounts]);
  await db.query(`DELETE FROM memberships WHERE "personId" = ANY($1)`, [persons]);
  await db.query(`DELETE FROM accounts WHERE id = ANY($1)`, [accounts]);
  await db.query(`DELETE FROM persons WHERE id = ANY($1)`, [persons]);
  await db.query(`DELETE FROM audit_logs WHERE "entityType" = 'PUBLIC_PAGE'`);
  await db.query(`DELETE FROM public_leaders WHERE name LIKE $1`, [`%${mark}`]);
  await db.end();
});

/** Militant de la paroisse d'essai, avec le mot de passe commun des comptes de test. */
async function createMember(firstName: string, birthDate: string) {
  const personId = randomUUID(), accountId = randomUUID(), username = `qa-${firstName.toLowerCase()}-${mark}`;
  await db.query(`INSERT INTO persons (id, "firstName", "lastName", "birthDate", sex, status, "createdAt", "updatedAt") VALUES ($1,$2,$3,$4,'F','ACTIVE',now(),now())`, [personId, firstName, `Qa${mark}`, birthDate]);
  await db.query(`INSERT INTO accounts (id, "personId", username, "passwordHash", status, "sessionVersion", "passwordChangeRequired", "createdAt") SELECT $1,$2,$3,"passwordHash",'ACTIVE',1,false,now() FROM accounts WHERE username = 'test-militant'`, [accountId, personId, username]);
  await db.query(`INSERT INTO user_roles (id, "accountId", "roleId", "scopeType", "scopeId", "startDate") SELECT $1,$2,id,'SELF',$3,now() FROM roles WHERE code = 'MILITANT'`, [randomUUID(), accountId, personId]);
  await db.query(`INSERT INTO memberships (id, "personId", "paroisseId", "sectionId", "startDate", "pastoralYear", "isActive") SELECT $1,$2,$3,id,now(),'2026-2027',true FROM sections WHERE "paroisseId" = $3 AND "isActive" LIMIT 1`, [randomUUID(), personId, parish]);
  people.push({ personId, accountId });
  return { personId, accountId, username };
}

async function withTabs(browser: Browser, work: (tab: (username?: string) => Promise<Page>) => Promise<void>, viewport = mobile) {
  const harness = e2eHarness(browser, baseUrl!, viewport);
  try {
    await work(async (username) => {
      const page = await harness.open();
      if (username) {
        const { rows: [account] } = await db.query(`SELECT id, "sessionVersion" FROM accounts WHERE username = $1`, [username]);
        const { token } = await insertTestSession((sql, params) => db.query(sql, params), account);
        await page.context().addCookies([{ name: TEST_SESSION_COOKIE, value: token, url: baseUrl! }]);
      }
      return page;
    });
  } finally {
    await harness.close();
    expect.soft(harness.errors, "aucune erreur de console ni de rendu").toEqual([]);
  }
}

async function open(page: Page, path: string) {
  await page.goto(`${baseUrl}${path}`);
  await page.waitForLoadState("networkidle");
}
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/compte/${name}.png`, fullPage: true });
const loaded = (page: Page, name: string | RegExp) => expect.poll(() => page.getByRole("img", { name }).first().evaluate((image: HTMLImageElement) => image.naturalWidth), { timeout: 30_000 }).toBeGreaterThan(0);

test("mot de passe : l’ancien est exigé, les autres appareils sont déconnectés, celui-ci reste ouvert", async ({ browser }) => {
  const member = await createMember("Aya", "1995-04-02");
  const next = `phrase nouvelle ${mark}`;
  await withTabs(browser, async (tab) => {
    const page = await tab(member.username), other = await tab(member.username);
    await open(other, "/militant/dashboard");
    await open(page, "/espace/mot-de-passe");
    await expectCleanPage(page, both);
    const fill = async (current: string, fresh: string, again = fresh) => {
      await page.getByLabel("Mot de passe actuel").fill(current);
      await page.getByLabel("Nouveau mot de passe", { exact: true }).fill(fresh);
      await page.getByLabel("Nouveau mot de passe, une seconde fois").fill(again);
      await page.getByRole("button", { name: "Changer mon mot de passe" }).click();
    };
    await fill("pas le bon mot de passe", next);
    await expect(page.getByText("Ce n’est pas votre mot de passe actuel.")).toBeVisible();
    await fill(password!, next, `${next} autre`);
    await expect(page.getByLabel("Nouveau mot de passe, une seconde fois")).toHaveAttribute("aria-invalid", "true");
    await fill(password!, next);
    await expect(page.getByRole("status")).toBeVisible();
    await open(page, "/espace/profil");
    await expect(page, "cet appareil reste connecté").toHaveURL(/\/espace\/profil/);
    await open(other, "/militant/dashboard");
    await expect(other, "l’autre appareil est déconnecté").toHaveURL(/\/login/);
    await login(other, baseUrl!, member.username, next);
    await other.waitForURL(/\/militant\/dashboard/);
  });
  expect((await db.query(`SELECT count(*)::int AS n FROM audit_logs WHERE "entityId" = $1 AND action = 'OWN_PASSWORD_CHANGED'`, [member.accountId])).rows[0].n).toBe(1);
});

test("photo : un adulte ajoute la sienne ; celle d’un mineur passe par la paroisse, avec l’accord du parent", async ({ browser }) => {
  const adult = await createMember("Edwige", "1994-04-02");
  const minor = await createMember("Junior", `${new Date().getFullYear() - 11}-01-02`);
  await withTabs(browser, async (tab) => {
    const page = await tab(adult.username);
    await open(page, "/espace/profil");
    await page.locator("#photo-fichier").setInputFiles(picture);
    await expect(page.getByAltText("Aperçu de la photo choisie")).toBeVisible();
    await page.getByRole("button", { name: "Enregistrer la photo" }).click();
    await expect(page.getByText("La photo est enregistrée.")).toBeVisible();
    await expectCleanPage(page, both);
    await shot(page, "profil-photo");
    await page.locator("#photo-fichier").setInputFiles({ name: "photo.jpg", mimeType: "image/jpeg", buffer: Buffer.from("pas une image") });
    await expect(page.getByText("Cette image ne s’ouvre pas.")).toBeVisible();

    const child = await tab(minor.username);
    await open(child, "/espace/profil");
    await expect(child.getByText("Avant 18 ans, la photo est ajoutée par la paroisse")).toBeVisible();
    await expect(child.locator("#photo-fichier")).toHaveCount(0);

    const admin = await tab("test-admin-paroisse");
    await open(admin, `/admin/personnes/${minor.personId}`);
    const input = admin.locator("#photo-fichier");
    await input.evaluate((field) => { for (let item = field.closest("details"); item; item = item.parentElement!.closest("details")) item.open = true; });
    await input.setInputFiles(picture);
    await admin.getByLabel(/accord écrit du parent/).check();
    await admin.getByRole("button", { name: "Enregistrer la photo" }).click();
    await expect(admin.getByText("La photo est enregistrée.")).toBeVisible();
    // La personne, même mineure, peut toujours la retirer.
    await open(child, "/espace/profil");
    await child.getByRole("button", { name: "Supprimer la photo" }).click();
    await expect(child.getByText("La photo est supprimée.")).toBeVisible();
  });
  const { rows } = await db.query(`SELECT "personId", "guardianConsent" FROM person_photos WHERE "personId" = ANY($1)`, [[adult.personId, minor.personId]]);
  expect(rows).toEqual([{ personId: adult.personId, guardianConsent: false }]);
});

test("exports : le fichier suit le lieu et le rôle, sans coordonnées privées", async ({ browser }) => {
  const member = await createMember("Prisca", "1996-04-02");
  await withTabs(browser, async (tab) => {
    const admin = await tab("test-admin-paroisse");
    await open(admin, "/admin/personnes");
    const [download] = await Promise.all([admin.waitForEvent("download"), admin.getByRole("link", { name: /Exporter/ }).first().click()]);
    expect(download.suggestedFilename()).toMatch(/^cvav-membres-\d{4}-\d{2}-\d{2}\.csv$/);
    const get = (page: Page, path: string) => page.context().request.get(`${baseUrl}${path}`);
    const members = await (await get(admin, `/api/exports/membres?role=ADMIN_PAROISSE&scopeId=${parish}`)).text();
    expect(members.split("\r\n")[0]).toBe("\uFEFFNom;Prénom;Numéro de membre;Paroisse;Section;Équipe;Fonction;Branche;Formation;État de la fiche");
    expect(members).toContain(`Qa${mark};Prisca;${member.username}`);
    expect(members).not.toContain("1996");
    for (const kind of ["activites", "statistiques"]) expect((await get(admin, `/api/exports/${kind}?role=ADMIN_PAROISSE&scopeId=${parish}`)).status(), kind).toBe(200);
    // Un rôle ou un lieu que l'on n'a pas, un simple militant, un visiteur.
    expect((await get(admin, "/api/exports/membres?role=SUPER_ADMIN&scopeId=diocese-daloa")).status()).toBe(403);
    expect((await get(admin, `/api/exports/membres?role=ADMIN_PAROISSE&scopeId=${foreignParish}`)).status()).toBe(403);
    expect((await get(await tab(member.username), "/api/exports/membres")).status()).toBe(403);
    expect((await get(await tab(), "/api/exports/membres")).status()).toBe(401);
  });
});

test("page publique : la paroisse écrit la sienne, présente ses responsables avec photo, puis les retire", async ({ browser }) => {
  await lockDirectoryForWriting(db);
  const { rows: [before] } = await db.query(`SELECT address FROM paroisses WHERE id = $1`, [parish]);
  try {
    await withTabs(browser, async (tab) => {
      const page = await tab("test-admin-paroisse"), visitor = await tab();
      await open(page, "/admin/dashboard");
      await page.locator("summary", { hasText: /^Menu$/ }).click();
      await page.getByRole("link", { name: "Ma page publique" }).filter({ visible: true }).click();
      await page.waitForURL(/\/admin\/page-publique/);
      await expect(page.getByRole("heading", { level: 1, name: "Ma page publique" })).toBeVisible();

      await page.getByLabel("Présentation").fill(`Bienvenue chez nous ${mark}.\n<script>alert(1)</script>`);
      await page.getByLabel("Jours et heures des rencontres").fill("Samedi, 15 h");
      await page.getByLabel("Téléphone public").fill("123");
      await page.getByRole("button", { name: "Publier ces informations" }).click();
      await expect(page.locator("#page-telephone-erreur")).toBeVisible();
      await expect(page.getByLabel("Présentation"), "la saisie reste après une erreur").toHaveValue(/Bienvenue/);
      await page.getByLabel("Téléphone public").fill("+225 0700000000");
      await page.getByLabel("Adresse").fill("Quartier Commerce");
      await page.getByRole("button", { name: "Publier ces informations" }).click();
      await expect(page.getByText("Les informations sont publiées.")).toBeVisible();

      for (const [name, role, photo] of [[`Ange ${mark}`, "Trésorière", null], [`Koffi ${mark}`, "Président", picture]] as const) {
        const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Ajouter à l’équipe" }) });
        await form.getByLabel("Prénom et nom").fill(name);
        await form.getByLabel("Fonction", { exact: true }).fill(role);
        if (photo) await page.locator("#responsable-nouveau-photo").setInputFiles(photo);
        await form.getByLabel(/est majeure et accepte/).check();
        await form.getByRole("button", { name: "Ajouter à l’équipe" }).click();
        await expect(page.getByRole("heading", { level: 3, name })).toBeVisible();
        await expect(form.getByLabel("Prénom et nom"), "le formulaire se vide").toHaveValue("");
      }
      await page.getByRole("button", { name: `Monter Koffi ${mark}` }).click();
      await expect(page.getByRole("heading", { level: 3, name: new RegExp(mark) }).first()).toHaveText(`Koffi ${mark}`);
      for (const kind of ["team", "cover"]) {
        const form = page.locator("form").filter({ has: page.locator(`#photo-${kind}`) });
        await page.locator(`#photo-${kind}`).setInputFiles(picture);
        await form.getByLabel(/personnes reconnaissables/).check();
        await form.getByRole("button", { name: "Publier la photo" }).click();
        await expect(form.getByRole("button", { name: "Publier la photo" })).toHaveCount(0);
      }
      await expect(page.getByText("La photo est publiée.")).toHaveCount(2);
      await expectCleanPage(page, both);
      await shot(page, "page-publique-panel-ordinateur");
      await page.setViewportSize(mobile);
      await shot(page, "page-publique-panel-mobile");

      await open(visitor, `/paroisses/${parish}`);
      await expect(visitor.getByText(`Bienvenue chez nous ${mark}.`)).toBeVisible();
      await expect(visitor.getByText("<script>alert(1)</script>"), "le texte reste du texte").toBeVisible();
      await expect(visitor.getByRole("link", { name: "+225 0700000000" })).toHaveAttribute("href", "tel:+2250700000000");
      await expect(visitor.getByText("Quartier Commerce")).toBeVisible();
      await expect(visitor.locator("#responsables").getByRole("heading", { level: 3 })).toHaveText([`Koffi ${mark}`, `Ange ${mark}`]);
      const portrait = visitor.getByRole("img", { name: `Portrait de Koffi ${mark}` });
      await portrait.scrollIntoViewIfNeeded();
      await loaded(visitor, `Portrait de Koffi ${mark}`);
      const source = (await portrait.getAttribute("src"))!;
      expect(source).toMatch(/^\/api\/public\/photos\//);
      await expect(visitor.getByRole("img", { name: "Photo de l’église" })).toHaveAttribute("src", /photos/);
      await loaded(visitor, "Photo de l’église");
      await expectCleanPage(visitor, both);
      await shot(visitor, "paroisse-publique-ordinateur");
      await visitor.setViewportSize(mobile);
      await shot(visitor, "paroisse-publique-mobile");
      await visitor.setViewportSize(desktop);
      await open(visitor, `/doyennes/${deanery}`);
      await visitor.getByRole("img", { name: /Cathédrale/ }).first().scrollIntoViewIfNeeded();
      await loaded(visitor, /Cathédrale/);

      await page.getByRole("button", { name: `Retirer Koffi ${mark}` }).click();
      await expect(page.getByRole("heading", { level: 3, name: `Koffi ${mark}` })).toHaveCount(0);
      await open(visitor, `/paroisses/${parish}`);
      await expect(visitor.getByText(`Koffi ${mark}`)).toHaveCount(0);
      expect((await fetch(`${baseUrl}${source}`)).status, "la photo retirée n’est plus servie").toBe(404);
    });
    const { rows } = await db.query(`SELECT count(*)::int AS n FROM public_images`);
    expect(rows[0].n, "aucune image orpheline : équipe et église").toBe(2);
  } finally {
    await db.query(`DELETE FROM public_pages`);
    await db.query(`DELETE FROM public_leaders`);
    await db.query(`DELETE FROM public_images`);
    await db.query(`UPDATE paroisses SET address = $2 WHERE id = $1`, [parish, before.address]);
    await unlockDirectory(db);
  }
});

test("page publique : chacun son lieu ; le doyenné et le diocèse écrivent aussi les pages qui dépendent d’eux", async ({ browser }) => {
  await lockDirectoryForWriting(db);
  try {
    await withTabs(browser, async (tab) => {
      const parishAdmin = await tab("test-admin-paroisse"), deaneryAdmin = await tab("test-admin-doyenne"), diocese = await tab("test-super-admin"), visitor = await tab();
      const editor = (page: Page) => page.getByRole("button", { name: "Publier ces informations" });
      for (const [page, type, id, allowed] of [
        [parishAdmin, "PAROISSE", parish, true], [parishAdmin, "PAROISSE", foreignParish, false], [parishAdmin, "DOYENNE", deanery, false], [parishAdmin, "DIOCESE", "diocese-daloa", false],
        [deaneryAdmin, "DOYENNE", deanery, true], [deaneryAdmin, "PAROISSE", parish, true], [deaneryAdmin, "PAROISSE", foreignParish, false], [deaneryAdmin, "DIOCESE", "diocese-daloa", false],
        [diocese, "DIOCESE", "diocese-daloa", true], [diocese, "PAROISSE", foreignParish, true],
      ] as const) {
        await open(page, `/admin/page-publique?type=${type}&lieu=${id}`);
        await expect(editor(page), `${type} ${id}`).toHaveCount(allowed ? 1 : 0);
      }
      // Formulaire trafiqué : le lieu caché est revérifié par le serveur.
      await open(parishAdmin, "/admin/page-publique");
      await parishAdmin.getByLabel("Présentation").fill("Je ne suis pas d’ici");
      await parishAdmin.locator("form").filter({ has: editor(parishAdmin) }).locator("input[name=placeId]").evaluate((input: HTMLInputElement, id) => { input.value = id; }, foreignParish);
      await editor(parishAdmin).click();
      await expect(parishAdmin.getByRole("alert").filter({ hasText: "Vous ne pouvez pas modifier la page publique de ce lieu." })).toBeVisible();
      expect((await db.query(`SELECT count(*)::int AS n FROM public_pages`)).rows[0].n).toBe(0);

      for (const [page, path, place] of [[deaneryAdmin, `/doyennes/${deanery}`, "du doyenné"], [diocese, "/", "du diocèse"]] as const) {
        await open(page, "/admin/page-publique");
        await page.getByLabel("Présentation").fill(`Le mot ${place} ${mark}`);
        await editor(page).click();
        await expect(page.getByText("Les informations sont publiées.")).toBeVisible();
        await open(visitor, path);
        await expect(visitor.getByText(`Le mot ${place} ${mark}`)).toBeVisible();
        await expectCleanPage(visitor, both);
      }
    });
  } finally {
    await db.query(`DELETE FROM public_pages`);
    await unlockDirectory(db);
  }
});

test("navigation dans le panel : le menu reste à l’écran et la page ne se recharge jamais", async ({ browser }) => {
  await withTabs(browser, async (tab) => {
    const page = await tab("test-super-admin");
    await open(page, "/admin/dashboard");
    await page.evaluate(() => {
      const seen = { sansMenu: 0, attente: 0 };
      Object.assign(window, { seen });
      const watch = () => {
        const text = document.querySelector("#contenu")?.textContent ?? "";
        if (![...document.querySelectorAll("aside nav a")].some((link) => link.getClientRects().length)) seen.sansMenu++;
        if (text.includes("Chargement…")) seen.attente++;
        requestAnimationFrame(watch);
      };
      watch();
    });
    for (const [name, heading] of [["Membres", /membres/i], ["Statistiques", /statistiques/i], ["Doyennés et paroisses", /doyennés/i], ["Ma page publique", /page publique/i], ["Accueil", /./]] as const) {
      await page.locator("aside").getByRole("link", { name, exact: true }).click();
      await expect(page.locator("aside").getByRole("link", { name, exact: true })).toHaveAttribute("aria-current", "page");
      await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    }
    const seen = await page.evaluate(() => (window as unknown as { seen?: { sansMenu: number; attente: number } }).seen);
    expect(seen, "la page n’a pas été rechargée").toBeTruthy();
    expect(seen!.sansMenu, "le menu n’a jamais disparu").toBe(0);
    expect(seen!.attente, "l’écran d’attente s’est montré").toBeGreaterThan(0);
  }, desktop);
});
