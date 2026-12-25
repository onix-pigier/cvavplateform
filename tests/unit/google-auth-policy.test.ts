import test from "node:test";
import assert from "node:assert/strict";
import { assignableRolesFor, checkGoogleClaims, emailDomain, invitableRolesFor, isGoogleDomainAllowed, isPasswordLoginBlocked, normalizeEmail, outranksRole, parseDomains } from "../../lib/google-auth/policy";

const expected = { clientId: "client-cvav", nonce: "nonce-123", nowSeconds: 1_800_000_000 };
const valid = { iss: "https://accounts.google.com", aud: "client-cvav", exp: 1_800_000_600, sub: "1092", email: "Chef.Equipe@Gmail.com", email_verified: true, nonce: "nonce-123" };

test("des claims Google valides donnent le sub et l'e-mail normalisé", () => {
  assert.deepEqual(checkGoogleClaims(valid, expected), { ok: true, subject: "1092", email: "chef.equipe@gmail.com" });
  assert.equal(checkGoogleClaims({ ...valid, iss: "accounts.google.com" }, expected).ok, true);
  assert.equal(checkGoogleClaims({ ...valid, aud: ["autre", "client-cvav"] }, expected).ok, true);
});

test("chaque claim invalide est refusé avec sa raison", () => {
  assert.deepEqual(checkGoogleClaims({ ...valid, iss: "https://evil.example" }, expected), { ok: false, reason: "ISSUER" });
  assert.deepEqual(checkGoogleClaims({ ...valid, aud: "autre-client" }, expected), { ok: false, reason: "AUDIENCE" });
  assert.deepEqual(checkGoogleClaims({ ...valid, exp: expected.nowSeconds }, expected), { ok: false, reason: "EXPIRED" });
  assert.deepEqual(checkGoogleClaims({ ...valid, nonce: "rejoue" }, expected), { ok: false, reason: "NONCE" });
  assert.deepEqual(checkGoogleClaims({ ...valid, nonce: undefined }, expected), { ok: false, reason: "NONCE" });
  assert.deepEqual(checkGoogleClaims({ ...valid, sub: "" }, expected), { ok: false, reason: "SUBJECT" });
  assert.deepEqual(checkGoogleClaims({ ...valid, email_verified: false }, expected), { ok: false, reason: "EMAIL_NOT_VERIFIED" });
  assert.deepEqual(checkGoogleClaims({ ...valid, email_verified: "true" }, expected), { ok: false, reason: "EMAIL_NOT_VERIFIED" });
});

test("matrice d'invitation : jamais un niveau égal ou supérieur", () => {
  assert.deepEqual([...invitableRolesFor("SUPER_ADMIN")], ["ADMIN_DOYENNE", "ADMIN_PAROISSE", "CHEF", "AUMONIER_DIOCESE", "AUMONIER_DOYENNE", "AUMONIER_PAROISSE"]);
  assert.deepEqual([...invitableRolesFor("ADMIN_DOYENNE")], ["ADMIN_PAROISSE", "AUMONIER_PAROISSE"]);
  assert.deepEqual([...invitableRolesFor("ADMIN_PAROISSE")], ["CHEF"]);
  assert.deepEqual([...invitableRolesFor("CHEF")], []);
  assert.deepEqual([...invitableRolesFor("MILITANT")], []);
  for (const inviter of ["SUPER_ADMIN", "ADMIN_DOYENNE", "ADMIN_PAROISSE"]) assert.ok(!invitableRolesFor(inviter).includes(inviter));
});

test("une affectation sans lieu ou au mauvais niveau ne nomme personne", () => {
  assert.deepEqual(assignableRolesFor({ roleCode: "ADMIN_PAROISSE", scopeType: "PAROISSE", scopeId: "paroisse-1" }), ["CHEF"]);
  assert.deepEqual(assignableRolesFor({ roleCode: "SUPER_ADMIN", scopeType: "PAROISSE", scopeId: "paroisse-1" }), []);
  assert.deepEqual(assignableRolesFor({ roleCode: "ADMIN_DOYENNE", scopeType: "DOYENNE", scopeId: null }), []);
  assert.deepEqual(assignableRolesFor({ roleCode: "CHEF", scopeType: "SECTION", scopeId: "section-1" }), []);
});

test("l'invitant doit être au-dessus de chaque rôle du compte", () => {
  assert.equal(outranksRole("ADMIN_PAROISSE", "CHEF"), true);
  assert.equal(outranksRole("ADMIN_PAROISSE", "MILITANT"), true);
  assert.equal(outranksRole("ADMIN_DOYENNE", "CHEF"), true);
  assert.equal(outranksRole("SUPER_ADMIN", "ADMIN_PAROISSE"), true);
  for (const role of ["SUPER_ADMIN", "ADMIN_DOYENNE", "ADMIN_PAROISSE", "AUMONIER_PAROISSE", "ROLE_INCONNU"]) assert.equal(outranksRole("ADMIN_PAROISSE", role), false, role);
  assert.equal(outranksRole("SUPER_ADMIN", "SUPER_ADMIN"), false);
  assert.equal(outranksRole("CHEF", "ADMIN_PAROISSE"), false);
});

test("restriction de domaine configurable par rôle, jamais pour les chefs", () => {
  const settings = { allowedGoogleDomains: ["DioceseDaloa.org"], googleDomainRoles: ["SUPER_ADMIN", "ADMIN_PAROISSE", "CHEF"] };
  assert.equal(isGoogleDomainAllowed("a@gmail.com", [{ roleCode: "ADMIN_PAROISSE" }], settings), false);
  assert.equal(isGoogleDomainAllowed("a@diocesedaloa.org", [{ roleCode: "ADMIN_PAROISSE" }], settings), true);
  // CHEF reste exempté même s'il figure dans la liste (décision du 18 décembre 2026).
  assert.equal(isGoogleDomainAllowed("chef@gmail.com", [{ roleCode: "CHEF" }], settings), true);
  // Rôle non visé : pas de restriction.
  assert.equal(isGoogleDomainAllowed("a@gmail.com", [{ roleCode: "ADMIN_DOYENNE" }], settings), true);
  // Aucun domaine configuré : tout compte Google vérifié.
  assert.equal(isGoogleDomainAllowed("a@gmail.com", [{ roleCode: "SUPER_ADMIN" }], { allowedGoogleDomains: [], googleDomainRoles: ["SUPER_ADMIN"] }), true);
  assert.equal(isGoogleDomainAllowed("a@gmail.com", [{ roleCode: "SUPER_ADMIN" }], null), true);
});

test("mot de passe refusé à l'encadrement lié à Google ou quand le diocèse l'impose", () => {
  assert.equal(isPasswordLoginBlocked([{ roleCode: "ADMIN_PAROISSE" }], true, false), true);
  assert.equal(isPasswordLoginBlocked([{ roleCode: "ADMIN_PAROISSE" }], false, true), true);
  assert.equal(isPasswordLoginBlocked([{ roleCode: "ADMIN_PAROISSE" }], false, false), false);
  // Chef lié à Google : Google seulement. Chef sans Google : mot de passe, même si le diocèse le coupe à l'encadrement.
  assert.equal(isPasswordLoginBlocked([{ roleCode: "CHEF" }], true, false), true);
  assert.equal(isPasswordLoginBlocked([{ roleCode: "CHEF" }], false, true), false);
  // Les militants gardent leur mot de passe.
  assert.equal(isPasswordLoginBlocked([{ roleCode: "MILITANT" }], false, true), false);
});

test("normalisation des adresses", () => {
  assert.equal(normalizeEmail("  Prenom.Nom@GMAIL.com "), "prenom.nom@gmail.com");
  assert.equal(emailDomain("a@Sub.Example.ORG"), "sub.example.org");
  assert.equal(emailDomain("sans-arobase"), null);
  assert.equal(emailDomain("fin@"), null);
});

test("domaines saisis : nettoyés, sans doublon, ou refusés", () => {
  assert.deepEqual(parseDomains(" @DioceseDaloa.org\ncvav.ci, cvav.ci "), ["diocesedaloa.org", "cvav.ci"]);
  assert.deepEqual(parseDomains("  "), []);
  for (const bad of ["diocese", "a@diocesedaloa.org", "https://cvav.ci", "-x.ci", Array.from({ length: 21 }, (_, i) => `d${i}.ci`).join(" ")]) assert.equal(parseDomains(bad), null, bad);
});
