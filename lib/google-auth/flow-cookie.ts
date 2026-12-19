import "server-only";
import { cookies } from "next/headers";
import { OAUTH_COOKIE_TTL_S } from "@/lib/google-auth/policy";

// État temporaire d'un aller-retour OAuth (10 min, HttpOnly, limité à /auth/google).
// Sa falsification n'ouvre rien : `state` est comparé au paramètre de retour,
// `nonce` à l'ID token signé par Google, l'invitation est revérifiée en base et
// la liaison « compte courant » exige une session valide.
const COOKIE = process.env.NODE_ENV === "production" ? "__Secure-cvav_oauth" : "cvav_oauth";

export type FlowIntent = { kind: "login" } | { kind: "link" } | { kind: "invitation"; token: string };
export type FlowState = { state: string; codeVerifier: string; nonce: string; intent: FlowIntent };

export async function saveFlowState(flow: FlowState) {
  (await cookies()).set(COOKIE, Buffer.from(JSON.stringify(flow)).toString("base64url"), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/auth/google",
    maxAge: OAUTH_COOKIE_TTL_S,
  });
}

export async function takeFlowState(): Promise<FlowState | null> {
  const store = await cookies();
  const raw = store.get(COOKIE)?.value;
  store.delete({ name: COOKIE, path: "/auth/google" });
  if (!raw) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as FlowState;
    if (typeof parsed.state !== "string" || typeof parsed.codeVerifier !== "string" || typeof parsed.nonce !== "string" || !parsed.intent) return null;
    return parsed;
  } catch {
    return null;
  }
}
