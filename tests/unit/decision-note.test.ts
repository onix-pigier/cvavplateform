import test from "node:test";
import assert from "node:assert/strict";
import { decisionNoteError, isNoteRequired, NOTE_MAX_LENGTH, NOTE_MIN_LENGTH } from "../../lib/members/decision-note";

const REFUSAL = "Indiquez le motif du refus (au moins 5 caractères).";
const ARBITRATION = "Indiquez le motif de la décision d’arbitrage (au moins 5 caractères).";

test("constantes du contrat", () => {
  assert.equal(NOTE_MIN_LENGTH, 5);
  assert.equal(NOTE_MAX_LENGTH, 500);
});

test("motif obligatoire pour tout refus et toute décision d'arbitrage", () => {
  assert.equal(isNoteRequired("REJECT", false), true);
  assert.equal(isNoteRequired("APPROVE", true), true);
  assert.equal(isNoteRequired("LINK_EXISTING", true), true);
  assert.equal(isNoteRequired("APPROVE", false), false);
  assert.equal(isNoteRequired("PROPOSE", false), false);
});

test("refus sans motif suffisant", () => {
  for (const note of [null, undefined, "", "   ", "non", "  abcd  "]) assert.equal(decisionNoteError(note, "REJECT", false), REFUSAL);
  assert.equal(decisionNoteError(null, "REJECT", true), REFUSAL, "un refus en arbitrage reste un refus");
});

test("décision d'arbitrage sans motif suffisant (approbation de mutation comprise)", () => {
  assert.equal(decisionNoteError("", "APPROVE", true), ARBITRATION);
  assert.equal(decisionNoteError("ok", "CREATE_NEW", true), ARBITRATION);
});

test("motif valide, approbation ordinaire sans motif, et plafond", () => {
  assert.equal(decisionNoteError("  Identité non vérifiable ", "REJECT", false), null);
  assert.equal(decisionNoteError(null, "APPROVE", false), null);
  assert.equal(decisionNoteError("x".repeat(501), "APPROVE", false), "Le motif ne peut pas dépasser 500 caractères.");
});
