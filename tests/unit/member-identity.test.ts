import test from "node:test";
import assert from "node:assert/strict";
import { fieldErrorsOf, identitySchema, isSamePersonName } from "../../lib/members/identity";
import { isUnder18 } from "../../lib/members/age";
import { createCertificateRequestSchema } from "../../modules/requests/schema";

test("la majorité tombe le jour des 18 ans", () => {
  const now = new Date(2026, 11, 20, 12);
  assert.equal(isUnder18(new Date(2008, 11, 20), now), false);
  assert.equal(isUnder18(new Date(2008, 11, 21), now), true);
  assert.equal(isUnder18(new Date(""), now), false, "date pas encore saisie");
});

test("même personne malgré les accents, la casse et l'ordre des mots", () => {
  const awa = { firstName: "Awa Thérèse", lastName: "Kouassi" };
  assert.equal(isSamePersonName(awa, { firstName: "KOUASSI", lastName: "awa  therese" }), true);
  assert.equal(isSamePersonName(awa, { firstName: "Awa", lastName: "Kouassi" }), false);
});

test("une identité invalide rend un message par champ, une valide est nettoyée", () => {
  const valid = { firstName: " Awa ", lastName: "Kouassi", birthDate: "2000-02-29", sex: "F", phone: "", email: " Awa@Exemple.CI " };
  const parsed = identitySchema.parse(valid);
  assert.deepEqual([parsed.firstName, parsed.phone, parsed.email], ["Awa", undefined, "awa@exemple.ci"]);
  for (const birthDate of ["2001-02-29", "2999-01-01", "1850-01-01", ""]) assert.equal(identitySchema.safeParse({ ...valid, birthDate }).success, false, birthDate);
  const empty = identitySchema.safeParse({});
  assert.deepEqual(Object.keys(fieldErrorsOf(empty.error!)).sort(), ["birthDate", "firstName", "lastName", "sex"]);
});

test("une demande nomme toujours le rôle actif de son auteur", () => {
  const request = { role: "CHEF", scopeId: "section-1", requestTypeId: "type-1", requesterId: "personne-1" };
  assert.equal(createCertificateRequestSchema.safeParse(request).success, true);
  assert.equal(createCertificateRequestSchema.safeParse({ ...request, role: undefined }).success, false);
  assert.equal(createCertificateRequestSchema.safeParse({ ...request, details: "x".repeat(2001) }).success, false);
});
