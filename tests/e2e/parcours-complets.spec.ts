import { randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import { expect as baseExpect, test, type Browser, type Page } from "@playwright/test";
import { assertTestDatabaseUrl } from "../../scripts/test-db-guard";
import { expectCleanPage } from "../support/admin-panel";
import { e2eHarness, login } from "../support/e2e-harness";
import { insertTestSession, TEST_SESSION_COOKIE } from "../support/test-session";

// Parcours joués de bout en bout, en cliquant et en saisissant comme un utilisateur,
// pour ce que les autres fichiers ne couvrent pas encore. La base sert de témoin.
const databaseUrl = process.env.TEST_DATABASE_URL;
const baseUrl = process.env.TEST_BASE_URL;
const password = process.env.CVAV_TEST_PASSWORD;
assertTestDatabaseUrl(databaseUrl);
if (!databaseUrl || !baseUrl || !password) throw new Error("Configuration E2E de test incomplète.");

// Le serveur de test tourne en mode dev : la première visite d’une page la compile.
const expect = baseExpect.configure({ timeout: 30_000 });
test.setTimeout(300_000);
// Sans délai d'action, un bouton masqué fait attendre jusqu'à la fin du test.
test.use({ actionTimeout: 30_000 });
const db = new pg.Client({ connectionString: databaseUrl });
const mobile = { width: 360, height: 800 };
const desktop = { width: 1280, height: 900 };
const both = [mobile, desktop];
const shots = "test-results/parcours";
const cathedrale = "paroisse-doyenne-mgr-alphonse-kirmann-cathedrale-christ-roi";
const testSection = "Section de test";

// Tout ce que ce fichier crée, supprimé à la fin.
const created = { personIds: [] as string[], requestIds: [] as string[], references: [] as string[], certificateRequestIds: [] as string[], accessRequestIds: [] as string[], emails: [] as string[] };
let place: { deaneryId: string; foreignDeaneryId: string; foreignParishId: string; foreignSectionId: string; militantId: string; militantPhone: string | null; militantEmail: string | null };

const letters = (count = 6) => Array.from(randomBytes(count), (byte) => String.fromCharCode(97 + (byte % 26))).join("");
const phone = () => `+225 07${Array.from(randomBytes(8), (byte) => String(byte % 10)).join("")}`;
const pad = (value: number) => String(value).padStart(2, "0");
const yearsAgo = (years: number) => { const date = new Date(); date.setFullYear(date.getFullYear() - years); return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`; };
const inFuture = () => `${new Date().getFullYear() + 1}-01-15`;

test.beforeAll(async () => {
  await db.connect();
  const { rows: [parish] } = await db.query(`SELECT "doyenneId" FROM paroisses WHERE id = $1`, [cathedrale]);
  const { rows: [foreign] } = await db.query(`SELECT s.id, s."paroisseId", p."doyenneId" FROM sections s JOIN paroisses p ON p.id = s."paroisseId" WHERE s.id = 'test-foreign-section-cvav'`);
  const { rows: [militant] } = await db.query(`SELECT p.id, p.phone, p.email FROM accounts a JOIN persons p ON p.id = a."personId" WHERE a.username = 'test-militant'`);
  place = { deaneryId: parish.doyenneId, foreignDeaneryId: foreign.doyenneId, foreignParishId: foreign.paroisseId, foreignSectionId: foreign.id, militantId: militant.id, militantPhone: militant.phone, militantEmail: militant.email };
});

test.afterAll(async () => {
  const { rows: requests } = await db.query(`SELECT "createdAccountId" FROM pre_registrations WHERE id = ANY($1)`, [created.requestIds]);
  const { rows: requestPeople } = await db.query(`SELECT "personId" FROM accounts WHERE id = ANY($1)`, [requests.map((row) => row.createdAccountId).filter(Boolean)]);
  // Une fiche rattachée par arbitrage est déjà dans personIds : sans doublon.
  const personIds = [...new Set([...created.personIds, ...requestPeople.map((row) => row.personId)])];
  const { rows: accounts } = await db.query(`SELECT id FROM accounts WHERE "personId" = ANY($1)`, [personIds]);
  const accountIds = accounts.map((row) => row.id);
  const { rows: certificateRequests } = await db.query(`SELECT id FROM certificate_requests WHERE id = ANY($1) OR "requesterId" = ANY($2) OR "createdById" = ANY($2)`, [created.certificateRequestIds, personIds]);
  const certificateIds = certificateRequests.map((row) => row.id);
  const entityIds = [...personIds, ...accountIds, ...created.requestIds, ...certificateIds, ...created.accessRequestIds];
  await db.query(`DELETE FROM audit_logs WHERE "accountId" = ANY($1) OR "entityId" = ANY($2)`, [accountIds, entityIds]);
  await db.query(`DELETE FROM notifications WHERE "accountId" = ANY($1) OR message LIKE ANY($2) OR "targetLink" LIKE ANY($3)`, [accountIds, created.references.map((reference) => `%${reference}%`), created.accessRequestIds.map((id) => `%${id}`)]);
  await db.query(`DELETE FROM certificates WHERE "certificateRequestId" = ANY($1)`, [certificateIds]);
  await db.query(`DELETE FROM certificate_requests WHERE id = ANY($1)`, [certificateIds]);
  await db.query(`DELETE FROM pre_registrations WHERE id = ANY($1)`, [created.requestIds]);
  await db.query(`DELETE FROM account_access_requests WHERE id = ANY($1)`, [created.accessRequestIds]);
  for (const table of ["sessions", "membership_cards", "user_roles", "auth_identities", "account_invitations", "recovery_accesses"]) await db.query(`DELETE FROM ${table} WHERE "accountId" = ANY($1)`, [accountIds]);
  await db.query(`DELETE FROM accounts WHERE id = ANY($1)`, [accountIds]);
  for (const [table, column] of [["memberships", "personId"], ["tutors", "minorPersonId"], ["person_registry_entries", "personId"], ["grade_histories", "personId"]]) {
    await db.query(`DELETE FROM ${table} WHERE "${column}" = ANY($1)`, [personIds]);
  }
  await db.query(`DELETE FROM persons WHERE id = ANY($1)`, [personIds]);
  await db.query(`DELETE FROM public_contact_requests WHERE email = ANY($1)`, [created.emails]);
  await db.query(`DELETE FROM newsletter_subscriptions WHERE email = ANY($1)`, [created.emails]);
  await db.query(`UPDATE persons SET phone = $2, email = $3 WHERE id = $1`, [place.militantId, place.militantPhone, place.militantEmail]);
  await db.end();
});

type Harness = ReturnType<typeof e2eHarness>;

/** Onglets d'un test : erreurs de console et réponses 5xx relevées jusqu'à la fermeture. */
async function withHarness(browser: Browser, viewport: typeof mobile, work: (harness: Harness & { tab: (username?: string) => Promise<Page> }) => Promise<void>) {
  const harness = e2eHarness(browser, baseUrl!, viewport);
  const failures: string[] = [];
  const tab = async (username?: string) => {
    const page = await harness.open();
    page.on("response", (response) => { if (response.status() >= 500) failures.push(`${response.status()} ${response.url().replace(baseUrl!, "")}`); });
    if (username) {
      const { rows: [account] } = await db.query(`SELECT id, "sessionVersion" FROM accounts WHERE username = $1`, [username]);
      const { token } = await insertTestSession((sql, params) => db.query(sql, params), account);
      await page.context().addCookies([{ name: TEST_SESSION_COOKIE, value: token, url: baseUrl! }]);
    }
    return page;
  };
  try {
    await work(Object.assign(harness, { tab }));
  } finally {
    await harness.close();
    expect.soft(harness.errors, "aucune erreur de console ni de rendu").toEqual([]);
    expect.soft(failures, "aucune réponse 5xx").toEqual([]);
  }
}

async function open(page: Page, path: string) {
  const response = await page.goto(`${baseUrl}${path}`);
  expect(response?.status(), path).toBeLessThan(400);
  await page.waitForLoadState("networkidle");
}

const shot = (page: Page, name: string) => page.screenshot({ path: `${shots}/${name}.png`, fullPage: true, caret: "initial" });

/** Le formulaire envoie sans les contrôles du navigateur, pour lire les erreurs du serveur. */
const skipBrowserChecks = (page: Page) => page.locator("form").filter({ has: page.locator("button[type=submit], button:not([type])") }).evaluateAll((forms) => forms.forEach((form) => { (form as HTMLFormElement).noValidate = true; }));

/** L'erreur s'affiche sous son champ, qui la référence et se déclare invalide. */
async function expectFieldError(page: Page, id: string, suffix: "error" | "erreur", text?: string | RegExp) {
  const error = page.locator(`#${id}-${suffix}`);
  await expect(error, `erreur sous ${id}`).toBeVisible();
  if (text) await expect(error).toContainText(text);
  await expect(page.locator(`#${id}`)).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator(`#${id}`)).toHaveAttribute("aria-describedby", new RegExp(`${id}-${suffix}`));
}

async function trackRequest(reference: string) {
  const { rows: [row] } = await db.query(`SELECT * FROM pre_registrations WHERE "referenceCode" = $1`, [reference]);
  expect(row, `pré-inscription ${reference} en base`).toBeTruthy();
  created.requestIds.push(row.id);
  created.references.push(reference);
  return row;
}

async function readReference(page: Page) {
  const confirmation = page.getByRole("status").filter({ hasText: "Merci. Votre demande est enregistrée." });
  await expect(confirmation).toBeVisible();
  return trackRequest((await confirmation.locator("strong.font-mono").innerText()).trim());
}

/** Identité d'une personne nouvelle, déjà membre d'une paroisse, avec un identifiant en capitales. */
async function insertMember(parishId: string, sectionId: string) {
  const personId = randomUUID();
  const identity = { firstName: `Qa${letters()}`, lastName: `Membre${letters(3)}`, birthDate: yearsAgo(25), username: `QA-${letters(8).toUpperCase()}` };
  await db.query(`INSERT INTO persons (id, "firstName", "lastName", "birthDate", sex, phone, status, "createdAt", "updatedAt") VALUES ($1,$2,$3,$4,'F',$5,'ACTIVE',now(),now())`, [personId, identity.firstName, identity.lastName, identity.birthDate, phone()]);
  await db.query(`INSERT INTO memberships (id, "personId", "paroisseId", "sectionId", "pastoralYear", "isActive", "startDate") VALUES ($1,$2,$3,$4,'2026-2027',true,now() - interval '1 year')`, [randomUUID(), personId, parishId, sectionId]);
  await db.query(`INSERT INTO accounts (id, "personId", username, "passwordHash", status, "sessionVersion", "passwordChangeRequired", "createdAt") VALUES ($1,$2,$3,'x','ACTIVE',1,false,now())`, [randomUUID(), personId, identity.username]);
  created.personIds.push(personId);
  return { personId, ...identity };
}

async function fillPreRegistration(page: Page, identity: { firstName: string; lastName: string; birthDate: string; phone?: string }) {
  await page.locator("#firstName").fill(identity.firstName);
  await page.locator("#lastName").fill(identity.lastName);
  await page.locator("#birthDate").fill(identity.birthDate);
  await page.locator("#sex").selectOption("F");
  await page.locator("#phone").fill(identity.phone ?? phone());
}

// ─── 1. Portail public ──────────────────────────────────────────────────────

test("portail public : chaque page, ses liens et les boutons « Demander une adhésion », en 360 px et en bureau", async ({ browser }) => {
  await withHarness(browser, mobile, async ({ tab }) => {
    const page = await tab();
    for (const path of ["/", "/paroisses", `/doyennes/${place.deaneryId}`, `/paroisses/${cathedrale}`, "/pre-inscription", "/legal/cgu", "/legal/confidentialite", "/login", "/forgot-password", "/acces-secours"]) {
      await open(page, path);
      await expectCleanPage(page, both);
      // L'annuaire ne montre plus d'indice de confiance (« 3 sur 5 confirmées », pastilles, légende) ni de sources datées.
      if (/^\/(paroisses|doyennes)/.test(path)) expect.soft(await page.locator("body").innerText(), `aucune mention de confiance sur ${path}`).not.toMatch(/\d+\s+sur\s+\d+|confirmées?\b|indice de confiance|Source\s*:|année pastorale \d{4}/i);
    }
    // Chaque lien interne de l'accueil (en-tête, pied de page, contenu) répond.
    await open(page, "/");
    const links = [...new Set(await page.locator("a[href^='/']").evaluateAll((items) => items.map((item) => item.getAttribute("href")!.split("#")[0]!).filter(Boolean)))];
    for (const link of links) expect.soft((await page.request.get(`${baseUrl}${link}`)).status(), `lien ${link}`).toBeLessThan(400);

    // Le bandeau se ferme sur un choix, puis le lien du pied de page le rouvre sur les options.
    await page.getByRole("button", { name: "Continuer" }).click();
    await expect(page.getByRole("button", { name: "Refuser l’optionnel" })).toBeHidden();
    await page.getByRole("button", { name: "Préférences de confidentialité" }).click();
    await expect(page.getByRole("button", { name: "Options", exact: true }), "les préférences de confidentialité s’ouvrent").toHaveAttribute("aria-expanded", "true");
    await shot(page, "public-preferences-confidentialite");

    // Depuis une paroisse : paroisse et doyenné préchoisis ; depuis un doyenné : le doyenné seul.
    for (const viewport of both) {
      await page.setViewportSize(viewport);
      await open(page, `/paroisses/${cathedrale}`);
      await page.getByRole("link", { name: /Demander une adhésion/ }).filter({ visible: true }).first().click();
      await page.waitForURL(/\/pre-inscription\?paroisse=/);
      await expect(page.locator("#requestedParishId")).toHaveValue(cathedrale);
      await expect(page.locator("#requestedParishId-doyenne")).toHaveValue(place.deaneryId);
      await open(page, `/doyennes/${place.deaneryId}`);
      await page.getByRole("link", { name: /Demander une adhésion/ }).filter({ visible: true }).first().click();
      await page.waitForURL(/\/pre-inscription\?doyenne=/);
      await expect(page.locator("#requestedParishId-doyenne")).toHaveValue(place.deaneryId);
      await expect(page.locator("#requestedParishId")).toHaveValue("");
      await expect(page.locator("#requestedParishId")).toBeEnabled();
    }
  });
});

test("portail public : le message de contact et l’inscription à la lettre d’information sont enregistrés", async ({ browser }) => {
  await withHarness(browser, mobile, async ({ tab }) => {
    const page = await tab();
    const email = `qa.${letters()}@exemple.ci`;
    created.emails.push(email);
    await open(page, "/#contact");
    await page.getByRole("button", { name: "Refuser l’optionnel" }).click();
    await page.getByLabel("Nom et prénom").fill("Visiteur Essai");
    await page.locator("#contact-email").fill(email);
    await page.getByLabel("Motif").selectOption("OTHER");
    await page.getByLabel("Votre message").fill("Bonjour, je voudrais des renseignements sur le mouvement.");
    await page.getByLabel(/J’accepte que le diocèse utilise/).check();
    await page.getByRole("button", { name: "Envoyer le message" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Votre message a bien été transmis" })).toBeVisible();
    const { rows: contacts } = await db.query(`SELECT subject FROM public_contact_requests WHERE email = $1`, [email]);
    expect(contacts).toEqual([{ subject: "OTHER" }]);

    await page.getByLabel("Adresse e-mail").fill(email);
    await page.getByLabel("J’accepte de recevoir les nouvelles du mouvement.").check();
    await page.getByRole("button", { name: "S’inscrire" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Inscription enregistrée." })).toBeVisible();
    const { rows: subscriptions } = await db.query(`SELECT status FROM newsletter_subscriptions WHERE email = $1`, [email]);
    expect(subscriptions).toEqual([{ status: "ACTIVE" }]);
  });
});

test("formulaires publics sans adresse IP transmise : contact et lettre acceptés plusieurs fois, même avec un cookie de changement de mot de passe", async ({ browser }) => {
  // Contexte nu, sans X-Forwarded-For : c'est ce que reçoit next dev en local.
  const context = await browser.newContext({ baseURL: baseUrl });
  try {
    const email = `qa.${letters()}@exemple.ci`;
    created.emails.push(email);
    // Un cookie de changement de mot de passe ne doit pas fermer les formulaires publics.
    const setup = await browser.newContext({ baseURL: baseUrl });
    await setup.addCookies([{ name: "cvav_setup", value: randomBytes(16).toString("hex"), url: baseUrl! }]);
    expect.soft((await setup.request.post("/api/public/newsletter", { data: { email, consent: true } })).status(), "lettre avec cvav_setup").toBe(201);
    await setup.close();
    for (let attempt = 1; attempt <= 6; attempt++) {
      const response = await context.request.post("/api/public/contact", { data: { fullName: "Visiteur Essai", email, subject: "OTHER", message: `Demande de renseignements numéro ${attempt}.`, consent: true } });
      expect.soft(response.status(), `message ${attempt}`).toBe(201);
    }
    for (let attempt = 1; attempt <= 4; attempt++) {
      const response = await context.request.post("/api/public/newsletter", { data: { email, consent: true } });
      expect.soft(response.status(), `lettre ${attempt}`).toBe(201);
    }
    expect.soft((await db.query(`SELECT count(*)::int AS n FROM public_contact_requests WHERE email = $1`, [email])).rows[0].n).toBe(6);
  } finally {
    await context.close();
  }
});

// ─── 2. Pré-inscription ─────────────────────────────────────────────────────

test("pré-inscription : chaque erreur sous son champ, le parcours et les choix gardés, puis envoi par la touche Entrée", async ({ browser }) => {
  await withHarness(browser, mobile, async ({ tab }) => {
    const page = await tab();
    await open(page, "/pre-inscription");
    await skipBrowserChecks(page);

    // a. Tout vide
    await page.getByRole("button", { name: "Envoyer la demande" }).click();
    for (const id of ["firstName", "lastName", "birthDate", "sex", "phone", "requestedParishId", "consent"]) await expectFieldError(page, id, "error");
    await expect(page.getByRole("alert").filter({ hasText: "La demande n’a pas été envoyée" })).toBeVisible();
    await shot(page, "preinscription-erreurs-vides");

    // b. Changement de paroisse, au clavier ; prénom trop long, e-mail invalide.
    await page.locator("#kind").focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("radio", { name: /Changement de paroisse/ })).toBeChecked();
    await page.locator("#originParishId-doyenne").selectOption(place.deaneryId);
    await page.locator("#originParishId").selectOption(cathedrale);
    await page.locator("#requestedParishId-doyenne").selectOption(place.foreignDeaneryId);
    await page.locator("#requestedParishId").selectOption(place.foreignParishId);
    const lastName = `Essai${letters(3)}`;
    await fillPreRegistration(page, { firstName: "x", lastName, birthDate: yearsAgo(20) });
    await page.locator("#firstName").evaluate((input: HTMLInputElement, value) => { input.value = value; }, "A".repeat(81));
    await page.locator("#email").fill("pas-une-adresse");
    await page.locator("#consent").check();
    await page.getByRole("button", { name: "Envoyer la demande" }).click();
    await expectFieldError(page, "firstName", "error", "2 caractères au moins");
    await expectFieldError(page, "email", "error");
    // La saisie et les choix restent.
    await expect(page.getByRole("radio", { name: /Changement de paroisse/ })).toBeChecked();
    await expect(page.locator("#originParishId-doyenne")).toHaveValue(place.deaneryId);
    await expect(page.locator("#originParishId")).toHaveValue(cathedrale);
    await expect(page.locator("#requestedParishId-doyenne")).toHaveValue(place.foreignDeaneryId);
    await expect(page.locator("#requestedParishId")).toHaveValue(place.foreignParishId);
    await expect(page.locator("#lastName")).toHaveValue(lastName);
    await expect(page.locator("#email")).toHaveValue("pas-une-adresse");
    await expect(page.locator("#consent")).toBeChecked();
    await shot(page, "preinscription-erreurs-saisie-gardee");

    // c. Date de naissance dans le futur
    await page.locator("#firstName").fill(`Qa${letters()}`);
    await page.locator("#email").fill("");
    await page.locator("#birthDate").fill(inFuture());
    await page.getByRole("button", { name: "Envoyer la demande" }).click();
    await expectFieldError(page, "birthDate", "error", "date de naissance valide");

    // d. Corrigé, envoyé par Entrée depuis le téléphone.
    await page.locator("#birthDate").fill(yearsAgo(20));
    await page.locator("#phone").press("Enter");
    const request = await readReference(page);
    expect(request).toMatchObject({ kind: "TRANSFER", originParishId: cathedrale, requestedParishId: place.foreignParishId, lastName, originMemberNumber: null });
  });
});

test("pré-inscription : la carte surlignée suit la radio cochée, même après rechargement ; la paroisse attend le doyenné", async ({ browser }) => {
  await withHarness(browser, mobile, async ({ tab }) => {
    const page = await tab();
    await open(page, "/pre-inscription");
    const cards = page.locator("label:has(input[name='kind'])");
    const highlight = await cards.filter({ has: page.locator("input:checked") }).evaluate((label) => getComputedStyle(label).backgroundColor);
    // Radio cochée, cartes surlignées et champs de provenance doivent dire la même chose.
    const state = () => cards.evaluateAll((labels, lit) => ({
      checked: labels.map((label) => label.querySelector("input")!).filter((input) => input.checked).map((input) => input.value),
      lit: labels.filter((label) => getComputedStyle(label).backgroundColor === lit).map((label) => label.querySelector("input")!.value),
      origin: Boolean(document.getElementById("originParishId")?.checkVisibility()),
    }), highlight);
    await expect.poll(state).toEqual({ checked: ["NEW_MEMBER"], lit: ["NEW_MEMBER"], origin: false });
    await cards.filter({ hasText: "Changement de paroisse" }).click();
    await expect.poll(state).toEqual({ checked: ["TRANSFER"], lit: ["TRANSFER"], origin: true });
    await shot(page, "preinscription-carte-changement");
    await page.reload();
    await page.waitForLoadState("networkidle");
    const after = await state();
    expect(after.checked, "une seule radio cochée après rechargement").toHaveLength(1);
    await expect.poll(state, "après rechargement").toEqual({ checked: after.checked, lit: after.checked, origin: after.checked[0] === "TRANSFER" });

    // La paroisse est désactivée sans doyenné, puis ne liste que les paroisses du doyenné choisi.
    await cards.filter({ hasText: "Nouvelle adhésion" }).click();
    const parish = page.locator("#requestedParishId");
    await expect(parish).toBeDisabled();
    await expect(parish.locator("option").first()).toHaveText("Choisissez d’abord le doyenné");
    await expect(page.locator("#requestedParishId-doyenne option[value='']")).toBeDisabled();
    await page.locator("#requestedParishId-doyenne").selectOption(place.deaneryId);
    await expect(parish).toBeEnabled();
    await expect(parish.locator("optgroup")).toHaveCount(0);
    const { rows } = await db.query(`SELECT id FROM paroisses WHERE "doyenneId" = $1 AND "isActive"`, [place.deaneryId]);
    const offered = await parish.locator("option:not([disabled])").evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value));
    expect(offered.sort(), "seules les paroisses du doyenné").toEqual(rows.map((row) => row.id).sort());
    await parish.selectOption(cathedrale);
    await page.locator("#requestedParishId-doyenne").selectOption(place.foreignDeaneryId);
    await expect(parish, "changer de doyenné vide la paroisse").toHaveValue("");
  });
});

test("pré-inscription d’un mineur : le représentant légal est demandé puis enregistré", async ({ browser }) => {
  await withHarness(browser, desktop, async ({ tab }) => {
    const page = await tab();
    await open(page, `/pre-inscription?paroisse=${cathedrale}`);
    await fillPreRegistration(page, { firstName: `Qa${letters()}`, lastName: `Jeune${letters(3)}`, birthDate: yearsAgo(12) });
    await expect(page.getByRole("heading", { name: "Parent ou représentant légal" })).toBeVisible();
    await skipBrowserChecks(page);
    await page.locator("#consent").check();
    await page.getByRole("button", { name: "Envoyer la demande" }).click();
    await expectFieldError(page, "guardianFirstName", "error", "parent ou tuteur");
    await page.locator("#guardianFirstName").fill("Awa");
    await page.locator("#guardianLastName").fill("Parente");
    await page.locator("#guardianPhone").fill(phone());
    await page.locator("#guardianRelationship").selectOption("Mère");
    await page.locator("#guardianEmail").fill("awa.parente@exemple.ci");
    await expectCleanPage(page, [desktop]);
    await page.getByRole("button", { name: "Envoyer la demande" }).click();
    const request = await readReference(page);
    expect(request).toMatchObject({ kind: "NEW_MEMBER", requestedParishId: cathedrale, guardianFirstName: "Awa", guardianLastName: "Parente", guardianRelationship: "Mère", guardianEmail: "awa.parente@exemple.ci" });
  });
});

test("changement de paroisse avec matricule, saisi en minuscules : la personne est reconnue, pas d’arbitrage", async ({ browser }) => {
  const member = await insertMember(cathedrale, (await db.query(`SELECT id FROM sections WHERE name = $1 AND "paroisseId" = $2`, [testSection, cathedrale])).rows[0].id);
  await withHarness(browser, mobile, async ({ tab }) => {
    const page = await tab();
    await open(page, "/pre-inscription");
    await page.getByRole("radio", { name: /Changement de paroisse/ }).check();
    await fillPreRegistration(page, member);
    await page.locator("#originParishId-doyenne").selectOption(place.deaneryId);
    await page.locator("#originParishId").selectOption(cathedrale);
    await page.getByLabel(/Matricule actuel/).fill(member.username.toLowerCase());
    await page.locator("#requestedParishId-doyenne").selectOption(place.foreignDeaneryId);
    await page.locator("#requestedParishId").selectOption(place.foreignParishId);
    await page.locator("#consent").check();
    await expectCleanPage(page, [mobile]);
    await page.getByRole("button", { name: "Envoyer la demande" }).click();
    const request = await readReference(page);
    expect(request).toMatchObject({ kind: "TRANSFER", status: "PENDING", possibleDuplicate: false, matchedPersonId: member.personId });
  });
});

// ─── 3. Connexion ───────────────────────────────────────────────────────────

test("connexion : mot de passe oublié, puis déconnexion de l’administrateur et du militant", async ({ browser }) => {
  await withHarness(browser, mobile, async ({ tab }) => {
    const page = await tab();
    const since = new Date();
    await open(page, "/login");
    await page.getByRole("link", { name: /Mot de passe oublié/ }).click();
    await page.waitForURL(/\/forgot-password/);
    await page.getByLabel("Numéro de membre").fill("test-militant");
    await page.getByRole("button", { name: "Demander l’aide d’un administrateur" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Si votre numéro correspond" })).toContainText("la demande a été transmise");
    const { rows: accessRequests } = await db.query(`SELECT id FROM account_access_requests WHERE "submittedIdentifier" = 'TEST-MILITANT' AND "createdAt" >= $1`, [since]);
    created.accessRequestIds.push(...accessRequests.map((row) => row.id));
    expect(accessRequests).toHaveLength(1);

    // Administrateur : menu du téléphone, puis le panel redemande la connexion.
    await login(page, baseUrl!, "test-admin-paroisse", password!);
    await page.waitForURL(/\/admin\/dashboard/);
    await page.locator("summary", { hasText: /^Menu$/ }).click();
    await page.getByRole("button", { name: "Se déconnecter" }).filter({ visible: true }).click();
    await page.waitForURL((url) => !url.pathname.startsWith("/admin"));
    await page.goto(`${baseUrl}/admin/dashboard`);
    await expect(page).toHaveURL(/\/login/);

    // Militant : son espace doit aussi permettre de se déconnecter.
    const member = await tab();
    await login(member, baseUrl!, "test-militant", password!);
    await member.waitForURL(/\/militant\/dashboard/);
    await expect(member.getByRole("heading", { level: 1 })).toBeVisible();
    const logout = member.getByRole("button", { name: /Se déconnecter/ }).or(member.getByRole("link", { name: /Se déconnecter/ }));
    await member.getByText("Navigation de mon espace").click();
    await shot(member, "militant-espace-mobile");
    await expect(logout.filter({ visible: true }), "bouton « Se déconnecter » dans l’espace militant").toHaveCount(1);
    await logout.filter({ visible: true }).click();
    await member.waitForURL((url) => !url.pathname.startsWith("/militant"));
    await member.goto(`${baseUrl}/militant/dashboard`);
    await expect(member).toHaveURL(/\/login/);
  });
});

test("mot de passe oublié : la paroisse ne peut pas prendre le compte d’un administrateur au-dessus d’elle, le diocèse aide tout l’encadrement", async ({ browser }) => {
  const passwordOf = async (username: string) => (await db.query(`SELECT "passwordHash" AS hash FROM accounts WHERE username = $1`, [username])).rows[0].hash as string;
  const ask = async (username: string) => {
    const id = randomUUID();
    await db.query(`INSERT INTO account_access_requests (id, "submittedIdentifier", status, "createdAt", "updatedAt") VALUES ($1,$2,'NEW',now(),now())`, [id, username]);
    created.accessRequestIds.push(id);
    return id;
  };
  const giveRole = (username: string, code: string, scopeType: string, scopeId: string) => db.query(
    `INSERT INTO user_roles (id, "accountId", "roleId", "scopeType", "scopeId", "startDate") SELECT $1, a.id, r.id, $4::"ScopeType", $5, now() - interval '1 day' FROM accounts a, roles r WHERE a.username = $2 AND r.code = $3`, [randomUUID(), username, code, scopeType, scopeId]);
  const { rows: [{ id: sectionId }] } = await db.query(`SELECT id FROM sections WHERE name = $1 AND "paroisseId" = $2`, [testSection, cathedrale]);
  const member = await insertMember(cathedrale, sectionId);
  // Administrateur du doyenné, et simple membre de la cathédrale.
  const superior = await insertMember(cathedrale, sectionId);
  await giveRole(superior.username, "ADMIN_DOYENNE", "DOYENNE", place.deaneryId);
  // Aumônier sans paroisse : seul le diocèse peut l'aider.
  const chaplain = await insertMember(cathedrale, sectionId);
  await db.query(`DELETE FROM memberships WHERE "personId" = $1`, [chaplain.personId]);
  await giveRole(chaplain.username, "AUMONIER_DOYENNE", "DOYENNE", place.deaneryId);
  const memberRequest = await ask(member.username);
  const superiorRequest = await ask(superior.username);
  await ask(chaplain.username);

  await withHarness(browser, desktop, async ({ tab }) => {
    const parish = await tab("test-admin-paroisse");
    await open(parish, "/admin/access-requests");
    const row = (page: Page, username: string) => page.getByRole("listitem").filter({ hasText: username });
    // Requête falsifiée : le formulaire du membre, avec le numéro de la demande du supérieur.
    const form = row(parish, member.username).locator("form").filter({ has: parish.getByRole("checkbox") });
    await form.locator("input[name=id]").evaluate((input, id) => { (input as HTMLInputElement).value = id; }, superiorRequest);
    await form.getByRole("checkbox").check();
    await form.getByRole("button", { name: "Donner un nouveau mot de passe" }).click();
    await expect(row(parish, member.username).getByRole("alert").or(row(parish, member.username).getByRole("status"))).toBeVisible();
    expect(await passwordOf(superior.username), "le mot de passe du supérieur n’a pas changé").toBe("x");
    await open(parish, "/admin/access-requests");
    await expect(row(parish, superior.username)).toHaveCount(0);
    await row(parish, member.username).getByRole("checkbox").check();
    await row(parish, member.username).getByRole("button", { name: "Donner un nouveau mot de passe" }).click();
    await expect(row(parish, member.username).getByRole("status")).toContainText("Nouveau mot de passe temporaire");
    expect(await passwordOf(member.username)).not.toBe("x");
    expect((await db.query(`SELECT status FROM account_access_requests WHERE id = $1`, [memberRequest])).rows[0].status).toBe("CLOSED");

    const diocese = await tab("test-super-admin");
    await open(diocese, "/admin/access-requests");
    for (const { username } of [superior, chaplain]) {
      await row(diocese, username).getByRole("checkbox").check();
      await row(diocese, username).getByRole("button", { name: "Donner un nouveau mot de passe" }).click();
      await expect(row(diocese, username).getByRole("status")).toContainText("Nouveau mot de passe temporaire");
      expect(await passwordOf(username), username).not.toBe("x");
    }
  });
});

// ─── 4. Panel ───────────────────────────────────────────────────────────────

test("inscrire un membre : majeur par la paroisse, doublon signalé, mineur par le diocèse avec son tuteur", async ({ browser }) => {
  const adult = { firstName: `Qa${letters()}`, lastName: `Adulte${letters(3)}`, birthDate: yearsAgo(30) };
  const fillIdentity = async (page: Page, identity: typeof adult) => {
    await page.getByLabel("Prénom(s)", { exact: true }).fill(identity.firstName);
    await page.getByLabel("Nom", { exact: true }).fill(identity.lastName);
    await page.getByLabel("Date de naissance").fill(identity.birthDate);
    await page.getByLabel("Sexe").selectOption("M");
    await page.locator("#phone").fill(phone());
  };
  await withHarness(browser, mobile, async ({ tab }) => {
    const page = await tab("test-admin-paroisse");
    await open(page, "/admin/personnes/nouvelle");
    await expectCleanPage(page, both);
    await page.setViewportSize(mobile);
    await fillIdentity(page, adult);
    await page.getByRole("button", { name: "Inscrire le membre" }).click();
    const result = page.getByRole("status").filter({ hasText: "Membre inscrit" });
    await expect(result).toBeVisible();
    const username = (await result.locator("code").first().innerText()).trim();
    const { rows: [person] } = await db.query(`SELECT p.id, m."paroisseId", m."isActive", a.username FROM persons p JOIN memberships m ON m."personId" = p.id JOIN accounts a ON a."personId" = p.id WHERE p."firstName" = $1 AND p."lastName" = $2`, [adult.firstName, adult.lastName]);
    created.personIds.push(person.id);
    expect(person).toMatchObject({ paroisseId: cathedrale, isActive: true, username });
    await shot(page, "inscrire-membre-cree");

    await page.getByRole("link", { name: "Inscrire un autre membre" }).click();
    await fillIdentity(page, adult);
    await page.getByRole("button", { name: "Inscrire le membre" }).click();
    await expect(page.getByRole("alert").getByRole("link", { name: `Ouvrir la fiche de ${adult.firstName} ${adult.lastName}` })).toBeVisible();
    await expect(page.getByLabel("Nom", { exact: true })).toHaveValue(adult.lastName);
    const { rows: [count] } = await db.query(`SELECT count(*)::int AS n FROM persons WHERE "firstName" = $1 AND "lastName" = $2`, [adult.firstName, adult.lastName]);
    expect(count.n, "rien n’est créé pour un doublon").toBe(1);
  });

  await withHarness(browser, desktop, async ({ tab }) => {
    const page = await tab("test-super-admin");
    const minor = { firstName: `Qa${letters()}`, lastName: `Enfant${letters(3)}`, birthDate: yearsAgo(10) };
    await open(page, "/admin/personnes/nouvelle");
    await fillIdentity(page, minor);
    await expect(page.getByRole("heading", { name: "Parent ou tuteur" })).toBeVisible();
    await page.locator("#doyenne").selectOption(place.deaneryId);
    await page.locator("#parishId").selectOption(cathedrale);
    await skipBrowserChecks(page);
    await page.getByRole("button", { name: "Inscrire le membre" }).click();
    await expectFieldError(page, "guardianFirstName", "erreur");
    await expect(page.locator("#parishId")).toHaveValue(cathedrale);
    await page.getByLabel("Prénom(s) du tuteur").fill("Koffi");
    await page.getByLabel("Nom du tuteur").fill("Tuteur");
    await page.getByLabel("Téléphone du tuteur").fill(phone());
    await page.getByLabel("Lien avec le jeune").selectOption("Père");
    await expectCleanPage(page, [desktop]);
    await page.getByRole("button", { name: "Inscrire le membre" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Membre inscrit" })).toBeVisible();
    const { rows: [child] } = await db.query(`SELECT p.id, t."firstName" AS tutor, t.relationship FROM persons p LEFT JOIN tutors t ON t."minorPersonId" = p.id WHERE p."firstName" = $1`, [minor.firstName]);
    created.personIds.push(child.id);
    expect(child).toMatchObject({ tutor: "Koffi", relationship: "Père" });
  });
});

test("comptes et accès : le diocèse crée un compte d’aumônier, puis retire le rôle après Annuler et Échap", async ({ browser }) => {
  const staff = { firstName: `Qa${letters()}`, lastName: `Aumonier${letters(3)}` };
  await withHarness(browser, desktop, async ({ tab }) => {
    const page = await tab("test-super-admin");
    await open(page, "/admin/acces");
    await page.getByRole("link", { name: "Créer un compte" }).click();
    await page.waitForURL(/\/admin\/acces\/nouveau/);
    await expectCleanPage(page, both);
    await page.setViewportSize(desktop);
    await page.getByLabel("Prénom(s)", { exact: true }).fill(staff.firstName);
    await page.getByLabel("Nom", { exact: true }).fill(staff.lastName);
    await page.getByLabel("Date de naissance").fill(yearsAgo(45));
    await page.getByLabel("Sexe").selectOption("M");
    await page.locator("#targetRole").selectOption({ label: "Aumônier paroissial" });
    await page.locator("#targetScopeId").selectOption(cathedrale);
    await page.getByRole("button", { name: "Créer le compte" }).click();
    const result = page.getByRole("status").filter({ hasText: "Compte créé" });
    await expect(result).toBeVisible();
    await expect(result.getByText("Mot de passe provisoire")).toBeVisible();
    const { rows: [holder] } = await db.query(`SELECT p.id, ur.id AS "userRoleId", r.code, ur."scopeId", ur."endDate" FROM persons p JOIN accounts a ON a."personId" = p.id JOIN user_roles ur ON ur."accountId" = a.id JOIN roles r ON r.id = ur."roleId" WHERE p."firstName" = $1`, [staff.firstName]);
    created.personIds.push(holder.id);
    expect(holder).toMatchObject({ code: "AUMONIER_PAROISSE", scopeId: cathedrale, endDate: null });

    await page.getByRole("link", { name: "Voir les comptes" }).click();
    await page.getByLabel("Chercher une personne").fill(staff.lastName);
    await page.getByRole("button", { name: "Chercher", exact: true }).click();
    const remove = page.getByRole("button", { name: new RegExp(`Retirer ce rôle : ${staff.firstName}`) });
    const dialog = page.getByRole("dialog", { name: "Retirer ce rôle ?" });
    const endDate = async () => (await db.query(`SELECT "endDate" FROM user_roles WHERE id = $1`, [holder.userRoleId])).rows[0].endDate;
    await remove.click();
    await dialog.getByRole("button", { name: "Annuler" }).click();
    await expect(dialog).toBeHidden();
    await remove.click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    expect(await endDate(), "Annuler et Échap ne retirent rien").toBeNull();
    await remove.click();
    await shot(page, "comptes-retirer-role");
    await dialog.getByRole("button", { name: "Retirer le rôle" }).click();
    // Pendant l'envoi, le bouton devient « Retrait… » : la base dit quand c'est fait.
    await expect.poll(endDate, { message: "rôle retiré", timeout: 30_000 }).not.toBeNull();
    await expect(page.getByRole("button", { name: /Retirer ce rôle|Retrait…/ }).filter({ hasText: staff.firstName })).toHaveCount(0);
  });
});

test("attestations et cérémonies : la paroisse demande, le diocèse valide une demande et en refuse une avec motif", async ({ browser }) => {
  const { rows: types } = await db.query(`SELECT name, code FROM request_types WHERE code IS NULL OR code NOT LIKE 'ACTIVITY_AUTHORIZATION_%' ORDER BY (code = 'CEREMONY') DESC NULLS LAST, name`);
  const ceremony = types.find((type) => type.code === "CEREMONY");
  const other = types.find((type) => type.code !== "CEREMONY");
  expect(ceremony && other, "types de demande en base").toBeTruthy();
  // Une demande déjà en attente du même type bloquerait la nouvelle.
  await db.query(`DELETE FROM certificate_requests cr USING request_types t WHERE t.id = cr."requestTypeId" AND cr."requesterId" = $1 AND t.name = ANY($2) AND cr.status NOT IN ('APPROVED','ISSUED','REJECTED') AND NOT EXISTS (SELECT 1 FROM certificates c WHERE c."certificateRequestId" = cr.id)`, [place.militantId, [ceremony.name, other.name]]);
  const details = `Cérémonie souhaitée le 14 février, salle paroissiale, ${letters()}`;
  const ask = async (page: Page, type: string, text?: string) => {
    await open(page, "/admin/demandes");
    await page.getByRole("link", { name: "Nouvelle demande" }).click();
    await page.getByLabel("Nom, téléphone ou identifiant").fill("Militant Test");
    await page.getByRole("button", { name: "Chercher", exact: true }).click();
    await page.getByRole("link", { name: /Militant Test/ }).first().click();
    await page.getByLabel("Type de demande").selectOption({ label: type });
    if (text === undefined) {
      await skipBrowserChecks(page);
      await page.getByRole("button", { name: "Envoyer la demande" }).click();
      await expectFieldError(page, "details", "erreur", "date souhaitée");
      await expect(page.getByLabel("Type de demande")).toHaveValue(/.+/);
      return;
    }
    await page.getByLabel(/Précisions/).fill(text);
    await page.getByRole("button", { name: "Envoyer la demande" }).click();
    await expect(page.getByRole("status").filter({ hasText: "envoyée" })).toBeVisible();
    const { rows: [request] } = await db.query(`SELECT cr.id, cr.status FROM certificate_requests cr JOIN request_types t ON t.id = cr."requestTypeId" WHERE cr."requesterId" = $1 AND t.name = $2 ORDER BY cr."createdAt" DESC LIMIT 1`, [place.militantId, type]);
    created.certificateRequestIds.push(request.id);
    return request.id as string;
  };
  await withHarness(browser, mobile, async ({ tab }) => {
    const parish = await tab("test-admin-paroisse");
    await ask(parish, ceremony.name);
    await expectCleanPage(parish, both);
    await parish.setViewportSize(mobile);
    const approvedId = (await ask(parish, ceremony.name, details))!;
    const refusedDetails = `Pour son dossier de fin d’année, ${letters()}`;
    const refusedId = (await ask(parish, other.name, refusedDetails))!;

    const diocese = await tab("test-super-admin");
    await open(diocese, "/admin/demandes");
    await expectCleanPage(diocese, both);
    await diocese.setViewportSize(mobile);
    const approvedItem = diocese.getByRole("listitem").filter({ hasText: details });
    await approvedItem.getByRole("button", { name: "Valider la demande" }).click();
    // La demande quitte « à décider » : la confirmation doit rester après ce rechargement.
    await expect(approvedItem).toHaveCount(0);
    await expect(diocese.getByText(/^Demande validée/)).toBeVisible();
    const refusedItem = diocese.getByRole("listitem").filter({ hasText: refusedDetails });
    await refusedItem.getByText("Refuser", { exact: true }).click();
    const motive = "Le grade n’est pas encore obtenu";
    await refusedItem.getByLabel("Motif du refus").fill(motive);
    await refusedItem.getByRole("button", { name: "Confirmer le refus" }).click();
    await expect(refusedItem).toHaveCount(0);
    await expect(diocese.getByText("Demande refusée.")).toBeVisible();
    const status = async (id: string) => (await db.query(`SELECT status, "decisionNote" FROM certificate_requests WHERE id = $1`, [id])).rows[0];
    expect(["APPROVED", "ISSUED"]).toContain((await status(approvedId)).status);
    expect(await status(refusedId)).toMatchObject({ status: "REJECTED", decisionNote: motive });

    await open(parish, "/admin/demandes?status=TOUTES");
    await expect(parish.getByRole("listitem").filter({ hasText: refusedDetails })).toContainText(`Motif du refus : ${motive}`);
  });
});

test("pré-inscription : le responsable propose une section, la paroisse valide la proposition", async ({ browser }) => {
  await withHarness(browser, mobile, async ({ tab }) => {
    const visitor = await tab();
    const identity = { firstName: `Qa${letters()}`, lastName: `Propose${letters(3)}`, birthDate: yearsAgo(19) };
    await open(visitor, `/pre-inscription?paroisse=${cathedrale}`);
    await fillPreRegistration(visitor, identity);
    await visitor.locator("#consent").check();
    await visitor.getByRole("button", { name: "Envoyer la demande" }).click();
    const request = await readReference(visitor);

    const chef = await tab("test-chef-equipe");
    await open(chef, "/admin/pre-inscriptions");
    const chefCard = chef.getByRole("article").filter({ hasText: request.referenceCode });
    await chefCard.getByLabel("Section réelle *").selectOption({ label: testSection });
    await expectCleanPage(chef, both);
    await chef.setViewportSize(mobile);
    await chefCard.getByRole("button", { name: "Proposer cette section" }).click();
    await expect(chefCard.getByRole("status")).toContainText("Proposition transmise");
    expect((await db.query(`SELECT status FROM pre_registrations WHERE id = $1`, [request.id])).rows[0].status).toBe("PENDING_PROPOSAL");

    const admin = await tab("test-admin-paroisse");
    await open(admin, "/admin/pre-inscriptions");
    const card = admin.getByRole("article").filter({ hasText: request.referenceCode });
    await card.getByRole("button", { name: "Valider la proposition" }).click();
    await admin.getByRole("dialog", { name: "Valider la proposition ?" }).getByRole("button", { name: "Confirmer la validation" }).click();
    await expect(card.getByRole("status")).toContainText("Compte créé · matricule :");
    expect((await db.query(`SELECT status FROM pre_registrations WHERE id = $1`, [request.id])).rows[0].status).toBe("ACCOUNT_CREATED");
  });
});

test("arbitrage : « C’est la même personne » change la personne de paroisse et prévient la paroisse quittée", async ({ browser }) => {
  const member = await insertMember(place.foreignParishId, place.foreignSectionId);
  await withHarness(browser, desktop, async ({ tab }) => {
    const visitor = await tab();
    await open(visitor, `/pre-inscription?paroisse=${cathedrale}`);
    await fillPreRegistration(visitor, member);
    await visitor.locator("#consent").check();
    await visitor.getByRole("button", { name: "Envoyer la demande" }).click();
    const request = await readReference(visitor);
    expect(request.status).toBe("ARBITRATION");

    const diocese = await tab("test-super-admin");
    await open(diocese, "/admin/pre-inscriptions");
    const card = diocese.getByRole("article").filter({ hasText: request.referenceCode });
    await card.getByLabel("Section réelle *").selectOption({ label: testSection });
    await card.getByLabel("Fiche déjà enregistrée qui ressemble").selectOption(member.personId);
    await card.getByLabel(/Motif de décision/).fill("Même personne, vérifiée avec sa paroisse");
    await card.getByRole("button", { name: "C’est la même personne" }).click();
    await diocese.getByRole("dialog", { name: "C’est la même personne ?" }).getByRole("button", { name: "Confirmer" }).click();
    await expect(card.getByRole("status")).toContainText("Rattachée à la fiche existante");
    await shot(diocese, "arbitrage-meme-personne");

    const { rows: memberships } = await db.query(`SELECT "paroisseId", "isActive", "endDate" IS NOT NULL AS closed FROM memberships WHERE "personId" = $1 ORDER BY "startDate"`, [member.personId]);
    expect(memberships).toEqual([{ paroisseId: place.foreignParishId, isActive: false, closed: true }, { paroisseId: cathedrale, isActive: true, closed: false }]);
    const { rows: notified } = await db.query(`SELECT a.username, n."targetLink" FROM notifications n JOIN accounts a ON a.id = n."accountId" WHERE n.type = 'PRE_REGISTRATION_TRANSFER_OUT' AND n.message LIKE $1`, [`%${request.referenceCode}%`]);
    expect(notified.map((row) => row.username), "la paroisse quittée (son doyenné) est prévenue").toContain("test-admin-autre-doyenne");
    expect(notified.every((row) => row.targetLink === null), "notification sans lien").toBe(true);
    expect(notified.map((row) => row.username), "la paroisse d’arrivée n’est pas prévenue de ce départ").not.toContain("test-admin-paroisse");

    // La notification doit se lire dans le panel de la paroisse quittée.
    const left = await tab("test-admin-autre-doyenne");
    await open(left, "/admin/dashboard");
    await shot(left, "notification-paroisse-quittee");
    const notice = left.getByRole("listitem").filter({ hasText: new RegExp(`${member.firstName} ${member.lastName} a rejoint la paroisse`) });
    await expect(notice, "notification visible dans le panel").toBeVisible();
    await notice.getByRole("button", { name: "C’est noté" }).click();
    await expect(notice).toHaveCount(0);
    const { rows: read } = await db.query(`SELECT n.read FROM notifications n JOIN accounts a ON a.id = n."accountId" WHERE a.username = 'test-admin-autre-doyenne' AND n.type = 'PRE_REGISTRATION_TRANSFER_OUT' AND n.message LIKE $1`, [`%${request.referenceCode}%`]);
    expect(read, "notification marquée lue").toEqual([{ read: true }]);
  });
});

test("effectifs par branche : du doyenné à la paroisse, la somme des branches fait le total", async ({ browser }) => {
  // Le premier bloc d'effectifs de la page est celui du lieu affiché.
  const expectBranchesAddUp = async (page: Page, where: string) => {
    const total = Number((await page.locator("strong.tabular-nums").first().innerText()).replace(/\D/g, ""));
    const counts = await page.locator("ul[aria-label^='Branches, ']").first().locator("li").evaluateAll((items) => items.map((item) => Number(item.querySelector("span")!.textContent!.replace(/\D/g, ""))));
    expect(counts.length, `branches affichées, ${where}`).toBeGreaterThan(0);
    expect(counts.reduce((sum, count) => sum + count, 0), `somme des branches, ${where}`).toBe(total);
  };
  await withHarness(browser, mobile, async ({ tab }) => {
    const page = await tab("test-super-admin");
    await open(page, "/admin/organisation");
    await page.locator(`a[href*="/admin/organisation/doyennes/${place.deaneryId}"]`).first().click();
    await page.waitForURL(new RegExp(`/admin/organisation/doyennes/${place.deaneryId}`));
    await expectCleanPage(page, both);
    await expectBranchesAddUp(page, "doyenné");
    await page.locator(`a[href*="/admin/organisation/paroisses/${cathedrale}"]`).first().click();
    await page.waitForURL(new RegExp(`/admin/organisation/paroisses/${cathedrale}`));
    await expectCleanPage(page, both);
    await expectBranchesAddUp(page, "paroisse");
  });
});

// ─── 5. Espace militant ─────────────────────────────────────────────────────

test("espace militant : tableau de bord et profil, avec une erreur sous le champ puis l’enregistrement", async ({ browser }) => {
  await withHarness(browser, mobile, async ({ tab }) => {
    const page = await tab("test-militant");
    await open(page, "/militant/dashboard");
    await expectCleanPage(page, both);
    await page.setViewportSize(mobile);
    await page.getByRole("link", { name: "Mon profil" }).click();
    await page.waitForURL(/\/espace\/profil/);
    await expectCleanPage(page, both);
    await page.setViewportSize(mobile);
    await skipBrowserChecks(page);
    await page.getByLabel("E-mail").fill("pas-une-adresse");
    await page.getByRole("button", { name: "Enregistrer mes coordonnées" }).click();
    await expect(page.locator("label[for='contact-email'] .text-error"), "erreur sous l’e-mail").toBeVisible();
    await shot(page, "profil-erreur-email");
    await expect.soft(page.locator("label[for='contact-email'] .text-error"), "message d’erreur en français").not.toContainText(/invalid/i);
    await expect(page.getByLabel("E-mail"), "la saisie reste après l’erreur").toHaveValue("pas-une-adresse");
    const newPhone = phone();
    await page.getByLabel("E-mail").fill("militant.essai@exemple.ci");
    await page.getByLabel("Téléphone").fill(newPhone);
    await page.getByRole("button", { name: "Enregistrer mes coordonnées" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Vos coordonnées ont été enregistrées." })).toBeVisible();
    expect((await db.query(`SELECT phone, email FROM persons WHERE id = $1`, [place.militantId])).rows[0]).toEqual({ phone: newPhone, email: "militant.essai@exemple.ci" });
  });
});
