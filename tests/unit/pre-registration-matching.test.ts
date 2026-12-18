import test from "node:test";
import assert from "node:assert/strict";
import { isPossibleDuplicateCandidate, normalizePhoneDigits } from "../../lib/members/pre-registration-matching";

const birthDate = new Date("2005-04-12T00:00:00.000Z");
const registration = { firstName: "Jean", lastName: "Kouassi", birthDate, phone: "+225 07 12 34 56 78", email: "jean@example.test" };

test("exact civil identity is a signal for human arbitration", () => {
  assert.equal(isPossibleDuplicateCandidate({ firstName: "jean", lastName: "KOUASSI", birthDate, phone: null }, registration), true);
});

test("phone formatting is normalized, but a shared phone is only a possible match", () => {
  assert.equal(normalizePhoneDigits("+225 (07) 12-34-56-78"), "2250712345678");
  assert.equal(isPossibleDuplicateCandidate({ firstName: "Autre", lastName: "Personne", birthDate: new Date("1999-01-01T00:00:00.000Z"), phone: "00225 07 12 34 56 78" }, registration), true);
  assert.equal(isPossibleDuplicateCandidate({ firstName: "Autre", lastName: "Personne", birthDate, phone: "1234" }, registration), false);
});

test("email is a possible-match signal, not a proof of identity", () => {
  assert.equal(isPossibleDuplicateCandidate({ firstName: "Autre", lastName: "Personne", birthDate, phone: null, email: "JEAN@example.test" }, registration), true);
  assert.equal(isPossibleDuplicateCandidate({ firstName: "Autre", lastName: "Personne", birthDate, phone: null, email: null }, registration), false);
});
