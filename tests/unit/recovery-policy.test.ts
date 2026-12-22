import test from "node:test";
import assert from "node:assert/strict";
import {
  RECOVERY_MAX_DAYS,
  RECOVERY_SESSION_MS,
  generateRecoveryCode,
  hashRecoveryCode,
  isRecentAuthentication,
  isRecoveryFreezeWindow,
  isRecoveryPathAllowed,
  normalizeRecoveryCode,
  recoveryRoles,
  recoverySessionExpiry,
  recoveryValidityDays,
} from "../../lib/recovery-policy";

test("un code de secours est lisible, unique et se saisit sans tenir compte des tirets ni de la casse", () => {
  const code = generateRecoveryCode();
  assert.match(code, /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  assert.doesNotMatch(code, /[01IOL]/);
  assert.notEqual(generateRecoveryCode(), code);
  const normalized = normalizeRecoveryCode(code.toLowerCase().replace(/-/g, " "));
  assert.equal(normalized, code.replace(/-/g, ""));
  assert.equal(hashRecoveryCode(normalized!), hashRecoveryCode(normalizeRecoveryCode(code)!));
  assert.equal(normalizeRecoveryCode("ABCD-EFGH"), null);
  assert.equal(normalizeRecoveryCode("ABCD-EFGH-JKM0"), null, "0 ne fait pas partie de l'alphabet");
});

test("la validité est bornée à 30 jours et la session à 4 h sans dépasser la fin du code", () => {
  assert.equal(recoveryValidityDays(90), RECOVERY_MAX_DAYS);
  assert.equal(recoveryValidityDays("3"), 3);
  assert.equal(recoveryValidityDays(0), 7);
  assert.equal(recoveryValidityDays("abc"), 7);
  const now = Date.UTC(2026, 11, 20, 8);
  assert.equal(recoverySessionExpiry(now, new Date(now + 30 * 86_400_000)).getTime(), now + RECOVERY_SESSION_MS);
  assert.equal(recoverySessionExpiry(now, new Date(now + 3_600_000)).getTime(), now + 3_600_000);
});

test("une session de secours ne garde que les sections du responsable, en rôle réduit", () => {
  const roles = [
    { roleCode: "CHEF", scopeType: "SECTION", scopeId: "section-1" },
    { roleCode: "ADMIN_PAROISSE", scopeType: "PAROISSE", scopeId: "paroisse-1" },
    { roleCode: "MILITANT", scopeType: "SELF", scopeId: "personne-1" },
    { roleCode: "CHEF", scopeType: "SECTION", scopeId: null },
  ];
  assert.deepEqual(recoveryRoles(roles), [{ roleCode: "CHEF_TERRAIN", scopeType: "SECTION", scopeId: "section-1" }]);
});

test("seuls les écrans et API d'activité sont ouverts en secours, sans création", () => {
  for (const path of ["/admin/activites", "/admin/activites/abc", "/api/activities", "/api/activities/abc/presences/close"]) assert.ok(isRecoveryPathAllowed(path), path);
  for (const path of ["/admin/activites/nouvelle", "/admin/dashboard", "/admin/personnes", "/espace", "/api/requests", "/admin/activitesx"]) assert.ok(!isRecoveryPathAllowed(path), path);
});

test("la délivrance exige une connexion de moins de 15 minutes, hors accès de secours", () => {
  const now = Date.now();
  assert.ok(isRecentAuthentication({ createdAt: new Date(now - 5 * 60_000), method: "GOOGLE" }, now));
  assert.ok(!isRecentAuthentication({ createdAt: new Date(now - 16 * 60_000), method: "PASSWORD" }, now));
  assert.ok(!isRecentAuthentication({ createdAt: new Date(now - 60_000), method: "RECOVERY" }, now));
});

test("en secours, le gel n'est permis que de 24 h avant le début jusqu'à la fin de l'activité", () => {
  const start = Date.UTC(2026, 11, 27, 9);
  const activity = { startDate: new Date(start), endDate: new Date(start + 2 * 3_600_000) };
  assert.ok(isRecoveryFreezeWindow(activity, start - 23 * 3_600_000));
  assert.ok(isRecoveryFreezeWindow(activity, start + 3_600_000));
  assert.ok(!isRecoveryFreezeWindow(activity, start - 25 * 3_600_000));
  assert.ok(!isRecoveryFreezeWindow(activity, start + 3 * 3_600_000));
});
