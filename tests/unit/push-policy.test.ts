import test from "node:test";
import assert from "node:assert/strict";
import { createPublicKey, generateKeyPairSync } from "node:crypto";
import { jwtVerify } from "jose";
import { isPushEndpoint, vapidAuthorization } from "@/lib/push-policy";

test("seules les adresses des services de notification connus sont appelées par le serveur", () => {
  for (const accepted of ["https://fcm.googleapis.com/fcm/send/abc", "https://updates.push.services.mozilla.com/wpush/v2/abc", "https://web.push.apple.com/abc", "https://wns2-par02p.notify.windows.com/w/?token=abc"]) assert.ok(isPushEndpoint(accepted), accepted);
  for (const refused of ["http://fcm.googleapis.com/x", "https://127.0.0.1/x", "https://169.254.169.254/latest", "https://fcm.googleapis.com:8443/x", "https://fcm.googleapis.com.example.org/x", "https://example.org/fcm.googleapis.com", "https://fcm.googleapis.com@example.org/x", "https://a:b@fcm.googleapis.com/x", "https://evilpush.apple.com/x", "https://push.apple.com.example.org/x", `https://fcm.googleapis.com/${"a".repeat(2_048)}`, "pas une adresse", "", null, { toString: () => "https://fcm.googleapis.com/x" }]) assert.equal(isPushEndpoint(refused), false, String(refused));
});

test("l’en-tête VAPID est signé pour le service appelé, et expire dans la journée", async () => {
  const jwk = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ format: "jwk" });
  const publicKey = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x!, "base64url"), Buffer.from(jwk.y!, "base64url")]).toString("base64url");
  const header = await vapidAuthorization("https://fcm.googleapis.com/fcm/send/abc", { publicKey, privateKey: jwk.d! }, "https://cvav.example");
  const [, token, key] = header.match(/^vapid t=([^,]+), k=(.+)$/)!;
  assert.equal(key, publicKey);
  const { payload } = await jwtVerify(token!, createPublicKey({ key: { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y }, format: "jwk" }), { audience: "https://fcm.googleapis.com", algorithms: ["ES256"] });
  assert.equal(payload.sub, "https://cvav.example");
  assert.ok(payload.exp! - Date.now() / 1000 <= 24 * 3600, "la RFC 8292 refuse plus de 24 h");
});
