import pg from "pg";
import { expect as baseExpect, test, type Page } from "@playwright/test";
import { assertTestDatabaseUrl } from "../../scripts/test-db-guard";

// Parcours complet piloté uniquement par l'interface :
// connexion chef → planification → inscriptions → gel → pointage → clôture.
const databaseUrl = process.env.TEST_DATABASE_URL;
const baseUrl = process.env.TEST_BASE_URL;
const password = process.env.CVAV_TEST_PASSWORD;
assertTestDatabaseUrl(databaseUrl);
if (!databaseUrl || !baseUrl || !password) throw new Error("Configuration E2E de test incomplète.");

// Le serveur de test tourne en mode dev : la première visite d’une page la compile.
const expect = baseExpect.configure({ timeout: 30_000 });
const db = new pg.Client({ connectionString: databaseUrl });
const shots = process.env.JOURNEY_SHOTS_DIR ?? "test-results/journey";
let activityId: string | null = null;

test.beforeAll(async () => db.connect());
test.afterAll(async () => {
  if (activityId) {
    await db.query(`DELETE FROM presences WHERE "activityId"=$1`, [activityId]);
    await db.query(`DELETE FROM activity_participants WHERE "activityId"=$1`, [activityId]);
    await db.query(`DELETE FROM activities WHERE id=$1`, [activityId]);
  }
  await db.end();
});

async function expectNoHorizontalOverflow(page: Page, step: string) {
  const size = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, page: document.documentElement.scrollWidth }));
  expect(size.page, `débordement horizontal (${step}) : ${JSON.stringify(size)}`).toBeLessThanOrEqual(size.viewport);
}

// Aucune valeur d’enum brute ne doit apparaître à l’écran.
async function expectNoRawEnum(page: Page, step: string) {
  const raw = (await page.locator("body").innerText()).match(/\b(OPEN|REGISTERED|CONFIRMED|FROZEN|CLOSED)\b/g);
  expect(raw, `valeur d’enum brute visible (${step})`).toBeNull();
}

async function rosterStatus() {
  const { rows: [row] } = await db.query(`SELECT "rosterStatus" FROM activities WHERE id=$1`, [activityId]);
  return row?.rosterStatus;
}

async function shot(page: Page, name: string, device = "mobile") {
  await page.screenshot({ path: `${shots}/${device}-${name}.png`, fullPage: true });
}

// Dates relatives au jour du test : une date fixe rend le test faux dès qu'elle est passée.
const pad = (value: number) => String(value).padStart(2, "0");
const isoDay = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const activityDay = new Date();
activityDay.setDate(activityDay.getDate() + 7);
const periodFrom = new Date(activityDay);
periodFrom.setDate(periodFrom.getDate() - 14);
const periodTo = new Date(activityDay);
periodTo.setDate(periodTo.getDate() + 14);
const justification = "Empêchement familial, prévenu la veille";

test("un responsable planifie, inscrit, arrête la liste, pointe et clôture une activité depuis un mobile 360 px", async ({ page }) => {
  test.setTimeout(240_000);
  const { rows: [target] } = await db.query(`SELECT p."firstName", p."lastName" FROM accounts a JOIN persons p ON p.id = a."personId" WHERE a.username = $1`, ["test-target-militant"]);
  if (!target) throw new Error("Fixture test-target-militant absente.");
  const fullName = `${target.firstName} ${target.lastName}`;
  const name = `Parcours complet ${Date.now().toString(36)}`;

  // 1. Connexion réelle
  await page.goto(`${baseUrl}/login`);
  await page.locator('input[name="username"]').fill("test-chef-equipe");
  await page.locator('input[name="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/admin\/dashboard/);

  // 2. Registre des activités
  const dashboardUrl = new URL(page.url());
  const roleQuery = `role=${dashboardUrl.searchParams.get("role")}&scopeId=${dashboardUrl.searchParams.get("scopeId")}`;
  await page.goto(`${baseUrl}/admin/activites?${roleQuery}`);
  await expect(page.getByRole("heading", { name: "Activités et appel" })).toBeVisible();
  await expectNoHorizontalOverflow(page, "registre");
  await expectNoRawEnum(page, "registre");
  await expect(page.getByRole("table")).toBeHidden();
  await shot(page, "01-registre");

  // 3. Planification
  await page.getByRole("link", { name: /Planifier/ }).first().click();
  await expect(page.getByRole("heading", { name: "Planifier une activité" })).toBeVisible();
  await page.getByLabel("Nom de l’activité").fill(name);
  await page.getByLabel("Type").selectOption({ label: "Réunion" });
  await page.getByLabel("Participants attendus").selectOption("EXPLICIT");
  await page.getByLabel(/Lieu/).fill("Salle paroissiale");
  await page.getByLabel("Début").fill(`${isoDay(activityDay)}T09:00`);
  await page.getByLabel("Fin").fill(`${isoDay(activityDay)}T11:00`);
  await expectNoHorizontalOverflow(page, "planification");
  await shot(page, "02-planification");
  await page.getByRole("button", { name: "Créer l’activité" }).click();
  await page.waitForURL(/\/admin\/activites\/[0-9a-f-]{36}/);
  activityId = new URL(page.url()).pathname.split("/").pop()!;
  await expect(page.getByRole("heading", { name })).toBeVisible();

  // 4. Liste des participants : inscription puis confirmation
  await expect(page.getByRole("heading", { name: "Inscrire des participants" })).toBeVisible();
  await expectNoHorizontalOverflow(page, "roster ouvert");
  await expect(page.getByText("Ouvert aux inscriptions")).toBeVisible();
  await expectNoRawEnum(page, "roster ouvert");
  await shot(page, "03-roster-ouvert");
  await page.getByRole("searchbox", { name: "Chercher un membre" }).fill(target.lastName);
  const candidate = page.getByRole("listitem").filter({ hasText: fullName }).first();
  await candidate.getByRole("button", { name: `Inscrire ${fullName}` }).click();
  const enrolled = page.getByRole("listitem").filter({ hasText: fullName }).filter({ has: page.getByRole("button", { name: `Confirmer ${fullName}` }) });
  await expect(enrolled).toBeVisible();
  await expect(enrolled).toContainText("Inscrit");
  await expectNoRawEnum(page, "roster inscrit");
  await enrolled.getByRole("button", { name: `Confirmer ${fullName}` }).click();
  const confirmed = page.getByRole("listitem").filter({ hasText: fullName }).filter({ has: page.getByRole("button", { name: `Retirer ${fullName}` }) });
  await expect(confirmed).toContainText("Confirmé");
  await expectNoRawEnum(page, "roster confirmé");
  await expectNoHorizontalOverflow(page, "roster confirmé");
  await shot(page, "04-roster-inscrit");

  // 5. Arrêt de la liste via la boîte de dialogue : Annuler puis Échap n’arrêtent rien.
  await page.getByLabel("La liste est-elle complète ?").selectOption("COMPLETE");
  const freezeButton = page.getByRole("button", { name: "Arrêter la liste" });
  const freezeDialog = page.getByRole("dialog", { name: "Arrêter la liste ?" });
  await freezeButton.click();
  await expect(freezeDialog).toBeVisible();
  await expectNoHorizontalOverflow(page, "dialogue de gel");
  await shot(page, "05-dialogue-gel");
  await freezeDialog.getByRole("button", { name: "Annuler" }).click();
  await expect(freezeDialog).toBeHidden();
  expect(await rosterStatus()).toBe("OPEN");
  await freezeButton.click();
  await expect(freezeDialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(freezeDialog).toBeHidden();
  await expect(freezeButton).toBeFocused();
  expect(await rosterStatus()).toBe("OPEN");
  await freezeButton.click();
  await freezeDialog.getByRole("button", { name: "Arrêter et faire l’appel" }).click();

  // 6. Feuille d’appel : Excusé avec justification, puis Présent en un clic.
  await expect(page.getByRole("heading", { name: "Feuille d’appel" })).toBeVisible();
  expect(await rosterStatus()).toBe("FROZEN");
  await expectNoHorizontalOverflow(page, "feuille");
  await expectNoRawEnum(page, "feuille");
  await shot(page, "06-feuille");
  const statusGroup = page.getByRole("group", { name: `Statut de ${fullName}` });
  const saved = page.getByRole("status").filter({ hasText: "Pointage enregistré." });
  await statusGroup.getByText("Excusé", { exact: true }).click();
  const save = page.getByRole("button", { name: `Enregistrer le pointage de ${fullName}` });
  await expect(save).toBeDisabled();
  await page.getByRole("textbox", { name: `Justification de ${fullName}` }).fill(justification);
  await save.click();
  await expect(saved).toHaveText(`Pointage enregistré. ${fullName} : Excusé.`);
  await expect(save).toHaveCount(0);
  const presenceQuery = `SELECT status, present, justification FROM presences WHERE "activityId"=$1`;
  const { rows: [excused] } = await db.query(presenceQuery, [activityId]);
  expect(excused).toMatchObject({ status: "EXCUSED", present: false, justification });
  await expectNoHorizontalOverflow(page, "pointage excusé");
  await shot(page, "07-pointage-excuse");

  await statusGroup.getByText("Présent", { exact: true }).click();
  await expect(saved).toHaveText(`Pointage enregistré. ${fullName} : Présent.`);
  await expect(statusGroup.getByRole("radio", { name: "Présent" })).toBeChecked();
  const { rows: [present] } = await db.query(presenceQuery, [activityId]);
  expect(present).toMatchObject({ status: "PRESENT", present: true });
  await expectNoHorizontalOverflow(page, "pointage présent");
  await expectNoRawEnum(page, "pointage présent");
  await shot(page, "08-pointage-present");

  // 7. Clôture via la boîte de dialogue
  await page.getByRole("button", { name: "Clôturer la feuille" }).click();
  const closeDialog = page.getByRole("dialog", { name: "Clôturer la feuille d’appel ?" });
  await expect(closeDialog).toBeVisible();
  await shot(page, "09-dialogue-cloture");
  await closeDialog.getByRole("button", { name: "Confirmer la clôture" }).click();
  await expect(closeDialog).toBeHidden();
  await expect(page.getByText(/Feuille clôturée\./)).toHaveCount(1);
  for (const label of ["Présent", "Absent", "En retard", "Excusé"]) await expect(statusGroup.getByRole("radio", { name: label })).toBeDisabled();
  await expect(statusGroup.getByRole("radio", { name: "Présent" })).toBeChecked();
  await expect(page.getByRole("button", { name: "Clôturer la feuille" })).toHaveCount(0);
  const { rows: [activity] } = await db.query(`SELECT "rosterStatus", "rosterCompleteness", "rosterClosedAt" FROM activities WHERE id=$1`, [activityId]);
  expect(activity.rosterStatus).toBe("CLOSED");
  expect(activity.rosterCompleteness).toBe("COMPLETE");
  expect(activity.rosterClosedAt).not.toBeNull();
  await expectNoHorizontalOverflow(page, "feuille clôturée");
  await expectNoRawEnum(page, "feuille clôturée");
  await shot(page, "10-cloturee");

  // 8. Registre : cartes à 360 px, table à 1280 px (période couvrant l’activité future).
  await page.goto(`${baseUrl}/admin/activites?${roleQuery}&period=custom&from=${isoDay(periodFrom)}&to=${isoDay(periodTo)}`);
  await expect(page.getByRole("listitem").filter({ hasText: name })).toBeVisible();
  await expect(page.getByRole("table")).toBeHidden();
  await expectNoHorizontalOverflow(page, "registre cartes");
  await shot(page, "11-registre-cartes");

  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByRole("row").filter({ hasText: name })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: name })).toBeHidden();
  await expectNoHorizontalOverflow(page, "registre desktop");
  await expectNoRawEnum(page, "registre desktop");
  await shot(page, "01-registre", "desktop");
  await page.getByRole("row").filter({ hasText: name }).getByRole("link", { name }).click();
  await expect(page.getByRole("heading", { name: "Feuille d’appel" })).toBeVisible();
  await expect(page.getByText(/Feuille clôturée\./)).toHaveCount(1);
  await expectNoHorizontalOverflow(page, "feuille desktop");
  await expectNoRawEnum(page, "feuille desktop");
  await shot(page, "02-feuille", "desktop");
});
