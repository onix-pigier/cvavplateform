import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { SignJWT } from "jose";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../lib/generated/prisma/client";
import { assertTestDatabaseUrl } from "../../scripts/test-db-guard";
import { openChromePage } from "../support/chrome-page";

const databaseUrl = process.env.TEST_DATABASE_URL;
const baseUrl = process.env.TEST_BASE_URL;
assertTestDatabaseUrl(databaseUrl);
const SESSION_SECRET = process.env.SESSION_SECRET;
if (!SESSION_SECRET || SESSION_SECRET.length < 32) throw new Error("SESSION_SECRET de test absente ou trop courte.");
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: databaseUrl }) });
const enabledTest = databaseUrl && baseUrl ? test : test.skip;
const SESSION_COOKIE = "cvav_session";

async function sessionCookie(username: string) {
  const account = await prisma.account.findUniqueOrThrow({
    where: { username },
    include: { userRoles: { where: { endDate: null }, include: { role: true } } },
  });
  const roles = account.userRoles.map(({ role, scopeType, scopeId }) => ({ roleCode: role.code, scopeType, scopeId }));
  const jwt = await new SignJWT({ accountId: account.id, personId: account.personId, username: account.username,
    sessionVersion: account.sessionVersion, passwordChangeRequired: account.passwordChangeRequired, roles, mandates: [] })
    .setProtectedHeader({ alg: "HS256" }).setIssuer("cvav-platform").setAudience("cvav-web")
    .setIssuedAt().setExpirationTime("10m").sign(new TextEncoder().encode(SESSION_SECRET));
  return `${SESSION_COOKIE}=${jwt}`;
}

async function createArbitrationFixture(destinationParishId: string, sectionId: string, oldParishId: string, oldSectionId: string, label: string) {
  const suffix = randomUUID();
  const firstName = `Arbitrage${suffix.slice(0, 8)}`;
  const lastName = `${label}${suffix.slice(9, 13)}`;
  const birthDate = new Date("2003-04-05T00:00:00.000Z");
  const candidate = await prisma.person.create({ data: { firstName, lastName, birthDate, sex: "M", phone: "+2250700000001", email: `${suffix}@example.test` } });
  const candidateAccount = await prisma.account.create({ data: { personId: candidate.id, username: `arb-${suffix}`, passwordHash: "test-hash-not-for-login" } });
  const oldMembership = await prisma.membership.create({ data: { personId: candidate.id, paroisseId: oldParishId, sectionId: oldSectionId, pastoralYear: "2025-2026", isActive: true } });
  const registration = await prisma.preRegistration.create({ data: {
    referenceCode: `ARB-${suffix}`, kind: "NEW_MEMBER", status: "ARBITRATION", firstName, lastName, birthDate,
    sex: "M", phone: "+2250700000099", email: `${suffix}-new@example.test`, requestedParishId: destinationParishId,
    consentedAt: new Date(), possibleDuplicate: true, matchedPersonId: candidate.id,
  } });
  return { candidate, candidateAccount, oldMembership, registration, sectionId, suffix };
}

async function waitForDecision(registrationId: string, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const registration = await prisma.preRegistration.findUniqueOrThrow({ where: { id: registrationId } });
    if (registration.status !== "ARBITRATION") return registration;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`L’arbitrage ${registrationId} n’a pas été persisté dans le délai imparti.`);
}

enabledTest("arbitrages diocésains LINK_EXISTING, FALSE_POSITIVE et REJECTED via l’interface", async () => {
  const destination = await prisma.paroisse.findUniqueOrThrow({ where: { id: "paroisse-doyenne-mgr-alphonse-kirmann-cathedrale-christ-roi" } });
  const destinationSection = await prisma.section.findFirstOrThrow({ where: { paroisseId: destination.id, isActive: true }, orderBy: { name: "asc" } });
  const origin = await prisma.paroisse.findFirstOrThrow({ where: { isActive: true, id: { not: destination.id }, sections: { some: { isActive: true } } }, include: { sections: { where: { isActive: true }, take: 1 } } });
  const oldSection = origin.sections[0];
  assert.ok(oldSection, "la paroisse d’origine doit avoir une section active");
  const fixtures = await Promise.all(["Lien", "FauxPositif", "Refus"].map((label) => createArbitrationFixture(destination.id, destinationSection.id, origin.id, oldSection.id, label)));
  let browser: Awaited<ReturnType<typeof openChromePage>> | undefined;
  try {
    browser = await openChromePage(`${baseUrl}/admin/pre-inscriptions`);
    await browser.setCookie(baseUrl!, SESSION_COOKIE, (await sessionCookie("test-super-admin")).slice(`${SESSION_COOKIE}=`.length));
    await browser.navigate(`${baseUrl}/admin/pre-inscriptions`);

    const submitDecision = async (fixture: typeof fixtures[number], decision: "LINK_EXISTING" | "CREATE_NEW" | "REJECT") => {
      await browser!.waitForText(fixture.registration.firstName + " " + fixture.registration.lastName);
      await browser!.waitForHydration();
      await browser!.evaluate(`(() => {
        const form = [...document.querySelectorAll('form')].find((item) => item.querySelector('[name="requestId"]')?.value === ${JSON.stringify(fixture.registration.id)});
        if (!form) throw new Error('Formulaire d’arbitrage introuvable: ' + ${JSON.stringify(fixture.registration.id)});
        const set = (name, value) => {
          const field = form.querySelector('[name="' + name + '"]');
          const proto = field instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
          Object.getOwnPropertyDescriptor(proto, 'value').set.call(field, value);
          field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true }));
        };
        set('sectionId', ${JSON.stringify(fixture.sectionId)});
        set('note', 'Décision vérifiée par test');
        ${decision === "CREATE_NEW" ? "set('matchedPersonId', '');" : ""}
        const button = form.querySelector('button[name="decision"][value="' + ${JSON.stringify(decision)} + '"]');
        if (!button || button.disabled) throw new Error('Action indisponible: ' + ${JSON.stringify(decision)});
        button.click(); return true;
      })()`);
      await waitForDecision(fixture.registration.id);
    };

    const linked = fixtures[0]!;
    await submitDecision(linked, "LINK_EXISTING");
    const linkedReg = await prisma.preRegistration.findUniqueOrThrow({ where: { id: linked.registration.id } });
    assert.equal(linkedReg.status, "ACCOUNT_CREATED");
    assert.equal(linkedReg.arbitrationResolution, "LINK_EXISTING");
    assert.equal(linkedReg.matchedPersonId, linked.candidate.id);
    assert.equal(linkedReg.createdAccountId, linked.candidateAccount.id, "le compte existant doit être conservé");
    assert.equal((await prisma.person.findUniqueOrThrow({ where: { id: linked.candidate.id } })).phone, linked.registration.phone, "le contact fourni est synchronisé");
    assert.equal(await prisma.membership.count({ where: { personId: linked.candidate.id, isActive: true } }), 1);
    assert.equal((await prisma.membership.findFirstOrThrow({ where: { personId: linked.candidate.id, isActive: true } })).paroisseId, destination.id);
    assert.equal((await prisma.membership.findUniqueOrThrow({ where: { id: linked.oldMembership.id } })).isActive, false);

    const falsePositive = fixtures[1]!;
    await browser!.navigate(`${baseUrl}/admin/pre-inscriptions`);
    await submitDecision(falsePositive, "CREATE_NEW");
    const falseReg = await prisma.preRegistration.findUniqueOrThrow({ where: { id: falsePositive.registration.id } });
    assert.equal(falseReg.status, "ACCOUNT_CREATED");
    assert.equal(falseReg.arbitrationResolution, "FALSE_POSITIVE");
    assert.equal(falseReg.matchedPersonId, falsePositive.candidate.id, "la piste écartée reste traçable");
    assert.notEqual(falseReg.createdAccountId, falsePositive.candidateAccount.id, "un nouveau dossier confirmé crée une identité distincte");
    const falseNewAccount = await prisma.account.findUniqueOrThrow({ where: { id: falseReg.createdAccountId! } });
    assert.notEqual(falseNewAccount.personId, falsePositive.candidate.id);
    assert.equal((await prisma.membership.findUniqueOrThrow({ where: { id: falsePositive.oldMembership.id } })).isActive, true);

    const rejected = fixtures[2]!;
    await browser!.navigate(`${baseUrl}/admin/pre-inscriptions`);
    await submitDecision(rejected, "REJECT");
    const rejectedReg = await prisma.preRegistration.findUniqueOrThrow({ where: { id: rejected.registration.id } });
    assert.equal(rejectedReg.status, "REJECTED");
    assert.equal(rejectedReg.arbitrationResolution, "REJECTED");
    assert.equal(rejectedReg.createdAccountId, null);
    assert.equal(await prisma.membership.count({ where: { personId: rejected.candidate.id } }), 1);
    for (const fixture of fixtures) {
      assert.ok(await prisma.auditLog.findFirst({ where: { entityType: "PRE_REGISTRATION", entityId: fixture.registration.id, action: { startsWith: "PRE_REGISTRATION_ARBITRATION_" } } }));
    }
  } finally {
    if (browser) await browser.close(true);
    const ids = fixtures.map((fixture) => fixture.registration.id);
    const persons = fixtures.map((fixture) => fixture.candidate.id);
    const accounts = fixtures.map((fixture) => fixture.candidateAccount.id);
    const createdAccounts = (await prisma.preRegistration.findMany({ where: { id: { in: ids } }, select: { createdAccountId: true } })).flatMap((item) => item.createdAccountId ? [item.createdAccountId] : []);
    const createdPeople = (await prisma.account.findMany({ where: { id: { in: createdAccounts } }, select: { personId: true } })).map((account) => account.personId);
    await prisma.auditLog.deleteMany({ where: { entityType: "PRE_REGISTRATION", entityId: { in: ids } } });
    await prisma.preRegistration.deleteMany({ where: { id: { in: ids } } });
    await prisma.membership.deleteMany({ where: { personId: { in: [...persons, ...createdPeople] } } });
    await prisma.userRole.deleteMany({ where: { accountId: { in: [...accounts, ...createdAccounts] } } });
    await prisma.account.deleteMany({ where: { id: { in: [...accounts, ...createdAccounts] } } });
    await prisma.person.deleteMany({ where: { id: { in: [...persons, ...createdPeople] } } });
  }
});

enabledTest("l’index PostgreSQL interdit deux appartenances actives et les transactions annulent leurs écritures", async () => {
  const parish = await prisma.paroisse.findUniqueOrThrow({ where: { id: "paroisse-doyenne-mgr-alphonse-kirmann-cathedrale-christ-roi" } });
  const section = await prisma.section.findFirstOrThrow({ where: { paroisseId: parish.id, isActive: true } });
  const person = await prisma.person.create({ data: { firstName: "Index", lastName: randomUUID(), birthDate: new Date("2004-02-03"), sex: "F" } });
  let firstMembershipId: string | undefined;
  let secondMembershipId: string | undefined;
  try {
    const first = await prisma.membership.create({ data: { personId: person.id, paroisseId: parish.id, sectionId: section.id, pastoralYear: "2026-2027", isActive: true } });
    firstMembershipId = first.id;
    await assert.rejects(prisma.membership.create({ data: { personId: person.id, paroisseId: parish.id, sectionId: section.id, pastoralYear: "2027-2028", isActive: true } }), /memberships_one_active_per_person_key|unique constraint/i);
    assert.equal(await prisma.membership.count({ where: { personId: person.id, isActive: true } }), 1);
    await prisma.membership.update({ where: { id: first.id }, data: { isActive: false, endDate: new Date() } });
    const second = await prisma.membership.create({ data: { personId: person.id, paroisseId: parish.id, sectionId: section.id, pastoralYear: "2027-2028", isActive: true } });
    secondMembershipId = second.id;

    const before = await prisma.person.findUniqueOrThrow({ where: { id: person.id }, select: { phone: true } });
    await assert.rejects(prisma.$transaction(async (tx) => {
      await tx.person.update({ where: { id: person.id }, data: { phone: "+2250102030405" } });
      await tx.membership.update({ where: { id: second.id }, data: { isActive: false, endDate: new Date() } });
      throw new Error("rollback probe");
    }), /rollback probe/);
    assert.deepEqual(await prisma.person.findUniqueOrThrow({ where: { id: person.id }, select: { phone: true } }), before);
    assert.equal((await prisma.membership.findUniqueOrThrow({ where: { id: second.id } })).isActive, true);
  } finally {
    await prisma.membership.deleteMany({ where: { personId: person.id } });
    await prisma.person.delete({ where: { id: person.id } });
  }
});

test.after(async () => { await prisma.$disconnect(); });
