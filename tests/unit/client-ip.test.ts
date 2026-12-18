import test from "node:test";
import assert from "node:assert/strict";
import { clientIp, trustedProxyCount } from "../../lib/client-ip";

const headers = (value: string | null) => ({ get: (name: string) => (name === "x-forwarded-for" ? value : null) });

test("la valeur forgée par le client à gauche est ignorée derrière un proxy", () => {
  assert.equal(clientIp(headers("6.6.6.6, 203.0.113.7"), 1), "203.0.113.7");
});

test("avec deux proxys de confiance, on lit l'entrée posée par le plus externe", () => {
  assert.equal(clientIp(headers("6.6.6.6, 203.0.113.7, 10.0.0.2"), 2), "203.0.113.7");
});

test("chaîne courte ou absente : repli prudent", () => {
  assert.equal(clientIp(headers("203.0.113.7"), 2), "203.0.113.7");
  assert.equal(clientIp(headers(null), 1), null);
  assert.equal(clientIp(headers(" , "), 1), null);
});

test("TRUSTED_PROXY_COUNT invalide retombe sur 1", () => {
  assert.equal(trustedProxyCount(undefined), 1);
  assert.equal(trustedProxyCount("abc"), 1);
  assert.equal(trustedProxyCount("0"), 1);
  assert.equal(trustedProxyCount("2"), 2);
});

test("TRUSTED_PROXY_COUNT invalide : un seul avertissement par processus", () => {
  const warnings: unknown[] = [];
  const original = console.warn;
  console.warn = (...args: unknown[]) => { warnings.push(args); };
  try {
    trustedProxyCount("deux");
    trustedProxyCount("-1");
    trustedProxyCount(undefined);
  } finally {
    console.warn = original;
  }
  assert.ok(warnings.length <= 1);
});
