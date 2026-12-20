import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { canDecideForParish, decisionErrorMessage, decisionSchema, preRegistrationRecipients } from "../../lib/members/pre-registration-review";

const parish = { id: "paroisse-a", doyenneId: "doyenne-1" };

test("l'admin de doyenné décide pour les paroisses de son doyenné uniquement", () => {
  assert.equal(canDecideForParish([{ roleCode: "ADMIN_DOYENNE", scopeType: "DOYENNE", scopeId: "doyenne-1" }], parish), true);
  assert.equal(canDecideForParish([{ roleCode: "ADMIN_DOYENNE", scopeType: "DOYENNE", scopeId: "doyenne-2" }], parish), false);
  assert.equal(canDecideForParish([{ roleCode: "AUMONIER_DOYENNE", scopeType: "DOYENNE", scopeId: "doyenne-1" }], parish), false);
});

test("l'admin paroisse ne décide que pour sa paroisse", () => {
  assert.equal(canDecideForParish([{ roleCode: "ADMIN_PAROISSE", scopeType: "PAROISSE", scopeId: "paroisse-a" }], parish), true);
  assert.equal(canDecideForParish([{ roleCode: "ADMIN_PAROISSE", scopeType: "PAROISSE", scopeId: "paroisse-b" }], parish), false);
});

const base = { requestId: randomUUID(), sectionId: "", teamId: "" };

test("le schéma nettoie le motif et plafonne sa longueur avec un message clair", () => {
  const parsed = decisionSchema.safeParse({ ...base, decision: "REJECT", note: "  Identité non vérifiable  " });
  assert.equal(parsed.success, true);
  if (parsed.success) assert.equal(parsed.data.note, "Identité non vérifiable");
  assert.equal(decisionSchema.safeParse({ ...base, decision: "APPROVE", note: null }).success, true);
  const tooLong = decisionSchema.safeParse({ ...base, decision: "REJECT", note: "x".repeat(501) });
  assert.equal(tooLong.success, false);
  if (!tooLong.success) assert.equal(decisionErrorMessage(tooLong.error), "Le motif ne peut pas dépasser 500 caractères.");
});

test("la section du référentiel, dont l'identifiant n'est pas un uuid, est acceptée", () => {
  assert.equal(decisionSchema.safeParse({ ...base, decision: "APPROVE", note: "", sectionId: "section-paroisse-doyenne-louis-ble-saint-pierre" }).success, true);
});

const approvers = [
  { accountId: "admin-paroisse", roleCode: "ADMIN_PAROISSE", scopeType: "PAROISSE", scopeId: "paroisse-a" },
  { accountId: "cumul", roleCode: "ADMIN_PAROISSE", scopeType: "PAROISSE", scopeId: "paroisse-a" },
  { accountId: "cumul", roleCode: "ADMIN_DOYENNE", scopeType: "DOYENNE", scopeId: "doyenne-1" },
  { accountId: "admin-doyenne", roleCode: "ADMIN_DOYENNE", scopeType: "DOYENNE", scopeId: "doyenne-1" },
  { accountId: "autre-doyenne", roleCode: "ADMIN_DOYENNE", scopeType: "DOYENNE", scopeId: "doyenne-2" },
  { accountId: "chef", roleCode: "CHEF", scopeType: "SECTION", scopeId: "section-1" },
  { accountId: "chef-ailleurs", roleCode: "CHEF", scopeType: "SECTION", scopeId: "section-9" },
  { accountId: "diocese", roleCode: "SUPER_ADMIN", scopeType: "DIOCESE", scopeId: "diocese-1" },
];

test("notification d'une demande ordinaire : paroisse, chefs et doyenné de la paroisse, sans doublon", () => {
  const recipients = preRegistrationRecipients(approvers, parish, new Set(["section-1"]), false);
  assert.deepEqual([...recipients].sort(), ["admin-doyenne", "admin-paroisse", "chef", "cumul"]);
});

test("notification d'un arbitrage : uniquement les SUPER_ADMIN diocésains", () => {
  assert.deepEqual([...preRegistrationRecipients(approvers, parish, new Set(["section-1"]), true)], ["diocese"]);
});

test("sans responsable local, la demande ordinaire remonte au diocèse", () => {
  const recipients = preRegistrationRecipients(approvers, { id: "paroisse-z", doyenneId: "doyenne-9" }, new Set(), false);
  assert.deepEqual([...recipients], ["diocese"]);
});
