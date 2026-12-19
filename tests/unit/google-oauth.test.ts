import test from "node:test";
import assert from "node:assert/strict";
import { googleAuthorizationUrl, pkceChallenge, randomUrlToken } from "../../lib/google-auth/oauth";

test("PKCE S256 : vecteur de la RFC 7636 (annexe B)", () => {
  assert.equal(pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
});

test("les valeurs aléatoires du flux font 43 caractères base64url et ne se répètent pas", () => {
  const value = randomUrlToken();
  assert.match(value, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(randomUrlToken(), value);
});

test("l'URL d'autorisation Google porte state, nonce, PKCE S256 et le choix du compte", () => {
  const url = googleAuthorizationUrl({ clientId: "client-cvav", clientSecret: "secret", redirectUri: "https://cvav.example/auth/google/callback" }, { state: "etat", codeVerifier: "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk", nonce: "nonce" });
  assert.equal(url.origin + url.pathname, "https://accounts.google.com/o/oauth2/v2/auth");
  const p = url.searchParams;
  assert.equal(p.get("response_type"), "code");
  assert.equal(p.get("client_id"), "client-cvav");
  assert.equal(p.get("redirect_uri"), "https://cvav.example/auth/google/callback");
  assert.equal(p.get("scope"), "openid email profile");
  assert.equal(p.get("state"), "etat");
  assert.equal(p.get("nonce"), "nonce");
  assert.equal(p.get("code_challenge"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  assert.equal(p.get("code_challenge_method"), "S256");
  assert.equal(p.get("prompt"), "select_account");
  assert.equal(p.get("client_secret"), null, "le secret ne part jamais dans l'URL");
});
