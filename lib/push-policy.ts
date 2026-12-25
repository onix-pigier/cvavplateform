import { importJWK, SignJWT } from "jose";

/** Services d'envoi des navigateurs : Chrome et Edge récent, Firefox, Safari, Edge sous Windows. */
const PUSH_HOSTS = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)$/;

/** Le serveur appelle cette adresse, fournie par un navigateur : seuls les services connus sont acceptés. */
export function isPushEndpoint(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2_048 || !URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === "https:" && !url.port && !url.username && !url.password && PUSH_HOSTS.test(url.hostname);
}

export type PushKeys = { publicKey: string; privateKey: string };

/** En-tête VAPID (RFC 8292) : prouve au service d'envoi que l'alerte vient de ce site. */
export async function vapidAuthorization(endpoint: string, { publicKey, privateKey }: PushKeys, subject: string) {
  const point = Buffer.from(publicKey, "base64url");
  const key = await importJWK({ kty: "EC", crv: "P-256", x: point.subarray(1, 33).toString("base64url"), y: point.subarray(33).toString("base64url"), d: privateKey }, "ES256");
  const token = await new SignJWT().setProtectedHeader({ typ: "JWT", alg: "ES256" }).setAudience(new URL(endpoint).origin).setSubject(subject).setExpirationTime("12h").sign(key);
  return `vapid t=${token}, k=${publicKey}`;
}
