import { randomBytes } from "node:crypto";
import pg from "pg";
import { expect as baseExpect, test, type Locator, type Page, type Request } from "@playwright/test";
import { assertTestDatabaseUrl } from "../../scripts/test-db-guard";
import { e2eHarness, login } from "../support/e2e-harness";

// Parcours pré-inscription → examen → décision → compte militant → première
// connexion, piloté par l'interface ; la base sert uniquement de témoin.
const databaseUrl = process.env.TEST_DATABASE_URL;
const baseUrl = process.env.TEST_BASE_URL;
const password = process.env.CVAV_TEST_PASSWORD;
assertTestDatabaseUrl(databaseUrl);
if (!databaseUrl || !baseUrl || !password) throw new Error("Configuration E2E de test incomplète.");

// Le serveur de test tourne en mode dev : la première visite d’une page la compile.
const expect = baseExpect.configure({ timeout: 30_000 });
const db = new pg.Client({ connectionString: databaseUrl });
const shots = "test-results/pre-registration";
const parishId = "paroisse-doyenne-mgr-alphonse-kirmann-cathedrale-christ-roi";
const sectionName = "Section de test";
const refused = "Vous n’êtes pas autorisé à traiter cette demande ou son arbitrage.";
type Harness = ReturnType<typeof e2eHarness>;
type Identity = { firstName: string; lastName: string; birthDate: string; sex: string; phone: string };

// Données créées, supprimées en fin de fichier.
const created = { requestIds: [] as string[], references: [] as string[], accountIds: [] as string[], personIds: [] as string[], activityIds: [] as string[] };

test.beforeAll(async () => db.connect());
test.afterAll(async () => {
  const { rows: requests } = await db.query(`SELECT "createdAccountId" FROM pre_registrations WHERE id = ANY($1)`, [created.requestIds]);
  const accountIds = [...new Set([...requests.map((row) => row.createdAccountId).filter(Boolean), ...created.accountIds])];
  const { rows: accounts } = await db.query(`SELECT "personId" FROM accounts WHERE id = ANY($1)`, [accountIds]);
  const personIds = [...accounts.map((row) => row.personId), ...created.personIds];
  await db.query(`DELETE FROM audit_logs WHERE "accountId" = ANY($1) OR "entityId" = ANY($2) OR "entityId" = ANY($1)`, [accountIds, created.requestIds]);
  await db.query(`DELETE FROM notifications WHERE "accountId" = ANY($1) OR message LIKE ANY($2)`, [accountIds, created.references.map((reference) => `%${reference}%`)]);
  await db.query(`DELETE FROM pre_registrations WHERE id = ANY($1)`, [created.requestIds]);
  for (const table of ["membership_cards", "user_roles"]) await db.query(`DELETE FROM ${table} WHERE "accountId" = ANY($1)`, [accountIds]);
  await db.query(`DELETE FROM accounts WHERE id = ANY($1)`, [accountIds]);
  await db.query(`DELETE FROM activity_participants WHERE "personId" = ANY($1) OR "activityId" = ANY($2)`, [personIds, created.activityIds]);
  await db.query(`DELETE FROM activities WHERE id = ANY($1)`, [created.activityIds]);
  for (const [table, column] of [["memberships", "personId"], ["tutors", "minorPersonId"], ["person_registry_entries", "personId"]]) {
    await db.query(`DELETE FROM ${table} WHERE "${column}" = ANY($1)`, [personIds]);
  }
  await db.query(`DELETE FROM persons WHERE id = ANY($1)`, [personIds]);
  await db.end();
});

// Fin de test : erreurs navigateur et requêtes vers Google Fonts doivent être nulles.
async function closeHarness(harness: Harness) {
  await harness.close();
  if (harness.errors.length) console.log(`Erreurs navigateur (${test.info().title}) :\n${harness.errors.join("\n")}`);
  expect.soft(harness.errors, "aucune erreur de console ni de rendu attendue").toEqual([]);
  expect.soft(harness.googleFontRequests, "aucune requête vers fonts.googleapis.com / fonts.gstatic.com").toEqual([]);
}

async function expectNoHorizontalOverflow(page: Page, step: string) {
  const size = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, page: document.documentElement.scrollWidth }));
  expect.soft(size.page, `débordement horizontal (${step}) : ${JSON.stringify(size)}`).toBeLessThanOrEqual(size.viewport);
}

async function shot(page: Page, name: string, device = "mobile") {
  await expectNoHorizontalOverflow(page, name);
  // caret « initial » : masquer le curseur modifie les champs et fausse l’hydratation.
  await page.screenshot({ path: `${shots}/${device}-${name}.png`, fullPage: true, caret: "initial" });
}

// Identité unique : lettres seulement, téléphone jamais vu en base.
function newIdentity(): Identity {
  const letters = Array.from(randomBytes(6), (byte) => String.fromCharCode(97 + (byte % 26))).join("");
  return { firstName: `Qa${letters}`, lastName: `Parcours${letters.slice(0, 3)}`, birthDate: "2001-03-14", sex: "F", phone: newPhone() };
}

function newPhone() {
  return `+225 07${Array.from(randomBytes(8), (byte) => String(byte % 10)).join("")}`;
}

async function loginAs(page: Page, username: string) {
  await login(page, baseUrl!, username, password!);
  await page.waitForURL((url) => url.pathname !== "/login");
}

async function requestStatus(id: string) {
  const { rows: [row] } = await db.query(`SELECT status, "createdAccountId", "decisionNote" FROM pre_registrations WHERE id = $1`, [id]);
  return row;
}

async function notifiedUsernames(reference: string): Promise<string[]> {
  const { rows } = await db.query(`SELECT a.username FROM notifications n JOIN accounts a ON a.id = n."accountId" WHERE n.message LIKE $1 ORDER BY 1`, [`%${reference}%`]);
  return rows.map((row) => row.username);
}

/** Le doyenné d'abord : la liste des paroisses reste désactivée tant qu'il n'est pas choisi. */
async function chooseParish(page: Page, field: "requestedParishId" | "originParishId", id: string) {
  const { rows: [parish] } = await db.query(`SELECT "doyenneId" FROM paroisses WHERE id = $1`, [id]);
  await page.locator(`#${field}-doyenne`).selectOption(parish.doyenneId);
  await page.locator(`#${field}`).selectOption(id);
}

async function submitPreRegistration(page: Page, step: string, identity = newIdentity()) {
  await page.goto(`${baseUrl}/pre-inscription`);
  await expect(page.getByRole("heading", { name: "Demander à rejoindre le mouvement" })).toBeVisible();
  await page.getByLabel("Prénom(s) *").fill(identity.firstName);
  await page.getByLabel("Nom *").fill(identity.lastName);
  await page.getByLabel("Date de naissance *").fill(identity.birthDate);
  await page.getByLabel("Sexe *").selectOption(identity.sex);
  await page.getByLabel("Téléphone de contact *").fill(identity.phone);
  await chooseParish(page, "requestedParishId", parishId);
  await page.getByLabel(/Je confirme l’exactitude/).check();
  await shot(page, `${step}-01-formulaire`);
  await page.getByRole("button", { name: "Envoyer la demande" }).click();
  const confirmation = page.getByRole("status");
  await expect(confirmation.getByText("Merci. Votre demande est enregistrée.")).toBeVisible();
  const reference = (await confirmation.locator("strong.font-mono").innerText()).trim();
  expect(reference).toMatch(/^PR-\d{4}-[0-9A-F]{8}$/);
  await shot(page, `${step}-02-confirmation`);

  const { rows: [request] } = await db.query(`SELECT id, status, "possibleDuplicate", "createdAccountId" FROM pre_registrations WHERE "referenceCode" = $1`, [reference]);
  expect(request, "la demande doit être enregistrée en base").toBeTruthy();
  created.requestIds.push(request.id);
  created.references.push(reference);
  expect(request.createdAccountId, "aucun compte à la soumission").toBeNull();
  const { rows: [audit] } = await db.query(`SELECT count(*)::int AS n FROM audit_logs WHERE "entityType" = 'PRE_REGISTRATION' AND "entityId" = $1 AND action = 'SUBMIT'`, [request.id]);
  expect.soft(audit.n, "la soumission doit être auditée").toBe(1);
  return { ...identity, id: request.id as string, reference, status: request.status as string, possibleDuplicate: request.possibleDuplicate as boolean };
}

async function openQueue(page: Page) {
  await page.goto(`${baseUrl}/admin/pre-inscriptions`);
  await expect(page.getByRole("heading", { name: "Pré-inscriptions", level: 1 })).toBeVisible();
}

function requestCard(page: Page, reference: string) {
  return page.getByRole("article").filter({ hasText: reference });
}

function queueCounter(page: Page) {
  return page.getByText(/^\d+ dossiers? à examiner$/);
}


// Rejoue l’action serveur envoyée par l’admin, avec la session d’autres
// comptes. Sans l’identifiant de requête de l’admin : en dev, Next y rattache
// un canal de débogage et écrirait dans le flux déjà fermé de son onglet.
const notReplayed = ["cookie", "content-length", "x-forwarded-for", "x-nextjs-request-id", "x-nextjs-html-request-id"];
async function replayAs(sent: Request, outsiders: Page[]) {
  const headers = Object.fromEntries(Object.entries(sent.headers()).filter(([name]) => !notReplayed.includes(name)));
  const responses: string[] = [];
  for (const outsider of outsiders) {
    const response = await outsider.context().request.fetch(sent.url(), { method: "POST", headers, data: sent.postDataBuffer() ?? undefined });
    responses.push(await response.text());
  }
  return responses;
}

async function expectDecisionButtonsGone(card: Locator) {
  for (const name of ["Approuver et créer", "Refuser la demande"]) await expect(card.getByRole("button", { name })).toHaveCount(0);
}

test("une demande approuvée par la paroisse donne un compte militant utilisable après changement du secret", async ({ browser }) => {
  test.setTimeout(420_000);
  const harness = e2eHarness(browser, baseUrl);
  try {
    // a. Soumission publique ; titre en Epilogue auto-hébergée.
    const visitor = await harness.open();
    const fontFiles: string[] = [];
    visitor.on("response", (response) => { if (/\/_next\/static\/media\/.+\.woff2$/.test(response.url())) fontFiles.push(response.url()); });
    const request = await submitPreRegistration(visitor, "a");
    expect(request).toMatchObject({ status: "PENDING", possibleDuplicate: false });
    const { rows: [people] } = await db.query(`SELECT count(*)::int AS n FROM persons WHERE "firstName" = $1 AND "lastName" = $2`, [request.firstName, request.lastName]);
    expect(people.n, "aucune personne à la soumission").toBe(0);
    const titleFont = await visitor.evaluate(async () => {
      await document.fonts.ready;
      return { family: getComputedStyle(document.querySelector("h1")!).fontFamily, loaded: [...document.fonts].filter((font) => /Epilogue/.test(font.family) && font.status === "loaded").length };
    });
    expect.soft(titleFont.family, "famille calculée du titre").toMatch(/Epilogue/);
    expect.soft(titleFont.loaded, "police Epilogue chargée").toBeGreaterThan(0);
    expect.soft(fontFiles.length, "fichier de police servi par l’application").toBeGreaterThan(0);

    // Notifications d’un dossier ordinaire : paroisse, chefs de la paroisse, doyenné de la paroisse.
    const notified = await notifiedUsernames(request.reference);
    for (const username of ["test-admin-paroisse", "test-chef-equipe", "test-admin-doyenne"]) expect.soft(notified, `${username} notifié`).toContain(username);
    for (const username of ["test-admin-autre-doyenne", "test-admin-autre-paroisse", "test-super-admin"]) expect.soft(notified, `${username} non notifié`).not.toContain(username);

    // b. Hors périmètre : rien dans la file.
    const outsiders: Page[] = [];
    for (const username of ["test-admin-autre-paroisse", "test-admin-autre-doyenne"]) {
      const page = await harness.open();
      await loginAs(page, username);
      await openQueue(page);
      await page.waitForLoadState("networkidle");
      await expect(page.getByText(request.reference)).toHaveCount(0);
      await shot(page, `b-file-${username}`);
      outsiders.push(page);
    }

    // c. Admin de la paroisse : validation, Annuler, Échap, puis approbation.
    const admin = await harness.open();
    await loginAs(admin, "test-admin-paroisse");
    await openQueue(admin);
    const card = requestCard(admin, request.reference);
    await expect(card).toContainText(`${request.firstName} ${request.lastName}`);
    await card.scrollIntoViewIfNeeded();
    await shot(admin, "c-01-file-admin");

    const approve = card.getByRole("button", { name: "Approuver et créer" });
    const dialog = admin.getByRole("dialog", { name: "Approuver et créer le compte ?" });
    await approve.click();
    await expect(card.getByText("Erreur : choisissez la section réelle avant de décider.")).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await card.getByLabel("Section réelle *").selectOption({ label: sectionName });
    await approve.click();
    await expect(dialog).toBeVisible();
    await shot(admin, "c-02-confirmation-approbation");
    await dialog.getByRole("button", { name: "Annuler" }).click();
    await expect(dialog).toBeHidden();
    await approve.click();
    await expect(dialog).toBeVisible();
    await admin.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    expect(await requestStatus(request.id), "Annuler et Échap ne décident rien").toMatchObject({ status: "PENDING", createdAccountId: null });

    await approve.click();
    const decision = admin.waitForRequest((sent) => sent.method() === "POST" && Boolean(sent.headers()["next-action"]));
    await dialog.getByRole("button", { name: "Confirmer l’approbation" }).click();
    const outcome = card.getByRole("status");
    await expect(outcome).toContainText("Compte créé · matricule :");
    // Le compteur baisse sans rechargement, la carte décidée reste affichée : une carte de plus que de dossiers à examiner.
    // Un autre test peut déposer une demande dans cette paroisse au même moment : aucun nombre fixe n'est attendu.
    const cards = admin.getByRole("region", { name: "Demandes à examiner" }).getByRole("article");
    await expect.poll(async () => await cards.count() - Number((await queueCounter(admin).innerText()).match(/\d+/)![0]), { message: "la carte décidée ne compte plus" }).toBe(1);
    // Le contrôle de périmètre précède celui du statut : le rejeu doit être refusé.
    const replies = await replayAs(await decision, outsiders);
    expect.soft(replies, "action forcée par autre-paroisse puis autre-doyenne : refus attendu").toEqual([expect.stringContaining(refused), expect.stringContaining(refused)]);

    await expectDecisionButtonsGone(card);
    await expect(card.getByText("Compte créé", { exact: true })).toBeVisible();
    const username = (await outcome.locator("strong").innerText()).replace(/^.*matricule :\s*/, "").trim();
    const temporarySecret = (await outcome.locator("code").innerText()).trim();
    expect(username).toMatch(/^CVAV-\d{4}-\d{6}$/);
    expect(temporarySecret.length).toBeGreaterThanOrEqual(16);
    await admin.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: baseUrl });
    await outcome.getByRole("button", { name: "Copier le mot de passe" }).click();
    await expect(outcome.getByText("Copié", { exact: true })).toBeVisible();
    expect(await admin.evaluate(() => navigator.clipboard.readText())).toBe(temporarySecret);
    await shot(admin, "c-03-secret-temporaire");

    const { rows: [approved] } = await db.query(`
      SELECT pr.status, a.username, a."passwordChangeRequired", a.status AS "accountStatus", a.id AS "accountId", p.id AS "personId",
             p."firstName", p."lastName", to_char(p."birthDate", 'YYYY-MM-DD') AS "birthDate", p.phone
      FROM pre_registrations pr JOIN accounts a ON a.id = pr."createdAccountId" JOIN persons p ON p.id = a."personId"
      WHERE pr.id = $1`, [request.id]);
    expect(approved, "l’approbation doit créer un compte lié à la demande").toBeTruthy();
    expect(approved).toMatchObject({
      status: "ACCOUNT_CREATED", username, passwordChangeRequired: true, accountStatus: "ACTIVE",
      firstName: request.firstName, lastName: request.lastName, birthDate: request.birthDate, phone: request.phone,
    });
    const { rows: roles } = await db.query(`SELECT r.code, ur."scopeType", ur."scopeId" FROM user_roles ur JOIN roles r ON r.id = ur."roleId" WHERE ur."accountId" = $1 AND ur."endDate" IS NULL`, [approved.accountId]);
    expect(roles).toEqual([{ code: "MILITANT", scopeType: "SELF", scopeId: approved.personId }]);
    const { rows: memberships } = await db.query(`SELECT m."paroisseId", s.name AS section FROM memberships m JOIN sections s ON s.id = m."sectionId" WHERE m."personId" = $1 AND m."isActive"`, [approved.personId]);
    expect(memberships).toEqual([{ paroisseId: parishId, section: sectionName }]);
    const { rows: audits } = await db.query(`SELECT a.username, (l.before::text || l.after::text) LIKE $2 AS "leaksSecret" FROM audit_logs l JOIN accounts a ON a.id = l."accountId" WHERE l."entityId" = $1 AND l.action = 'APPROVE_AND_CREATE_ACCOUNT'`, [request.id, `%${temporarySecret}%`]);
    expect.soft(audits, "approbation auditée au nom de l’admin, sans le secret").toEqual([{ username: "test-admin-paroisse", leaksSecret: false }]);

    // Après actualisation, la demande quitte la file et le secret n’est plus affiché.
    await openQueue(admin);
    await expect(admin.getByText(request.reference)).toHaveCount(0);
    await expect(admin.getByText(temporarySecret)).toHaveCount(0);

    // d. Première connexion : secret temporaire → nouveau mot de passe → espace militant.
    const member = await harness.open();
    await login(member, baseUrl, username, temporarySecret);
    await member.waitForURL(/\/change-password$/);
    await expect(member.getByRole("heading", { name: "Choisissez votre mot de passe" })).toBeVisible();
    await shot(member, "d-01-changement-secret");
    const newSecret = `Qa-${randomBytes(9).toString("base64url")}-2026`;
    await member.getByLabel("Nouveau mot de passe").fill(newSecret);
    await member.getByLabel("Confirmer le mot de passe").fill(newSecret);
    await member.getByRole("button", { name: "Enregistrer et continuer" }).click();
    await member.waitForURL((url) => url.pathname !== "/change-password");
    expect(new URL(member.url()).pathname, "redirection directe vers l’espace militant").toBe("/militant/dashboard");
    await expect(member.getByRole("heading", { name: `Bonjour, ${request.firstName}.`, level: 1 })).toBeVisible();
    await shot(member, "d-02-espace-militant");
    const { rows: [changed] } = await db.query(`SELECT a."passwordChangeRequired", (SELECT count(*)::int FROM audit_logs l WHERE l."entityId" = a.id AND l.action = 'INITIAL_PASSWORD_CHANGED') AS audited FROM accounts a WHERE a.id = $1`, [approved.accountId]);
    expect(changed).toEqual({ passwordChangeRequired: false, audited: 1 });

    // L’ancien secret est refusé, le nouveau ouvre directement l’espace militant.
    const again = await harness.open();
    await login(again, baseUrl, username, temporarySecret);
    await expect(again.getByText("Numéro de membre ou mot de passe incorrect.").first()).toBeVisible();
    expect(new URL(again.url()).pathname).toBe("/login");
    await shot(again, "d-03-ancien-secret-refuse");
    // Matricule tapé en minuscules : accepté quand même.
    await login(again, baseUrl, username.toLowerCase(), newSecret);
    await again.waitForURL(/\/militant\/dashboard/);
  } finally {
    await closeHarness(harness);
  }
});

test("l’admin du doyenné refuse une demande de son doyenné, avec un motif obligatoire", async ({ browser }) => {
  test.setTimeout(240_000);
  const harness = e2eHarness(browser, baseUrl);
  try {
    const request = await submitPreRegistration(await harness.open(), "e");
    expect(request).toMatchObject({ status: "PENDING", possibleDuplicate: false });
    const deanery = await harness.open();
    await loginAs(deanery, "test-admin-doyenne");
    await openQueue(deanery);
    const card = requestCard(deanery, request.reference);
    await expect(card).toBeVisible();
    await deanery.setViewportSize({ width: 1280, height: 800 });
    await shot(deanery, "e-03-file-doyenne", "desktop");
    await deanery.setViewportSize({ width: 360, height: 800 });

    // Sans motif : erreur sous le champ, focus dessus, aucune boîte ni décision.
    const reject = card.getByRole("button", { name: "Refuser la demande" });
    const reason = card.getByLabel(/Motif de décision/);
    const dialog = deanery.getByRole("dialog", { name: "Refuser cette demande ?" });
    await reason.fill("   ");
    await reject.click();
    await expect(card.getByText("Erreur : indiquez le motif du refus (au moins 5 caractères).")).toBeVisible();
    await expect(reason).toHaveAttribute("aria-invalid", "true");
    await expect(reason).toBeFocused();
    await expect(dialog).toHaveCount(0);
    await shot(deanery, "e-04-motif-manquant");
    expect(await requestStatus(request.id)).toMatchObject({ status: "PENDING" });

    const motive = "Identité non confirmée par la paroisse";
    await reason.fill(motive);
    await reject.click();
    await expect(dialog).toContainText(`Motif : « ${motive} »`);
    await shot(deanery, "e-05-confirmation-refus");
    await dialog.getByRole("button", { name: "Confirmer le refus" }).click();
    await expect(card.getByRole("status")).toContainText(`Demande ${request.reference} refusée.`);
    await expect(card.getByText("Refusée", { exact: true })).toBeVisible();
    await expectDecisionButtonsGone(card);
    await shot(deanery, "e-06-refus");

    expect(await requestStatus(request.id)).toMatchObject({ status: "REJECTED", decisionNote: motive, createdAccountId: null });
    const { rows: [people] } = await db.query(`SELECT count(*)::int AS n FROM persons WHERE "firstName" = $1 AND "lastName" = $2`, [request.firstName, request.lastName]);
    expect(people.n).toBe(0);
    const { rows: audits } = await db.query(`SELECT a.username, l.after->>'note' AS note FROM audit_logs l JOIN accounts a ON a.id = l."accountId" WHERE l."entityId" = $1 AND l.action = 'REJECT'`, [request.id]);
    expect.soft(audits, "refus audité au nom de l’admin du doyenné, avec le motif").toEqual([{ username: "test-admin-doyenne", note: motive }]);
  } finally {
    await closeHarness(harness);
  }
});

test("changement de paroisse : doyenné puis paroisse, et le parcours choisi résiste à une erreur", async ({ browser }) => {
  test.setTimeout(240_000);
  const harness = e2eHarness(browser, baseUrl);
  try {
    const { rows: [destination] } = await db.query(`SELECT p.id, p.name, p."doyenneId", d.name AS deanery, (SELECT count(*)::int FROM paroisses o WHERE o."doyenneId" = d.id AND o."isActive") AS siblings
      FROM paroisses p JOIN doyennes d ON d.id = p."doyenneId" WHERE p."isActive" AND p.id LIKE 'paroisse-%' AND d.id <> (SELECT "doyenneId" FROM paroisses WHERE id = $1) ORDER BY p.id LIMIT 1`, [parishId]);
    const { rows: [origin] } = await db.query(`SELECT "doyenneId" FROM paroisses WHERE id = $1`, [parishId]);
    const identity = newIdentity();
    const page = await harness.open();
    await page.goto(`${baseUrl}/pre-inscription`);
    await page.getByRole("radio", { name: /Changement de paroisse/ }).check();
    await page.getByLabel("Prénom(s) *").fill("A");
    await page.getByLabel("Nom *").fill(identity.lastName);
    await page.getByLabel("Date de naissance *").fill(identity.birthDate);
    await page.getByLabel("Sexe *").selectOption(identity.sex);
    await page.getByLabel("Téléphone de contact *").fill(identity.phone);
    await page.getByLabel("Doyenné de provenance").selectOption(origin.doyenneId);
    await page.getByLabel("Paroisse de provenance *").selectOption(parishId);
    await page.getByLabel("Matricule actuel (si vous le connaissez)").fill("cvav-2026-999999");
    // Choisir un doyenné ne laisse que ses paroisses ; en changer vide le choix.
    const requested = page.getByLabel("Paroisse de destination *");
    await page.getByLabel("Doyenné de destination").selectOption(destination.doyenneId);
    await expect(requested.locator("option:not([disabled])")).toHaveCount(destination.siblings);
    await requested.selectOption(destination.id);
    await page.getByLabel("Doyenné de destination").selectOption(origin.doyenneId);
    await expect(requested).toHaveValue("");
    await page.getByLabel("Doyenné de destination").selectOption(destination.doyenneId);
    await requested.selectOption(destination.id);
    await page.getByLabel(/Je confirme l’exactitude/).check();

    const send = page.getByRole("button", { name: "Envoyer la demande" });
    const summary = page.getByRole("alert").filter({ hasText: "La demande n’a pas été envoyée" });
    await send.click();
    await expect(summary.getByRole("link", { name: /^Prénom/ })).toBeVisible();
    const expectKept = async () => {
      await expect(page.getByRole("radio", { name: /Changement de paroisse/ })).toBeChecked();
      await expect(page.getByLabel("Paroisse de provenance *")).toHaveValue(parishId);
      await expect(page.getByLabel("Doyenné de destination")).toHaveValue(destination.doyenneId);
      await expect(requested).toHaveValue(destination.id);
    };
    await expectKept();
    await expect(page.getByLabel("Matricule actuel (si vous le connaissez)")).toHaveValue("cvav-2026-999999");
    await page.getByLabel("Prénom(s) *").fill(identity.firstName);

    // Matricule trop court : l'erreur va sous son champ, et là seulement.
    const memberNumber = page.getByLabel("Matricule actuel (si vous le connaissez)");
    await memberNumber.fill("abc");
    await send.click();
    await expect(memberNumber).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByLabel("Paroisse de provenance *")).toHaveAttribute("aria-invalid", "false");
    await expectKept();
    await shot(page, "g-01-changement-erreur");
    await memberNumber.fill("cvav-2026-999999");
    await send.click();
    const confirmation = page.getByRole("status").filter({ hasText: "Merci. Votre demande est enregistrée." });
    await expect(confirmation).toBeVisible();
    const reference = (await confirmation.locator("strong.font-mono").innerText()).trim();
    const { rows: [request] } = await db.query(`SELECT id, kind, "originParishId", "originMemberNumber", "requestedParishId" FROM pre_registrations WHERE "referenceCode" = $1`, [reference]);
    created.requestIds.push(request.id);
    created.references.push(reference);
    expect(request).toMatchObject({ kind: "TRANSFER", originParishId: parishId, originMemberNumber: "CVAV-2026-999999", requestedParishId: destination.id });

    // La file du diocèse montre les deux paroisses, chacune avec son doyenné.
    const diocese = await harness.open();
    await loginAs(diocese, "test-super-admin");
    await openQueue(diocese);
    const card = requestCard(diocese, reference);
    for (const label of ["Paroisse de provenance", "Paroisse de destination"]) await expect(card.getByText(label, { exact: true })).toBeVisible();
    await expect(card).toContainText(destination.name);
    await expect(card.getByText(/^Doyenné /)).toHaveCount(2);
    await shot(diocese, "g-02-file-changement");
  } finally {
    await closeHarness(harness);
  }
});

test("le lien d’une paroisse présélectionne cette paroisse et son doyenné", async ({ browser }) => {
  const harness = e2eHarness(browser, baseUrl);
  try {
    const page = await harness.open();
    await page.goto(`${baseUrl}/paroisses/${parishId}`);
    await page.getByRole("link", { name: /adhésion|rejoindre|pré-inscription/i }).first().click();
    await expect(page.getByLabel("Paroisse souhaitée *")).toHaveValue(parishId);
    await expect(page.getByLabel("Doyenné *", { exact: true })).not.toHaveValue("");

    const { rows: [deanery] } = await db.query(`SELECT "doyenneId" FROM paroisses WHERE id = $1`, [parishId]);
    await page.goto(`${baseUrl}/doyennes/${deanery.doyenneId}`);
    await page.getByRole("link", { name: "Demander une adhésion" }).first().click();
    await expect(page.getByLabel("Doyenné *", { exact: true })).toHaveValue(deanery.doyenneId);
    await expect(page.getByLabel("Paroisse souhaitée *")).toHaveValue("");
  } finally {
    await harness.close();
  }
});

test("changement de paroisse sans matricule : refusé tant qu’une fonction reste, puis validé par le diocèse et la paroisse quittée prévenue", async ({ browser }) => {
  test.setTimeout(240_000);
  const harness = e2eHarness(browser, baseUrl);
  try {
    // Membre mineur existant de la paroisse de provenance, responsable de sa section,
    // avec un représentant connu et une inscription à une activité à venir (préparés en base).
    const identity = { ...newIdentity(), birthDate: "2013-06-01" };
    const { rows: [member] } = await db.query(`
      WITH p AS (INSERT INTO persons (id, "firstName", "lastName", "birthDate", sex, phone, "updatedAt") VALUES (gen_random_uuid()::text, $1, $2, $3::date, 'F', $4, now()) RETURNING id),
           a AS (INSERT INTO accounts (id, "personId", username, "passwordHash", status) SELECT gen_random_uuid()::text, p.id, $5, 'inutilisable', 'ACTIVE' FROM p RETURNING id, "personId"),
           s AS (SELECT id FROM sections WHERE "paroisseId" = $6 AND name = $7),
           m AS (INSERT INTO memberships (id, "personId", "paroisseId", "sectionId", "pastoralYear") SELECT gen_random_uuid()::text, a."personId", $6, s.id, '2026-2027' FROM a, s RETURNING id),
           r AS (INSERT INTO user_roles (id, "accountId", "roleId", "scopeType", "scopeId") SELECT gen_random_uuid()::text, a.id, (SELECT id FROM roles WHERE code = 'CHEF'), 'SECTION', s.id FROM a, s RETURNING id)
      SELECT a.id AS "accountId", m.id AS "membershipId", r.id AS "roleId" FROM a, m, r`,
      [identity.firstName, identity.lastName, identity.birthDate, identity.phone, `QA-TR-${identity.firstName.slice(2)}`, parishId, sectionName]);
    created.accountIds.push(member.accountId);
    const { rows: [{ personId }] } = await db.query(`SELECT "personId" FROM accounts WHERE id = $1`, [member.accountId]);
    await db.query(`INSERT INTO tutors (id, "minorPersonId", "firstName", "lastName", phone, relationship) VALUES (gen_random_uuid()::text, $1, 'Tuteur', 'Connu', '+225 0700000001', 'Mère')`, [personId]);
    const activityId = `qa-depart-${identity.firstName.slice(2)}`;
    created.activityIds.push(activityId);
    await db.query(`INSERT INTO activities (id, name, "activityTypeId", "startDate", "endDate", "scopeType", "scopeId", status, "rosterMode", "rosterStatus", "updatedAt")
      VALUES ($1, 'Sortie QA à venir', (SELECT id FROM activity_types ORDER BY id LIMIT 1), now() + interval '30 days', now() + interval '30 days 2 hours', 'PAROISSE', $2, 'PLANNED', 'EXPLICIT', 'OPEN', now())`, [activityId, parishId]);
    await db.query(`INSERT INTO activity_participants (id, "activityId", "personId", status, "registeredAt", "updatedAt") VALUES (gen_random_uuid()::text, $1, $2, 'REGISTERED', now(), now())`, [activityId, personId]);
    const { rows: [destination] } = await db.query(`
      SELECT p.id, p.name, p."doyenneId" FROM paroisses p WHERE p."isActive" AND p.id LIKE 'paroisse-%' AND p."doyenneId" <> (SELECT "doyenneId" FROM paroisses WHERE id = $1)
        AND EXISTS (SELECT 1 FROM sections s WHERE s."paroisseId" = p.id AND s."isActive") ORDER BY p.id LIMIT 1`, [parishId]);
    const { rows: [origin] } = await db.query(`SELECT "doyenneId", name FROM paroisses WHERE id = $1`, [parishId]);

    const page = await harness.open();
    await page.goto(`${baseUrl}/pre-inscription`);
    await page.getByRole("radio", { name: /Changement de paroisse/ }).check();
    await page.getByLabel("Prénom(s) *").fill(identity.firstName);
    await page.getByLabel("Nom *").fill(identity.lastName);
    await page.getByLabel("Date de naissance *").fill(identity.birthDate);
    await page.getByLabel("Sexe *").selectOption(identity.sex);
    await page.getByLabel("Téléphone de contact *").fill(newPhone());
    // Le formulaire propose un autre représentant : il ne doit pas remplacer celui de la fiche.
    await page.locator("#guardianFirstName").fill("Autre");
    await page.locator("#guardianLastName").fill("Representant");
    await page.locator("#guardianPhone").fill("+225 0700000002");
    await page.locator("#guardianRelationship").selectOption("Père");
    await page.getByLabel("Doyenné de provenance").selectOption(origin.doyenneId);
    await page.getByLabel("Paroisse de provenance *").selectOption(parishId);
    await expect(page.getByLabel("Matricule actuel (si vous le connaissez)")).not.toHaveAttribute("required");
    await page.getByLabel("Doyenné de destination").selectOption(destination.doyenneId);
    await page.getByLabel("Paroisse de destination *").selectOption(destination.id);
    await page.getByLabel(/Je confirme l’exactitude/).check();
    await page.getByRole("button", { name: "Envoyer la demande" }).click();
    const reference = (await page.getByRole("status").locator("strong.font-mono").innerText()).trim();
    const { rows: [request] } = await db.query(`SELECT id, status, "originMemberNumber" FROM pre_registrations WHERE "referenceCode" = $1`, [reference]);
    created.requestIds.push(request.id);
    created.references.push(reference);
    expect(request, "sans matricule, le dossier part en arbitrage diocésain").toMatchObject({ status: "ARBITRATION", originMemberNumber: null });

    const diocese = await harness.open();
    await loginAs(diocese, "test-super-admin");
    await openQueue(diocese);
    const card = requestCard(diocese, reference);
    await expect(card.getByText("Matricule : non indiqué")).toBeVisible();
    const chooser = card.getByLabel("Fiche de la personne qui change de paroisse *");
    await expect(card.getByRole("button", { name: "Valider le changement" }), "aucune validation sans fiche désignée").toBeDisabled();
    const decide = async () => {
      await chooser.selectOption({ index: 1 });
      await card.getByLabel("Section réelle *").selectOption({ index: 1 });
      await card.getByLabel(/Motif de décision/).fill("Identité vérifiée par le diocèse");
      await card.getByRole("button", { name: "Valider le changement" }).click();
      await diocese.getByRole("dialog").getByRole("button", { name: "Confirmer le changement" }).click();
    };
    await decide();
    // Le message nomme la paroisse quittée : c'est son administrateur (ou le diocèse) qui retire la fonction.
    await expect(card.getByText(`encore des fonctions dans la paroisse ${origin.name}`)).toBeVisible();
    await shot(diocese, "h-01-fonction-restante");
    expect(await requestStatus(request.id), "rien n’est validé tant qu’une fonction reste").toMatchObject({ status: "ARBITRATION", createdAccountId: null });

    // Le rôle est retiré (dans « Comptes et accès ») : la validation passe.
    await db.query(`UPDATE user_roles SET "endDate" = now() WHERE id = $1`, [member.roleId]);
    await openQueue(diocese);
    await decide();
    await expect.poll(async () => (await requestStatus(request.id)).status).toBe("ACCOUNT_CREATED");
    const { rows: [old] } = await db.query(`SELECT "isActive", "endDate" FROM memberships WHERE id = $1`, [member.membershipId]);
    expect(old.isActive, "l’adhésion de provenance est close").toBe(false);
    const { rows: [contact] } = await db.query(`SELECT p.phone FROM persons p JOIN accounts a ON a."personId" = p.id WHERE a.id = $1`, [member.accountId]);
    expect(contact.phone, "les coordonnées de la fiche ne sont pas remplacées par celles de la demande").toBe(identity.phone);
    expect(old.endDate, "avec sa date de fin").not.toBeNull();
    const { rows: [now] } = await db.query(`SELECT count(*)::int AS n FROM memberships m JOIN accounts a ON a."personId" = m."personId" WHERE a.id = $1 AND m."isActive" AND m."paroisseId" = $2`, [member.accountId, destination.id]);
    expect(now.n, "nouvelle adhésion dans la paroisse de destination").toBe(1);
    const { rows: notices } = await db.query(`SELECT message, "targetLink" FROM notifications WHERE type = 'PRE_REGISTRATION_TRANSFER_OUT' AND message LIKE $1`, [`%${reference}%`]);
    expect(notices.length, "la paroisse quittée est prévenue").toBeGreaterThan(0);
    expect(notices[0]).toMatchObject({ message: expect.stringContaining(destination.name), targetLink: null });
    const { rows: tutors } = await db.query(`SELECT "firstName", phone FROM tutors WHERE "minorPersonId" = $1`, [personId]);
    expect(tutors, "le représentant connu n’est pas remplacé par celui du formulaire").toEqual([{ firstName: "Tuteur", phone: "+225 0700000001" }]);
    const { rows: [participation] } = await db.query(`SELECT status, "withdrawnAt" FROM activity_participants WHERE "activityId" = $1 AND "personId" = $2`, [activityId, personId]);
    expect(participation.status, "retiré de l’activité à venir de la paroisse quittée").toBe("WITHDRAWN");
    expect(participation.withdrawnAt).not.toBeNull();
    const { rows: [audit] } = await db.query(`SELECT after FROM audit_logs WHERE "entityId" = $1 AND action = 'TRANSFER_APPROVE'`, [request.id]);
    expect(audit.after, "le journal garde la provenance et l’adhésion close").toMatchObject({ originParishId: parishId, closedMembershipId: member.membershipId });
  } finally {
    await closeHarness(harness);
  }
});

test("une adhésion validée sur une fiche déjà connue garde son téléphone et son e-mail", async ({ browser }) => {
  test.setTimeout(180_000);
  const harness = e2eHarness(browser, baseUrl);
  try {
    // Demande sans e-mail, puis la même personne est saisie au panel avant la décision.
    const request = await submitPreRegistration(await harness.open(), "k");
    const { rows: [person] } = await db.query(`INSERT INTO persons (id, "firstName", "lastName", "birthDate", sex, phone, email, "updatedAt") VALUES (gen_random_uuid()::text, $1, $2, $3::date, 'F', '+225 0700000003', 'fiche.connue@example.org', now()) RETURNING id`,
      [request.firstName, request.lastName, request.birthDate]);
    created.personIds.push(person.id);

    const admin = await harness.open();
    await loginAs(admin, "test-admin-paroisse");
    await openQueue(admin);
    const card = requestCard(admin, request.reference);
    await card.getByLabel("Section réelle *").selectOption({ label: sectionName });
    await card.getByRole("button", { name: "Approuver et créer" }).click();
    await admin.getByRole("dialog", { name: "Approuver et créer le compte ?" }).getByRole("button", { name: "Confirmer l’approbation" }).click();
    await expect.poll(async () => (await requestStatus(request.id)).status).toBe("ACCOUNT_CREATED");
    const { rows: [after] } = await db.query(`SELECT phone, email FROM persons WHERE id = $1`, [person.id]);
    expect(after, "coordonnées de la fiche conservées, rien d’effacé").toEqual({ phone: "+225 0700000003", email: "fiche.connue@example.org" });
  } finally {
    await closeHarness(harness);
  }
});

test("revenir à « Nouvelle adhésion » n’envoie aucune provenance", async ({ browser }) => {
  test.setTimeout(120_000);
  const harness = e2eHarness(browser, baseUrl);
  try {
    const identity = newIdentity();
    const page = await harness.open();
    await page.goto(`${baseUrl}/pre-inscription`);
    await page.getByRole("radio", { name: /Changement de paroisse/ }).check();
    await chooseParish(page, "originParishId", parishId);
    await page.getByRole("radio", { name: /Nouvelle adhésion/ }).check();
    await page.getByLabel("Prénom(s) *").fill(identity.firstName);
    await page.getByLabel("Nom *").fill(identity.lastName);
    await page.getByLabel("Date de naissance *").fill(identity.birthDate);
    await page.getByLabel("Sexe *").selectOption(identity.sex);
    await page.getByLabel("Téléphone de contact *").fill(identity.phone);
    await chooseParish(page, "requestedParishId", parishId);
    await page.getByLabel(/Je confirme l’exactitude/).check();
    await page.getByRole("button", { name: "Envoyer la demande" }).click();
    await expect(page.getByText("Merci. Votre demande est enregistrée.")).toBeVisible();
    const reference = (await page.getByRole("status").locator("strong.font-mono").innerText()).trim();
    const { rows: [request] } = await db.query(`SELECT id, kind, "originParishId" FROM pre_registrations WHERE "referenceCode" = $1`, [reference]);
    created.requestIds.push(request.id);
    created.references.push(reference);
    expect(request).toMatchObject({ kind: "NEW_MEMBER", originParishId: null });
  } finally {
    await closeHarness(harness);
  }
});

test("un doublon part en arbitrage diocésain : seuls les SUPER_ADMIN sont notifiés et la décision exige un motif", async ({ browser }) => {
  test.setTimeout(240_000);
  const harness = e2eHarness(browser, baseUrl);
  try {
    const { rows: [known] } = await db.query(`SELECT p."firstName", p."lastName", to_char(p."birthDate", 'YYYY-MM-DD') AS "birthDate", p.sex FROM accounts a JOIN persons p ON p.id = a."personId" WHERE a.username = $1`, ["test-target-militant"]);
    if (!known) throw new Error("Fixture test-target-militant absente.");
    const request = await submitPreRegistration(await harness.open(), "f", { ...known, phone: newPhone() });
    expect(request).toMatchObject({ status: "ARBITRATION", possibleDuplicate: true });

    const { rows: recipients } = await db.query(`
      SELECT a.username, EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur."roleId" WHERE ur."accountId" = a.id AND r.code = 'SUPER_ADMIN' AND ur."endDate" IS NULL) AS "superAdmin"
      FROM notifications n JOIN accounts a ON a.id = n."accountId" WHERE n.message LIKE $1`, [`%${request.reference}%`]);
    expect.soft(recipients.map((row) => row.username), "test-super-admin notifié").toContain("test-super-admin");
    expect.soft(recipients.filter((row) => !row.superAdmin), "aucun destinataire hors SUPER_ADMIN").toEqual([]);

    const diocese = await harness.open();
    await loginAs(diocese, "test-super-admin");
    await openQueue(diocese);
    const card = requestCard(diocese, request.reference);
    await expect(card).toBeVisible();
    await card.getByLabel("Section réelle *").selectOption({ label: sectionName });
    await card.getByRole("button", { name: "Ce n’est pas un doublon" }).click();
    await expect(card.getByText("Erreur : indiquez le motif de la décision d’arbitrage (au moins 5 caractères).")).toBeVisible();
    await expect(card.getByLabel(/Motif de décision/)).toBeFocused();
    await expect(diocese.getByRole("dialog")).toHaveCount(0);
    await shot(diocese, "f-03-arbitrage-motif-manquant");
    expect(await requestStatus(request.id), "aucune décision sans motif").toMatchObject({ status: "ARBITRATION", createdAccountId: null });
  } finally {
    await closeHarness(harness);
  }
});
