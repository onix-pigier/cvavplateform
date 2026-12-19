import type { Route } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { createSession, getSession } from "@/lib/auth";
import { clientIp } from "@/lib/client-ip";
import { takeFlowState } from "@/lib/google-auth/flow-cookie";
import { exchangeGoogleCode } from "@/lib/google-auth/oauth";
import { googleConfig, linkForCurrentAccount, linkWithInvitation, resolveGoogleLogin, verifyGoogleIdToken, type GoogleOutcome } from "@/lib/google-auth/server";
import { logger } from "@/lib/logger";
import { consumeRateLimit } from "@/lib/rate-limit";
import { roleHomePath } from "@/lib/role-home";

const WINDOW_MS = 15 * 60 * 1000;

function fail(code: string): never {
  redirect(`/login?erreur=${code}` as Route);
}

export async function GET(request: NextRequest) {
  const ip = clientIp(await headers()) ?? "unknown";
  if (!consumeRateLimit(`google-callback:${ip}`, 30, WINDOW_MS).allowed) fail("trop-de-tentatives");

  const config = googleConfig();
  if (!config) fail("google-indisponible");

  const flow = await takeFlowState();
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  if (!flow || !code || params.get("state") !== flow.state) {
    logger.warn("google_callback_rejected", { reason: "state" });
    fail("google-refuse");
  }

  let idToken: string;
  try {
    idToken = await exchangeGoogleCode(config, code, flow.codeVerifier);
  } catch {
    logger.warn("google_callback_rejected", { reason: "code_exchange" });
    fail("google-refuse");
  }

  const claims = await verifyGoogleIdToken(idToken, config.clientId, flow.nonce);
  if (!claims.ok) {
    logger.warn("google_callback_rejected", { reason: claims.reason });
    fail("google-refuse");
  }

  let outcome: GoogleOutcome;
  if (flow.intent.kind === "invitation") {
    outcome = await linkWithInvitation(flow.intent.token, claims.subject, claims.email);
  } else if (flow.intent.kind === "link") {
    const session = await getSession();
    if (!session) redirect("/login");
    outcome = await linkForCurrentAccount(session.accountId, claims.subject, claims.email);
    if (outcome.ok) redirect("/espace/appareils?google=lie" as Route);
  } else {
    outcome = await resolveGoogleLogin(claims.subject, claims.email);
  }

  if (!outcome.ok) {
    logger.warn("google_login_refused", { reason: outcome.error });
    fail(outcome.error);
  }

  const session = await createSession(outcome.accountId, { method: "GOOGLE" });
  redirect(roleHomePath(session.roles) as Route);
}
