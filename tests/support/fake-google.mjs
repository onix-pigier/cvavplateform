// Chargé dans le serveur de test (scripts/run-test-db-suite.ts) : joue les deux adresses de Google que l'application
// appelle, l'échange du code et les clés publiques. Tout le reste, dont la vérification du jeton, est le vrai code.
// L'envoi des notifications push (fcm.googleapis.com) est renvoyé vers le port local écrit dans l'adresse par le test.
// Le « code » reçu est la fiche du compte choisi, écrite par le test : { sub, email, nonce, challenge }.
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { EventEmitter } from "node:events";
import https from "node:https";
import { syncBuiltinESMExports } from "node:module";
import { Readable } from "node:stream";

const realFetch = globalThis.fetch;
// Avec ce fichier, n'importe qui peut se connecter sous n'importe quel compte lié : il refuse de se charger ailleurs qu'en test.
if (process.env.NODE_ENV === "production" || !/@(localhost|127\.0\.0\.1):5433\/app_test(\?|$)/.test(process.env.DATABASE_URL ?? "")) throw new Error("fake-google.mjs est réservé à la base app_test.");

const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
let pair;
const keys = () => pair ??= generateKeyPairSync("rsa", { modulusLength: 2048 });

// jose lit les clés publiques avec https.get, pas avec fetch.
const realGet = https.get;
https.get = (url, ...rest) => {
  if (String(url) !== "https://www.googleapis.com/oauth2/v3/certs") return realGet(url, ...rest);
  const body = JSON.stringify({ keys: [{ ...keys().publicKey.export({ format: "jwk" }), kid: "essai", alg: "RS256", use: "sig" }] });
  const request = new EventEmitter();
  setImmediate(() => request.emit("response", Object.assign(Readable.from([Buffer.from(body)]), { statusCode: 200 })));
  return request;
};
syncBuiltinESMExports();

globalThis.fetch = async (input, init) => {
  const url = String(input instanceof Request ? input.url : input);
  if (url === "https://oauth2.googleapis.com/token") {
    const form = new URLSearchParams(init.body);
    const { sub, email, nonce, challenge } = JSON.parse(Buffer.from(form.get("code"), "base64url").toString());
    if (createHash("sha256").update(form.get("code_verifier")).digest("base64url") !== challenge) return Response.json({ error: "invalid_grant" }, { status: 400 });
    const now = Math.floor(Date.now() / 1000);
    const content = `${encode({ alg: "RS256", kid: "essai" })}.${encode({ iss: "https://accounts.google.com", aud: form.get("client_id"), sub, email, email_verified: true, nonce, iat: now, exp: now + 300 })}`;
    return Response.json({ id_token: `${content}.${sign("sha256", Buffer.from(content), keys().privateKey).toString("base64url")}` });
  }
  const push = url.match(/^https:\/\/fcm\.googleapis\.com\/fcm\/send\/essai-(\d+)-(.+)$/);
  if (push) return realFetch(`http://127.0.0.1:${push[1]}/${push[2]}`, init);
  return realFetch(input, init);
};
