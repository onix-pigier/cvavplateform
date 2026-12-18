import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { consumeLoginAttempt, LOGIN_LIMITS } from "../../lib/login-throttle";

const uniqueId = () => `CVAV-TEST-${randomUUID()}`;
const uniqueIp = () => `ip-${randomUUID()}`;

test("5 essais par IP et identifiant, puis refus ; une autre IP reste possible", () => {
  const id = uniqueId();
  const ip = uniqueIp();
  for (let i = 0; i < LOGIN_LIMITS.perIpAndUsername; i += 1) assert.equal(consumeLoginAttempt(ip, id), true);
  assert.equal(consumeLoginAttempt(ip, id), false);
  assert.equal(consumeLoginAttempt(uniqueIp(), id), true, "un tiers depuis une IP ne verrouille pas le compte pour les autres");
});

test("limite par IP : le balayage de matricules est freiné", () => {
  const ip = uniqueIp();
  for (let i = 0; i < LOGIN_LIMITS.perIp; i += 1) assert.equal(consumeLoginAttempt(ip, uniqueId()), true);
  assert.equal(consumeLoginAttempt(ip, uniqueId()), false);
});

test("plafond global par identifiant contre une attaque distribuée", () => {
  const id = uniqueId();
  for (let i = 0; i < LOGIN_LIMITS.perUsername; i += 1) assert.equal(consumeLoginAttempt(uniqueIp(), id), true);
  assert.equal(consumeLoginAttempt(uniqueIp(), id), false);
});
