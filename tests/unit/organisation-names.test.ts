import test from "node:test";
import assert from "node:assert/strict";
import { canonicalDeaneryName, createDeanerySchema, createParishSchema, isSamePlaceName } from "../../modules/organisation/schema";

test("deux noms de lieux identiques aux accents, à la casse et à la ponctuation près sont un doublon", () => {
  assert.ok(isSamePlaceName("Saint-Étienne", "SAINT ETIENNE"));
  assert.ok(isSamePlaceName("Sacré-Cœur", "sacre coeur"));
  assert.ok(isSamePlaceName("Sainte-Cécile — Orly II", "Sainte-Cecile Orly II"));
  assert.ok(!isSamePlaceName("Saint-Jean", "Saint-Jean-Baptiste"));
});

test("un doyenné est enregistré avec un seul préfixe « Doyenné »", () => {
  assert.equal(canonicalDeaneryName("Saint-Paul"), "Doyenné Saint-Paul");
  assert.equal(canonicalDeaneryName(" doyenne  Doyenné Saint-Paul "), "Doyenné Saint-Paul");
  assert.equal(createDeanerySchema.safeParse({ name: "Doyenné" }).success, false);
  assert.equal(createDeanerySchema.safeParse({ name: "" }).success, false);
});

test("une paroisse demande un doyenné et une ville, existante ou nouvelle ; les identifiants du seed sont acceptés", () => {
  const base = { name: "Saint-Paul", doyenneId: "doyenne-doyenne-louis-ble" };
  assert.ok(createParishSchema.safeParse({ ...base, villeId: "ville-daloa", villeName: "", region: "", address: "" }).success);
  assert.ok(createParishSchema.safeParse({ ...base, villeName: "Zaïbo" }).success);
  const missing = createParishSchema.safeParse({ ...base, villeId: "" });
  assert.deepEqual(missing.error?.issues.map((issue) => issue.path[0]), ["villeId"]);
});
