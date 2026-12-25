import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../lib/generated/prisma/client";
import { assertTestDatabaseUrl } from "../../scripts/test-db-guard";
import { insertTestSession, TEST_SESSION_COOKIE } from "../support/test-session";
import { openChromePage } from "../support/chrome-page";
import { decidePreRegistrationScript } from "../support/pre-registration-decision";

const databaseUrl = process.env.TEST_DATABASE_URL;
const baseUrl = process.env.TEST_BASE_URL;
const workflowTest = databaseUrl && baseUrl ? test : test.skip;
const SESSION_COOKIE = TEST_SESSION_COOKIE;

assertTestDatabaseUrl(databaseUrl);

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });

async function sessionCookie(username: string) {
  const account = await prisma.account.findUniqueOrThrow({
    where: { username },
    include: {
      person: true,
      userRoles: { where: { endDate: null }, include: { role: true } },
    },
  });
  const { cookie } = await insertTestSession((sql, params) => prisma.$executeRawUnsafe(sql, ...params), account);
  return { account, cookie };
}

async function api(path: string, cookie: string, init?: RequestInit) {
  return fetch(`${baseUrl}${path}`, {
    ...init,
    headers: { Cookie: cookie, ...(init?.body ? { "Content-Type": "application/json" } : {}), ...init?.headers },
  });
}

// Supprime une pré-inscription de test et tout ce que sa décision a créé
// (compte, personne, rôles, appartenance, audit, notifications).
async function deletePreRegistrationChain(registrationIds: string[]) {
  const registrations = await prisma.preRegistration.findMany({ where: { id: { in: registrationIds } }, select: { referenceCode: true, createdAccountId: true } });
  const accountIds = registrations.flatMap((item) => item.createdAccountId ? [item.createdAccountId] : []);
  const personIds = (await prisma.account.findMany({ where: { id: { in: accountIds } }, select: { personId: true } })).map((account) => account.personId);
  await prisma.notification.deleteMany({ where: { OR: [{ accountId: { in: accountIds } }, ...registrations.map((item) => ({ message: { contains: item.referenceCode } }))] } });
  await prisma.auditLog.deleteMany({ where: { OR: [{ accountId: { in: accountIds } }, { entityId: { in: [...registrationIds, ...accountIds] } }] } });
  await prisma.preRegistration.deleteMany({ where: { id: { in: registrationIds } } });
  await prisma.presence.deleteMany({ where: { personId: { in: personIds } } });
  await prisma.activityParticipant.deleteMany({ where: { personId: { in: personIds } } });
  await prisma.membershipCard.deleteMany({ where: { accountId: { in: accountIds } } });
  await prisma.userRole.deleteMany({ where: { accountId: { in: accountIds } } });
  await prisma.account.deleteMany({ where: { id: { in: accountIds } } });
  await prisma.membership.deleteMany({ where: { personId: { in: personIds } } });
  await prisma.tutor.deleteMany({ where: { minorPersonId: { in: personIds } } });
  await prisma.personRegistryEntry.deleteMany({ where: { personId: { in: personIds } } });
  await prisma.person.deleteMany({ where: { id: { in: personIds } } });
}

workflowTest("pré-inscription → décision → compte, activité → présence, demande → attestation", async () => {
  let browser: Awaited<ReturnType<typeof openChromePage>> | undefined;
  let browserFailed = false;
  let registrationId: string | undefined;
  try {
    const parishId = "paroisse-doyenne-mgr-alphonse-kirmann-cathedrale-christ-roi";
    const parish = await prisma.paroisse.findUniqueOrThrow({ where: { id: parishId } });

    // Le formulaire public doit proposer les identifiants de paroisse réellement
    // utilisés par le seed (slugs historiques), sans créer de compte à l'affichage.
    const chef = await sessionCookie("test-chef-equipe");
    const admin = await sessionCookie("test-admin-paroisse");
    const deaneryAdmin = await sessionCookie("test-admin-doyenne");
    const superAdmin = await sessionCookie("test-super-admin");
    const militant = await sessionCookie("test-militant");
    const testPhone = `+225${Date.now()}`;
    const testFirstName = `Test${Date.now()}`;
    const testLastName = "NouvelleAdhesion";

    const testPassword = process.env.CVAV_TEST_PASSWORD;
    assert.ok(testPassword, "CVAV_TEST_PASSWORD doit être chargé depuis .env.test");
    browser = await openChromePage(`${baseUrl}/pre-inscription`);
    await browser.waitForText("Demander à rejoindre le mouvement");
    await browser.waitForHydration();
    // Le doyenné d'abord : la liste des paroisses reste désactivée tant qu'il n'est pas choisi.
    await browser.evaluate(`(async () => {
      const deanery = document.getElementById('requestedParishId-doyenne');
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(deanery, ${JSON.stringify(parish.doyenneId)});
      deanery.dispatchEvent(new Event('change', { bubbles: true }));
      for (let i = 0; i < 100 && document.querySelector('[name="requestedParishId"]').disabled; i++) await new Promise((resolve) => setTimeout(resolve, 50));
    })()`);
    const submittedFields = await browser.evaluate<Record<string, string>>(`(() => {
      const set = (name, value) => {
        const input = document.querySelector('[name="' + name + '"]');
        if (!input) throw new Error('Champ absent: ' + name);
        const proto = input instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(input, value);
        input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
      };
      set('firstName', ${JSON.stringify(testFirstName)}); set('lastName', ${JSON.stringify(testLastName)});
      set('birthDate', '2000-08-05'); set('sex', 'M'); set('phone', ${JSON.stringify(testPhone)});
      set('requestedParishId', ${JSON.stringify(parishId)});
      set('website', '');
      const consent = document.querySelector('[name="consent"]'); consent.checked = true;
      consent.dispatchEvent(new Event('change', { bubbles: true }));
      return Object.fromEntries(new FormData(document.querySelector('form')).entries());
    })()`);
    assert.equal(submittedFields.firstName, testFirstName);
    assert.equal(submittedFields.lastName, testLastName);
    assert.equal(submittedFields.requestedParishId, parishId);
    assert.equal(submittedFields.website, "");
    assert.equal(submittedFields.consent, "on");
    const validity = await browser.evaluate<{ valid: boolean; invalid: Array<{ name: string; value: string; validity: string }> }>(`(() => {
      const form = document.querySelector('form');
      return { valid: form.checkValidity(), invalid: [...form.elements].filter((field) => field.willValidate && !field.checkValidity()).map((field) => ({ name: field.name, value: field.value, validity: field.validationMessage })) };
    })()`);
    assert.deepEqual(validity.invalid, [], `champs navigateur invalides : ${JSON.stringify(validity.invalid)}`);
    // Le contrôle anti-robot ne se charge qu'à l'approche du bas du formulaire.
    await browser.evaluate(`(async () => {
      const form = document.querySelector('form');
      form.scrollIntoView({ block: 'end' });
      for (let i = 0; i < 200 && !form.querySelector('[name="cf-turnstile-response"]')?.value; i++) await new Promise((resolve) => setTimeout(resolve, 50));
      form.requestSubmit(form.querySelector('button[type="submit"]'));
    })()`);
    await browser.waitForText("Votre demande est enregistrée.");
    const pendingRegistration = await prisma.preRegistration.findFirst({ where: { firstName: testFirstName, lastName: testLastName, phone: testPhone } });
    assert.ok(pendingRegistration, "la pré-inscription soumise depuis le formulaire doit être persistée");
    registrationId = pendingRegistration.id;
    assert.equal(pendingRegistration.status, "PENDING");
    assert.equal(pendingRegistration.createdAccountId, null, "aucun compte ne doit exister avant la décision");
    assert.equal(await prisma.person.count({ where: { firstName: testFirstName, lastName: testLastName } }), 0);

    await browser.navigate(`${baseUrl}/login`);
    await browser.waitForText("Numéro de membre");
    await browser.waitForHydration();
    await browser.evaluate(`(() => {
      const set = (name, value) => {
        const input = document.querySelector('[name="' + name + '"]');
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true }));
      };
      set('username', 'test-admin-paroisse'); set('password', ${JSON.stringify(testPassword)});
      document.querySelector('form').requestSubmit(document.querySelector('form button[type="submit"]'));
      return true;
    })()`);
    await browser.waitForText("À traiter");
    // Stabilise le sujet de la requête admin : le JWT est signé à partir du
    // compte de test déterministe et contient explicitement ses rôles actifs.
    await browser.setCookie(baseUrl!, SESSION_COOKIE, admin.cookie.slice(`${SESSION_COOKIE}=`.length));
    await browser.navigate(`${baseUrl}/admin/pre-inscriptions`);
    await browser.waitForText(`${testFirstName} ${testLastName}`);
    await browser.waitForHydration();
    const sectionId = (await prisma.section.findFirstOrThrow({ where: { paroisseId: parishId, isActive: true }, orderBy: { name: "asc" } })).id;
    await browser.evaluate(decidePreRegistrationScript(pendingRegistration.id, { sectionId }, "Approuver et créer", "Confirmer l’approbation"));
    const approvedText = await browser.waitForText("Compte créé · matricule :");
    const createdUsername = approvedText.match(/Compte créé · matricule\s*:\s*([^\s\n]+)/)?.[1];
    const temporaryPassword = await browser.evaluate<string>("document.querySelector('code')?.textContent ?? ''");
    assert.ok(createdUsername && temporaryPassword.length >= 12, "le responsable reçoit le matricule et le secret temporaire une seule fois");
    const decidedRegistration = await prisma.preRegistration.findUniqueOrThrow({ where: { id: pendingRegistration.id } });
    assert.equal(decidedRegistration.status, "ACCOUNT_CREATED");
    assert.ok(decidedRegistration.createdAccountId);
    const createdAccount = await prisma.account.findUniqueOrThrow({ where: { id: decidedRegistration.createdAccountId }, include: { person: { include: { memberships: true } }, userRoles: { include: { role: true } } } });
    assert.equal(createdAccount.passwordChangeRequired, true, "le compte approuvé doit exiger le changement du secret temporaire");
    assert.equal(createdAccount.person.memberships.length, 1);
    assert.ok(createdAccount.userRoles.some((assignment) => assignment.role.code === "MILITANT"));
    assert.equal(createdAccount.username, createdUsername);

    await browser.navigate(`${baseUrl}/login`);
    await browser.waitForText("Numéro de membre");
    await browser.waitForHydration();
    await browser.evaluate(`(() => {
      const set = (name, value) => {
        const input = document.querySelector('[name="' + name + '"]');
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true }));
      };
      set('username', ${JSON.stringify(createdUsername)}); set('password', ${JSON.stringify(temporaryPassword)});
      document.querySelector('form').requestSubmit(document.querySelector('form button'));
      return true;
    })()`);
    await browser.waitForText("Choisissez votre mot de passe");
    await browser.waitForHydration();
    const passwordForm = await browser.evaluate<{ valid: boolean; fields: Array<{ name: string; value: string; validation: string }> }>(`(() => {
      const set = (name, value) => {
        const input = document.querySelector('[name="' + name + '"]');
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true }));
      };
      set('password', 'CVAV-First-Login-Changed-2026!');
      set('confirmation', 'CVAV-First-Login-Changed-2026!');
      const form = document.querySelector('form');
      const fields = [...form.elements].filter((field) => field.name).map((field) => ({ name: field.name, value: field.value, validation: field.validationMessage }));
      return { valid: form.checkValidity(), fields };
    })()`);
    assert.equal(passwordForm.valid, true, `formulaire de changement de mot de passe invalide : ${JSON.stringify(passwordForm.fields)}`);
    await browser.evaluate(`document.querySelector('form').requestSubmit(document.querySelector('form button'))`);
    // Après le premier mot de passe, redirection directe vers l'espace du rôle (comme une connexion normale).
    await browser.waitForText("TABLEAU DE BORD PERSONNEL");
    assert.match(await browser.evaluate("location.pathname") as string, /^\/militant\/dashboard$/);
    const updatedAccount = await prisma.account.findUniqueOrThrow({ where: { id: createdAccount.id } });
    assert.equal(updatedAccount.passwordChangeRequired, false, "la première connexion doit consommer le secret temporaire et imposer son remplacement");

    const activityType = await prisma.activityType.findUniqueOrThrow({ where: { name: "Réunion" } });
    const missingRosterModeResponse = await api("/api/activities", chef.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: `Réunion sans mode ${randomUUID()}`,
        activityTypeId: activityType.id,
        startDate: "2026-11-14T09:00:00.000Z",
        endDate: "2026-11-14T11:00:00.000Z",
        scopeType: "EQUIPE",
        scopeId: "316404bc-87b0-42db-b64d-7fe4e4e9c5f4",
      }),
    });
    assert.equal(missingRosterModeResponse.status, 422, "un type sans mode par défaut exige un choix explicite");

    const activityResponse = await api("/api/activities", chef.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: "Réunion de test bout en bout",
        activityTypeId: activityType.id,
        rosterMode: "EXPLICIT",
        startDate: "2026-11-14T09:00:00.000Z",
        endDate: "2026-11-14T11:00:00.000Z",
        location: "Section de test",
        scopeType: "SECTION",
        scopeId: "3b2ecf6d-4928-4c38-b687-0a164ee8b02c",
      }),
    });
    assert.equal(activityResponse.status, 201, await activityResponse.clone().text());
    const activityJson = await activityResponse.json() as { data: { id: string } };
    const activityId = activityJson.data.id;
    const createdActivity = await prisma.activity.findUniqueOrThrow({ where: { id: activityId } });
    assert.equal(createdActivity.rosterMode, "EXPLICIT");
    assert.equal(createdActivity.rosterStatus, "OPEN");
    assert.equal(createdActivity.rosterCompleteness, "UNKNOWN");
    assert.equal(await prisma.activityParticipant.count({ where: { activityId } }), 0);

    const automaticActivityResponse = await api("/api/activities", chef.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: `Réunion mode automatique ${randomUUID()}`,
        activityTypeId: activityType.id,
        rosterMode: "AUTOMATIC",
        startDate: "2026-11-15T09:00:00.000Z",
        endDate: "2026-11-15T11:00:00.000Z",
        scopeType: "EQUIPE",
        scopeId: "316404bc-87b0-42db-b64d-7fe4e4e9c5f4",
      }),
    });
    assert.equal(automaticActivityResponse.status, 201, await automaticActivityResponse.clone().text());
    const automaticActivityJson = await automaticActivityResponse.json() as { data: { id: string } };
    const automaticActivity = await prisma.activity.findUniqueOrThrow({ where: { id: automaticActivityJson.data.id } });
    assert.equal(automaticActivity.rosterMode, "AUTOMATIC");
    assert.equal(automaticActivity.rosterStatus, "OPEN");
    assert.equal(automaticActivity.rosterCompleteness, "UNKNOWN");

    const automaticPreviewResponse = await api(`/api/activities/${automaticActivity.id}/roster`, chef.cookie);
    assert.equal(automaticPreviewResponse.status, 200, await automaticPreviewResponse.clone().text());
    const automaticPreview = await automaticPreviewResponse.json() as { data: { candidates: Array<{ personId: string }>; participants: unknown[] } };
    assert.ok(automaticPreview.data.candidates.some((candidate) => candidate.personId === militant.account.personId));
    assert.equal(automaticPreview.data.participants.length, 0);
    assert.equal(await prisma.activityParticipant.count({ where: { activityId: automaticActivity.id } }), 0, "la prévisualisation automatique ne persiste aucun participant");

    const automaticFreezeResponse = await api(`/api/activities/${automaticActivity.id}/roster/freeze`, chef.cookie, {
      method: "POST",
      body: JSON.stringify({ completeness: "PARTIAL", reason: "Liste à compléter par le responsable." }),
    });
    assert.equal(automaticFreezeResponse.status, 200, await automaticFreezeResponse.clone().text());
    const frozenAutomaticActivity = await prisma.activity.findUniqueOrThrow({ where: { id: automaticActivity.id } });
    assert.equal(frozenAutomaticActivity.rosterStatus, "FROZEN");
    assert.equal(frozenAutomaticActivity.rosterCompleteness, "PARTIAL");
    assert.ok(frozenAutomaticActivity.rosterFrozenAt);
    assert.equal(frozenAutomaticActivity.rosterFrozenByAccountId, chef.account.id);
    const automaticParticipants = await prisma.activityParticipant.findMany({ where: { activityId: automaticActivity.id } });
    assert.ok(automaticParticipants.length > 0);
    assert.ok(automaticParticipants.every((participant) => participant.status === "EXPECTED" && participant.territorySnapshotAt !== null));
    const partialFreezeAudit = await prisma.auditLog.findFirstOrThrow({
      where: { entityType: "ACTIVITY", entityId: automaticActivity.id, action: "FREEZE_ACTIVITY_ROSTER" },
    });
    assert.equal((partialFreezeAudit.after as { reason?: string }).reason, "Liste à compléter par le responsable.");

    const frozenMutationResponse = await api(`/api/activities/${automaticActivity.id}/roster/freeze`, chef.cookie, {
      method: "POST",
      body: JSON.stringify({ completeness: "COMPLETE" }),
    });
    assert.equal(frozenMutationResponse.status, 422, "un roster gelé ne peut pas être gelé ou modifié à nouveau");

    const explicitPreviewResponse = await api(`/api/activities/${activityId}/roster`, chef.cookie);
    assert.equal(explicitPreviewResponse.status, 200, await explicitPreviewResponse.clone().text());
    const explicitPreview = await explicitPreviewResponse.json() as { data: { candidates: Array<{ personId: string }>; participants: unknown[] } };
    assert.ok(explicitPreview.data.candidates.some((candidate) => candidate.personId === militant.account.personId));
    assert.equal(explicitPreview.data.participants.length, 0);
    const registrationResponse = await api(`/api/activities/${activityId}/participants`, chef.cookie, {
      method: "POST",
      body: JSON.stringify({ personId: militant.account.personId }),
    });
    assert.equal(registrationResponse.status, 201, await registrationResponse.clone().text());
    const registeredParticipant = await registrationResponse.json() as { data: { id: string; status: string } };
    assert.equal(registeredParticipant.data.status, "REGISTERED");
    const confirmResponse = await api(`/api/activities/${activityId}/participants/${registeredParticipant.data.id}`, chef.cookie, {
      method: "PATCH",
      body: JSON.stringify({ action: "CONFIRM" }),
    });
    assert.equal(confirmResponse.status, 200, await confirmResponse.clone().text());
    assert.equal((await confirmResponse.json() as { data: { status: string } }).data.status, "CONFIRMED");
    const pointBeforeFreeze = await api(`/api/activities/${activityId}/presences`, chef.cookie, {
      method: "POST",
      body: JSON.stringify({ participantId: registeredParticipant.data.id, status: "PRESENT" }),
    });
    assert.equal(pointBeforeFreeze.status, 422, "un roster OPEN ne permet pas encore le pointage");

    const unpointedCandidate = explicitPreview.data.candidates.find((candidate) => candidate.personId !== militant.account.personId);
    assert.ok(unpointedCandidate, "le scénario de clôture exige un second membre éligible qui restera non pointé");
    const unpointedRegistration = await api(`/api/activities/${activityId}/participants`, chef.cookie, {
      method: "POST",
      body: JSON.stringify({ personId: unpointedCandidate.personId }),
    });
    assert.equal(unpointedRegistration.status, 201, await unpointedRegistration.clone().text());
    const unpointedParticipant = await unpointedRegistration.json() as { data: { id: string; status: string } };
    assert.equal(unpointedParticipant.data.status, "REGISTERED");
    const undeclaredFreeze = await api(`/api/activities/${activityId}/roster/freeze`, chef.cookie, { method: "POST", body: JSON.stringify({}) });
    assert.equal(undeclaredFreeze.status, 422, "le mode EXPLICIT exige une déclaration de complétude");
    const partialWithoutReason = await api(`/api/activities/${activityId}/roster/freeze`, chef.cookie, {
      method: "POST",
      body: JSON.stringify({ completeness: "PARTIAL" }),
    });
    assert.equal(partialWithoutReason.status, 422, "PARTIAL exige un motif");
    const explicitFreezeResponse = await api(`/api/activities/${activityId}/roster/freeze`, chef.cookie, {
      method: "POST",
      body: JSON.stringify({ completeness: "COMPLETE" }),
    });
    assert.equal(explicitFreezeResponse.status, 200, await explicitFreezeResponse.clone().text());
    const explicitSnapshot = await prisma.activityParticipant.findUniqueOrThrow({
      where: { activityId_personId: { activityId, personId: militant.account.personId } },
    });
    const sourceMembership = await prisma.membership.findFirstOrThrow({
      where: { personId: militant.account.personId, isActive: true },
      orderBy: { startDate: "desc" },
    });
    assert.equal(explicitSnapshot.status, "CONFIRMED");
    assert.ok(explicitSnapshot.territorySnapshotAt);
    assert.equal(explicitSnapshot.sourceMembershipId, sourceMembership.id);
    assert.equal(explicitSnapshot.parishId, sourceMembership.paroisseId);
    const nonRosterPerson = await api(`/api/activities/${activityId}/presences`, chef.cookie, {
      method: "POST",
      body: JSON.stringify({ participantId: randomUUID(), status: "PRESENT" }),
    });
    assert.equal(nonRosterPerson.status, 422, "un participant absent du roster ne peut pas être pointé");

    await prisma.activityParticipant.update({ where: { id: registeredParticipant.data.id }, data: { status: "WITHDRAWN" } });
    const withdrawnPoint = await api(`/api/activities/${activityId}/presences`, chef.cookie, {
      method: "POST",
      body: JSON.stringify({ participantId: registeredParticipant.data.id, status: "PRESENT" }),
    });
    assert.equal(withdrawnPoint.status, 422, "un participant retiré ne peut pas être pointé");
    await prisma.activityParticipant.update({ where: { id: registeredParticipant.data.id }, data: { status: "REMOVED" } });
    const removedPoint = await api(`/api/activities/${activityId}/presences`, chef.cookie, {
      method: "POST",
      body: JSON.stringify({ participantId: registeredParticipant.data.id, status: "PRESENT" }),
    });
    assert.equal(removedPoint.status, 422, "un participant supprimé ne peut pas être pointé");
    await prisma.activityParticipant.update({ where: { id: registeredParticipant.data.id }, data: { status: "CONFIRMED" } });

    const lateRegistration = await api(`/api/activities/${activityId}/participants`, chef.cookie, {
      method: "POST",
      body: JSON.stringify({ personId: admin.account.personId }),
    });
    assert.equal(lateRegistration.status, 422, "le roster gelé refuse les nouvelles inscriptions");

    const attendanceResponse = await api(`/api/activities/${activityId}/presences`, chef.cookie, {
      method: "POST",
      body: JSON.stringify({ participantId: registeredParticipant.data.id, status: "EXCUSED" }),
    });
    assert.equal(attendanceResponse.status, 422, "EXCUSED sans justification est refusé");
    const statusAssertions = [
      { status: "PRESENT", present: true, justification: null },
      { status: "LATE", present: true, justification: "Arrivée après le début." },
      { status: "ABSENT", present: false, justification: null },
      { status: "EXCUSED", present: false, justification: "Absence justifiée par les parents." },
    ] as const;
    let savedPresenceId: string | null = null;
    for (const expectedPresence of statusAssertions) {
      const response = await api(`/api/activities/${activityId}/presences`, chef.cookie, {
        method: "POST",
        body: JSON.stringify({ participantId: registeredParticipant.data.id, status: expectedPresence.status, justification: expectedPresence.justification }),
      });
      assert.equal(response.status, 201, await response.clone().text());
      const responseBody = await response.json() as { data: { id: string; status: string; present: boolean } };
      assert.equal(responseBody.data.status, expectedPresence.status);
      assert.equal(responseBody.data.present, expectedPresence.present, `${expectedPresence.status} doit rester cohérent avec Presence.present`);
      savedPresenceId = responseBody.data.id;
    }
    const savedPresence = await prisma.presence.findUniqueOrThrow({ where: { activityId_personId: { activityId, personId: militant.account.personId } } });
    assert.equal(savedPresence.id, savedPresenceId, "les quatre pointages successifs mettent à jour la même ligne");
    assert.equal(savedPresence.status, "EXCUSED");
    assert.equal(savedPresence.present, false);
    assert.equal(savedPresence.justification, "Absence justifiée par les parents.");
    assert.equal(savedPresence.recordedById, chef.account.id);
    assert.equal(await prisma.presence.count({ where: { activityId } }), 1);
    const presenceAudit = await prisma.auditLog.findMany({ where: { entityId: savedPresence.id, entityType: "PRESENCE" }, orderBy: { timestamp: "asc" } });
    assert.equal(presenceAudit.length, 4, "chaque enregistrement ou modification produit une entrée d’audit");
    assert.ok(presenceAudit.every((entry) => entry.accountId === chef.account.id));
    assert.equal((presenceAudit.at(-1)?.after as { status?: string }).status, "EXCUSED");

    const unauthorizedPoint = await api(`/api/activities/${activityId}/presences`, militant.cookie, {
      method: "POST",
      body: JSON.stringify({ participantId: registeredParticipant.data.id, status: "PRESENT" }),
    });
    assert.equal(unauthorizedPoint.status, 403, "un acteur sans permission PRESENCE:CREATE ne peut pas pointer");

    const closeResponse = await api(`/api/activities/${activityId}/presences/close`, chef.cookie, {
      method: "POST",
      body: JSON.stringify({ confirm: true }),
    });
    assert.equal(closeResponse.status, 200, await closeResponse.clone().text());
    const closeData = await closeResponse.json() as { data: { activityId: string; rosterStatus: string; closedAt: string; expected: number; recorded: number; unrecorded: number } };
    assert.equal(closeData.data.activityId, activityId);
    assert.equal(closeData.data.rosterStatus, "CLOSED");
    assert.equal(closeData.data.expected, 2);
    assert.equal(closeData.data.recorded, 1);
    assert.equal(closeData.data.unrecorded, 1);
    assert.ok(closeData.data.closedAt);
    assert.equal(await prisma.presence.count({ where: { activityId } }), 1, "la clôture ne crée pas de présences ABSENT pour les non pointés");
    const closedActivity = await prisma.activity.findUniqueOrThrow({ where: { id: activityId } });
    assert.equal(closedActivity.rosterStatus, "CLOSED");
    assert.equal(closedActivity.rosterClosedByAccountId, chef.account.id);
    assert.ok(closedActivity.rosterClosedAt);
    const closeAudit = await prisma.auditLog.findFirstOrThrow({ where: { entityType: "ACTIVITY", entityId: activityId, action: "CLOSE_ACTIVITY_ATTENDANCE" } });
    assert.equal(closeAudit.accountId, chef.account.id);
    assert.deepEqual(closeAudit.after, { rosterStatus: "CLOSED", closedAt: closedActivity.rosterClosedAt!.toISOString(), expected: 2, recorded: 1, unrecorded: 1 });
    const postCloseUpdate = await api(`/api/activities/${activityId}/presences`, chef.cookie, {
      method: "POST",
      body: JSON.stringify({ participantId: registeredParticipant.data.id, status: "PRESENT" }),
    });
    assert.equal(postCloseUpdate.status, 422, "une feuille clôturée refuse les modifications ordinaires");

    // Les activités soumises à autorisation créent leur demande atomiquement;
    // ni la consultation de la feuille ni une écriture API ne contournent le verrou.
    const campType = await prisma.activityType.findUniqueOrThrow({ where: { name: "Camp" } });
    const campResponse = await api("/api/activities", chef.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: `Camp à autoriser ${randomUUID()}`,
        activityTypeId: campType.id,
        rosterMode: "EXPLICIT",
        startDate: "2026-12-12T09:00:00.000Z",
        endDate: "2026-12-13T11:00:00.000Z",
        location: "Équipe de test",
        scopeType: "EQUIPE",
        scopeId: "316404bc-87b0-42db-b64d-7fe4e4e9c5f4",
      }),
    });
    assert.equal(campResponse.status, 201, await campResponse.clone().text());
    const campJson = await campResponse.json() as { data: { id: string; authorizationRequired: boolean; authorizationRequestId: string | null } };
    assert.equal(campJson.data.authorizationRequired, true);
    assert.ok(campJson.data.authorizationRequestId);
    const createdCamp = await prisma.activity.findUniqueOrThrow({ where: { id: campJson.data.id } });
    assert.equal(createdCamp.rosterMode, "EXPLICIT");
    assert.equal(createdCamp.rosterStatus, "NOT_OPEN");
    assert.equal(createdCamp.rosterCompleteness, "UNKNOWN");
    assert.equal(await prisma.activityParticipant.count({ where: { activityId: campJson.data.id } }), 0);
    const linkedAuthorization = await prisma.certificateRequest.findUniqueOrThrow({ where: { id: campJson.data.authorizationRequestId! } });
    assert.equal(linkedAuthorization.activityId, campJson.data.id);
    assert.equal(linkedAuthorization.requiredValidationLevel, "PAROISSE");
    assert.equal(linkedAuthorization.status, "PENDING");

    const lockedRoster = await api(`/api/activities/${campJson.data.id}/presences`, chef.cookie);
    assert.equal(lockedRoster.status, 200);
    const rosterBody = await lockedRoster.json() as { data: { members: unknown[]; authorizationPending: boolean } };
    assert.equal(rosterBody.data.authorizationPending, true);
    assert.equal(rosterBody.data.members.length, 0, "la liste des membres n'est pas exposée avant autorisation");
    const blockedPresence = await api(`/api/activities/${campJson.data.id}/presences`, chef.cookie, {
      method: "POST",
      body: JSON.stringify({ participantId: randomUUID(), status: "PRESENT" }),
    });
    assert.equal(blockedPresence.status, 423, await blockedPresence.text());
    assert.equal(await prisma.presence.count({ where: { activityId: campJson.data.id } }), 0);

    const permitResponse = await api(`/api/requests/${linkedAuthorization.id}/approve`, admin.cookie, { method: "POST" });
    assert.equal(permitResponse.status, 200, await permitResponse.clone().text());
    const permittedActivity = await prisma.activity.findUniqueOrThrow({ where: { id: campJson.data.id } });
    assert.equal(permittedActivity.authorizingRequestId, linkedAuthorization.id);
    assert.equal(permittedActivity.rosterStatus, "OPEN", "l’approbation finale ouvre la préparation du roster");
    assert.equal(await prisma.activityParticipant.count({ where: { activityId: campJson.data.id } }), 0, "l’approbation ne crée aucun participant");
    const openedRoster = await api(`/api/activities/${campJson.data.id}/presences`, chef.cookie);
    assert.equal(openedRoster.status, 200);
    assert.equal((await openedRoster.json() as { data: { authorizationPending: boolean } }).data.authorizationPending, false);

    const ceremonyType = await prisma.activityType.findUniqueOrThrow({ where: { name: "Cérémonie" } });
    const ceremonyResponse = await api("/api/activities", chef.cookie, {
      method: "POST",
      body: JSON.stringify({
        name: `Cérémonie refusée ${randomUUID()}`,
        activityTypeId: ceremonyType.id,
        rosterMode: "EXPLICIT",
        startDate: "2026-12-20T09:00:00.000Z",
        endDate: "2026-12-20T11:00:00.000Z",
        location: "Équipe de test",
        scopeType: "EQUIPE",
        scopeId: "316404bc-87b0-42db-b64d-7fe4e4e9c5f4",
      }),
    });
    assert.equal(ceremonyResponse.status, 201, await ceremonyResponse.clone().text());
    const ceremony = await ceremonyResponse.json() as { data: { id: string; authorizationRequestId: string } };
    const rejectedPermit = await api(`/api/requests/${ceremony.data.authorizationRequestId}/reject`, admin.cookie, {
      method: "POST",
      body: JSON.stringify({ reason: "Autorisation non accordée pour le test." }),
    });
    assert.equal(rejectedPermit.status, 200, await rejectedPermit.clone().text());
    const rejectedActivity = await prisma.activity.findUniqueOrThrow({ where: { id: ceremony.data.id } });
    assert.equal(rejectedActivity.rosterStatus, "NOT_OPEN", "un refus ne doit pas ouvrir le roster");
    assert.equal(rejectedActivity.authorizingRequestId, null);
    const stillBlocked = await api(`/api/activities/${ceremony.data.id}/presences`, chef.cookie, {
      method: "POST",
      body: JSON.stringify({ participantId: randomUUID(), status: "PRESENT" }),
    });
    assert.equal(stillBlocked.status, 423, "un refus ne débloque pas les présences");

    // L'organisateur voit le motif, modifie l'activité et crée une demande
    // distincte ; l'historique du refus reste intact et le verrou persiste.
    await browser.setCookie(baseUrl!, SESSION_COOKIE, chef.cookie.slice(`${SESSION_COOKIE}=`.length));
    await browser.navigate(`${baseUrl}/admin/activites/${ceremony.data.id}?role=CHEF&scopeId=3b2ecf6d-4928-4c38-b687-0a164ee8b02c`);
    await browser.waitForText("Autorisation refusée");
    await browser.waitForText("Autorisation non accordée pour le test.");
    await browser.waitForHydration();
    await browser.evaluate(`(() => {
      const form = [...document.querySelectorAll('form')].find((item) => item.querySelector('[name="name"]')?.defaultValue?.startsWith('Cérémonie refusée'));
      if (!form) throw new Error('Formulaire de resoumission introuvable');
      const set = (name, value) => {
        const input = form.querySelector('[name="' + name + '"]');
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
        setter.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true }));
      };
      set('name', 'Cérémonie révisée après refus');
      set('location', 'Salle paroissiale');
      form.requestSubmit(form.querySelector('button[type="submit"]'));
      return true;
    })()`);
    await browser.waitForText("La nouvelle demande a été soumise.");
    const attempts = await prisma.certificateRequest.findMany({ where: { activityId: ceremony.data.id }, orderBy: { createdAt: "asc" } });
    assert.equal(attempts.length, 2);
    assert.equal(attempts[0]?.status, "REJECTED");
    assert.equal(attempts[0]?.decisionNote, "Autorisation non accordée pour le test.");
    assert.equal(attempts[1]?.status, "PENDING");
    assert.notEqual(attempts[0]?.id, attempts[1]?.id);
    const resubmittedActivity = await prisma.activity.findUniqueOrThrow({ where: { id: ceremony.data.id } });
    assert.equal(resubmittedActivity.name, "Cérémonie révisée après refus");
    assert.equal(resubmittedActivity.authorizingRequestId, null);
    const stillBlockedAfterResubmission = await api(`/api/activities/${ceremony.data.id}/presences`, chef.cookie, {
      method: "POST",
      body: JSON.stringify({ participantId: randomUUID(), status: "PRESENT" }),
    });
    assert.equal(stillBlockedAfterResubmission.status, 423);
    const resubmissionApproval = await api(`/api/requests/${attempts[1]!.id}/approve`, admin.cookie, { method: "POST" });
    assert.equal(resubmissionApproval.status, 200, await resubmissionApproval.clone().text());
    const approvedResubmission = await prisma.activity.findUniqueOrThrow({ where: { id: ceremony.data.id } });
    assert.equal(approvedResubmission.authorizingRequestId, attempts[1]!.id);
    assert.equal(approvedResubmission.rosterStatus, "OPEN");
    assert.equal(await prisma.activityParticipant.count({ where: { activityId: ceremony.data.id } }), 0);

    // Une activité diocésaine traverse deux approbations intermédiaires avant
    // l’étape finale : aucune ne doit ouvrir le roster.
    const campRequestType = await prisma.requestType.findUniqueOrThrow({ where: { code: "ACTIVITY_AUTHORIZATION_DIOCESE" } });
    const dioceseId = parish.doyenneId
      ? await prisma.doyenne.findUniqueOrThrow({ where: { id: parish.doyenneId }, select: { dioceseId: true } }).then((row) => row.dioceseId)
      : null;
    assert.ok(dioceseId);
    const diocesanActivity = await prisma.activity.create({ data: {
      name: `Camp diocésain multi-validation ${randomUUID()}`,
      activityTypeId: campType.id,
      startDate: new Date("2027-01-10T09:00:00.000Z"),
      endDate: new Date("2027-01-11T11:00:00.000Z"),
      scopeType: "DIOCESE",
      scopeId: dioceseId,
      status: "PLANNED",
      authorizationRequired: true,
      rosterMode: "EXPLICIT",
      rosterStatus: "NOT_OPEN",
      rosterCompleteness: "UNKNOWN",
      responsibleId: chef.account.personId,
    } });
    const diocesanAuthorization = await prisma.certificateRequest.create({ data: {
      requestTypeId: campRequestType.id,
      requesterId: chef.account.personId,
      createdById: chef.account.personId,
      activityId: diocesanActivity.id,
      requiredValidationLevel: "DIOCESE",
      validationSteps: { create: { level: "PAROISSE" } },
    } });
    const parishApproval = await api(`/api/requests/${diocesanAuthorization.id}/approve`, admin.cookie, { method: "POST" });
    assert.equal(parishApproval.status, 200, await parishApproval.clone().text());
    let diocesanState = await prisma.activity.findUniqueOrThrow({ where: { id: diocesanActivity.id } });
    assert.equal(diocesanState.rosterStatus, "NOT_OPEN");
    assert.equal(diocesanState.authorizingRequestId, null);
    const deaneryApproval = await api(`/api/requests/${diocesanAuthorization.id}/approve`, deaneryAdmin.cookie, { method: "POST" });
    assert.equal(deaneryApproval.status, 200, await deaneryApproval.clone().text());
    diocesanState = await prisma.activity.findUniqueOrThrow({ where: { id: diocesanActivity.id } });
    assert.equal(diocesanState.rosterStatus, "NOT_OPEN");
    assert.equal(diocesanState.authorizingRequestId, null);
    const diocesanApproval = await api(`/api/requests/${diocesanAuthorization.id}/approve`, superAdmin.cookie, { method: "POST" });
    assert.equal(diocesanApproval.status, 200, await diocesanApproval.clone().text());
    diocesanState = await prisma.activity.findUniqueOrThrow({ where: { id: diocesanActivity.id } });
    assert.equal(diocesanState.rosterStatus, "OPEN");
    assert.equal(diocesanState.authorizingRequestId, diocesanAuthorization.id);
    assert.equal(await prisma.activityParticipant.count({ where: { activityId: diocesanActivity.id } }), 0);

    // Une validation ne doit jamais rouvrir un roster déjà gelé ou clôturé.
    for (const terminalRosterStatus of ["FROZEN", "CLOSED"] as const) {
      const terminalActivity = await prisma.activity.create({ data: {
        name: `Camp ${terminalRosterStatus.toLowerCase()} ${randomUUID()}`,
        activityTypeId: campType.id,
        startDate: new Date("2027-01-15T09:00:00.000Z"),
        endDate: new Date("2027-01-16T11:00:00.000Z"),
        scopeType: "EQUIPE",
        scopeId: "316404bc-87b0-42db-b64d-7fe4e4e9c5f4",
        status: "PLANNED",
        authorizationRequired: true,
        rosterMode: "EXPLICIT",
        rosterStatus: terminalRosterStatus,
        rosterCompleteness: "UNKNOWN",
        responsibleId: chef.account.personId,
      } });
      const parishRequestType = await prisma.requestType.findUniqueOrThrow({ where: { code: "ACTIVITY_AUTHORIZATION_PARISH" } });
      const terminalAuthorization = await prisma.certificateRequest.create({ data: {
        requestTypeId: parishRequestType.id,
        requesterId: chef.account.personId,
        createdById: chef.account.personId,
        activityId: terminalActivity.id,
        requiredValidationLevel: "PAROISSE",
        validationSteps: { create: { level: "PAROISSE" } },
      } });
      const terminalApproval = await api(`/api/requests/${terminalAuthorization.id}/approve`, admin.cookie, { method: "POST" });
      assert.equal(terminalApproval.status, 200, await terminalApproval.clone().text());
      const terminalState = await prisma.activity.findUniqueOrThrow({ where: { id: terminalActivity.id } });
      assert.equal(terminalState.authorizingRequestId, terminalAuthorization.id);
      assert.equal(terminalState.rosterStatus, terminalRosterStatus);
    }

    const requestType = await prisma.requestType.findUniqueOrThrow({ where: { name: "Attestation de grade" } });
    const requestResponse = await api("/api/requests", chef.cookie, {
      method: "POST",
      body: JSON.stringify({ role: "CHEF", scopeId: "3b2ecf6d-4928-4c38-b687-0a164ee8b02c", requestTypeId: requestType.id, requesterId: militant.account.personId }),
    });
    assert.equal(requestResponse.status, 201, await requestResponse.clone().text());
    const requestJson = await requestResponse.json() as { data: { id: string; requiredValidationLevel: string; status: string } };
    const requestId = requestJson.data.id;
    assert.equal(requestJson.data.requiredValidationLevel, "DIOCESE");

    const parishDecision = await api(`/api/requests/${requestId}/approve`, admin.cookie, { method: "POST" });
    assert.equal(parishDecision.status, 403, "hors activité, seul le diocèse décide");
    const approvalResponse = await api(`/api/requests/${requestId}/approve`, superAdmin.cookie, { method: "POST" });
    assert.equal(approvalResponse.status, 200, await approvalResponse.clone().text());
    const storedRequest = await prisma.certificateRequest.findUniqueOrThrow({ where: { id: requestId }, include: { certificate: true, validationSteps: true } });
    assert.equal(storedRequest.status, "APPROVED");
    assert.equal(storedRequest.validationSteps[0]?.status, "APPROVED");
    assert.equal(storedRequest.certificate?.status, "VALID");
    assert.ok(storedRequest.certificate?.contentHash);

    const pdfResponse = await api(`/api/requests/${requestId}/certificate`, militant.cookie);
    assert.equal(pdfResponse.status, 200);
    assert.match(pdfResponse.headers.get("content-type") ?? "", /application\/pdf/);
    assert.ok((await pdfResponse.arrayBuffer()).byteLength > 100);

    const verifyResponse = await fetch(`${baseUrl}/verify/${storedRequest.certificate!.uniqueNumber}`);
    assert.equal(verifyResponse.status, 200);
    assert.match(await verifyResponse.text(), /Le numéro existe dans le registre des attestations/);

    const legacyActivity = await prisma.activity.create({ data: {
      name: `Ancienne feuille ${randomUUID()}`,
      activityTypeId: activityType.id,
      startDate: new Date("2025-05-14T09:00:00.000Z"),
      endDate: new Date("2025-05-14T11:00:00.000Z"),
      scopeType: "EQUIPE",
      scopeId: "316404bc-87b0-42db-b64d-7fe4e4e9c5f4",
    } });
    try {
      await prisma.presence.create({ data: {
        activityId: legacyActivity.id,
        personId: militant.account.personId,
        present: false,
        recordedById: chef.account.id,
      } });
      const legacySheetResponse = await api(`/api/activities/${legacyActivity.id}/presences`, chef.cookie);
      assert.equal(legacySheetResponse.status, 200, await legacySheetResponse.clone().text());
      const legacySheet = await legacySheetResponse.json() as { data: { legacyReadOnly: boolean; members: Array<{ personId: string; participantId: string | null; status: string | null; legacyPresence: boolean }> } };
      assert.equal(legacySheet.data.legacyReadOnly, true);
      assert.ok(legacySheet.data.members.some((member) => member.personId === militant.account.personId && member.participantId === null && member.status === "ABSENT" && member.legacyPresence));
      const unchangedLegacyPresence = await prisma.presence.findUniqueOrThrow({ where: { activityId_personId: { activityId: legacyActivity.id, personId: militant.account.personId } } });
      assert.equal(unchangedLegacyPresence.participantId, null);
      assert.equal(unchangedLegacyPresence.status, null, "la lecture historique ne backfill pas le nouveau statut");
    } finally {
      await prisma.presence.deleteMany({ where: { activityId: legacyActivity.id } });
      await prisma.activity.delete({ where: { id: legacyActivity.id } });
    }

    const auditCount = await prisma.auditLog.count({ where: { entityId: { in: [pendingRegistration.id, activityId, savedPresence.id, requestId, campJson.data.id, linkedAuthorization.id] } } });
    assert.ok(auditCount >= 4, "décision d'adhésion, activité, présence et validation doivent laisser une trace d'audit");
    assert.equal(parish.isActive, true);
  } catch (error) {
    browserFailed = true;
    throw error;
  } finally {
    try {
      await browser?.close(browserFailed || process.env.CVAV_CAPTURE_TRACE === "1");
      if (registrationId) await deletePreRegistrationChain([registrationId]);
    } finally { await prisma.$disconnect(); }
  }
});
