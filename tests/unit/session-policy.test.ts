import test from "node:test";
import assert from "node:assert/strict";
import { MEMBER_ABSOLUTE_MS, MEMBER_IDLE_MS, STAFF_ABSOLUTE_MS, STAFF_IDLE_MS, describeDevice, hashSessionToken, sessionLifetimes } from "../../lib/session-policy";

test("l'encadrement a des sessions plus courtes que les militants", () => {
  assert.deepEqual(sessionLifetimes([{ roleCode: "MILITANT" }]), { idleMs: MEMBER_IDLE_MS, absoluteMs: MEMBER_ABSOLUTE_MS });
  assert.deepEqual(sessionLifetimes([{ roleCode: "PARRAIN_MARRAINE" }]), { idleMs: MEMBER_IDLE_MS, absoluteMs: MEMBER_ABSOLUTE_MS });
  // Un rôle d'encadrement suffit à appliquer la durée courte, même avec le rôle militant.
  assert.deepEqual(sessionLifetimes([{ roleCode: "MILITANT" }, { roleCode: "CHEF" }]), { idleMs: STAFF_IDLE_MS, absoluteMs: STAFF_ABSOLUTE_MS });
  // Aucun rôle : par prudence, durée courte.
  assert.deepEqual(sessionLifetimes([]), { idleMs: STAFF_IDLE_MS, absoluteMs: STAFF_ABSOLUTE_MS });
  assert.ok(STAFF_IDLE_MS < STAFF_ABSOLUTE_MS && MEMBER_IDLE_MS < MEMBER_ABSOLUTE_MS);
});

test("l'empreinte du jeton est stable, hexadécimale et ne contient pas le jeton", () => {
  const hash = hashSessionToken("jeton-exemple");
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(hash, hashSessionToken("jeton-exemple"));
  assert.notEqual(hash, hashSessionToken("jeton-exemplf"));
  assert.ok(!hash.includes("jeton"));
});

test("le résumé d'appareil reste lisible et sans identifiant", () => {
  assert.equal(describeDevice("Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36"), "Chrome sur Android");
  assert.equal(describeDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"), "Safari sur iOS");
  assert.equal(describeDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36 Edg/120.0"), "Edge sur Windows");
  assert.equal(describeDevice("Mozilla/5.0 (X11; Fedora; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0"), "Firefox sur Linux");
  assert.equal(describeDevice(null), null);
});
