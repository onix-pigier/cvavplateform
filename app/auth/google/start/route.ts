import type { Route } from "next";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { saveFlowState, type FlowIntent } from "@/lib/google-auth/flow-cookie";
import { googleAuthorizationUrl, randomUrlToken } from "@/lib/google-auth/oauth";
import { googleConfig } from "@/lib/google-auth/server";

// Départ vers Google. ?invitation=<jeton> : liaison sur invitation ;
// ?lier=1 : liaison au compte déjà connecté ; sinon connexion simple.
export async function GET(request: NextRequest) {
  const config = googleConfig();
  if (!config) redirect("/login?erreur=google-indisponible");

  const params = request.nextUrl.searchParams;
  const invitation = params.get("invitation");
  let intent: FlowIntent = { kind: "login" };
  if (invitation && /^[A-Za-z0-9_-]{20,100}$/.test(invitation)) intent = { kind: "invitation", token: invitation };
  else if (params.get("lier") === "1") {
    if (!(await getSession())) redirect("/login");
    intent = { kind: "link" };
  }

  const flow = { state: randomUrlToken(), codeVerifier: randomUrlToken(), nonce: randomUrlToken() };
  await saveFlowState({ ...flow, intent });
  redirect(googleAuthorizationUrl(config, flow).toString() as Route);
}
