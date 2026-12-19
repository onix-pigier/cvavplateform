import { generateCodeVerifier, generateState } from "arctic";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { saveFlowState, type FlowIntent } from "@/lib/google-auth/flow-cookie";
import { googleClient } from "@/lib/google-auth/server";

// Départ vers Google. ?invitation=<jeton> : liaison sur invitation ;
// ?lier=1 : liaison au compte déjà connecté ; sinon connexion simple.
export async function GET(request: NextRequest) {
  const google = googleClient();
  if (!google) redirect("/login?erreur=google-indisponible");

  const params = request.nextUrl.searchParams;
  const invitation = params.get("invitation");
  let intent: FlowIntent = { kind: "login" };
  if (invitation && /^[A-Za-z0-9_-]{20,100}$/.test(invitation)) intent = { kind: "invitation", token: invitation };
  else if (params.get("lier") === "1") {
    if (!(await getSession())) redirect("/login");
    intent = { kind: "link" };
  }

  const state = generateState();
  const codeVerifier = generateCodeVerifier();
  const nonce = generateState();
  await saveFlowState({ state, codeVerifier, nonce, intent });

  const url = google.client.createAuthorizationURL(state, codeVerifier, ["openid", "email", "profile"]);
  url.searchParams.set("nonce", nonce);
  url.searchParams.set("prompt", "select_account");
  redirect(url.toString());
}
