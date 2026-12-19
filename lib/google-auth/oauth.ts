import { createHash, randomBytes } from "node:crypto";

// Client OAuth 2.0 Google minimal (code d'autorisation + PKCE S256), sans
// dépendance : arctic, utilisé jusqu'ici, est abandonné depuis juillet 2026.
// La vérification de l'ID token reste faite par jose (lib/google-auth/server.ts).

export const GOOGLE_AUTHORIZATION_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";

export interface GoogleOAuthConfig { clientId: string; clientSecret: string; redirectUri: string }

/** Valeur aléatoire de 32 octets en base64url : state, code_verifier (43 caractères) et nonce. */
export function randomUrlToken(): string {
  return randomBytes(32).toString("base64url");
}

/** code_challenge = BASE64URL(SHA-256(code_verifier)), RFC 7636 §4.2. */
export function pkceChallenge(codeVerifier: string): string {
  return createHash("sha256").update(codeVerifier).digest("base64url");
}

export function googleAuthorizationUrl(config: GoogleOAuthConfig, flow: { state: string; codeVerifier: string; nonce: string }): URL {
  const url = new URL(GOOGLE_AUTHORIZATION_ENDPOINT);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", flow.state);
  url.searchParams.set("code_challenge", pkceChallenge(flow.codeVerifier));
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("nonce", flow.nonce);
  url.searchParams.set("prompt", "select_account");
  return url;
}

/** Échange le code contre les jetons et renvoie l'ID token. Lève une erreur sans détail exploitable. */
export async function exchangeGoogleCode(config: GoogleOAuthConfig, code: string, codeVerifier: string): Promise<string> {
  const response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: config.redirectUri,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code_verifier: codeVerifier,
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`GOOGLE_TOKEN_HTTP_${response.status}`);
  const body = await response.json() as { id_token?: unknown };
  if (typeof body.id_token !== "string" || body.id_token.length === 0) throw new Error("GOOGLE_TOKEN_NO_ID_TOKEN");
  return body.id_token;
}
