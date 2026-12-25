import { randomBytes } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { sessionViewForToken } from "@/lib/session-store";
import { isRecoveryPathAllowed } from "@/lib/recovery-policy";

// proxy.ts (Next 16, ex-middleware, runtime Node).
//
// Partout : redirection selon la présence des cookies opaques.
// /admin et /ecrans : session et rôle vérifiés en base ici, pour répondre par
// une vraie redirection HTTP. Les layouts de ces espaces sont rendus en flux
// (app/loading.tsx) : une redirection depuis le layout arrive après un statut
// 200, et les pages statiques de /ecrans seraient déjà envoyées.
// Session de secours d'un chef : seules les activités (liste, fiche, appel)
// sont ouvertes ; tout le reste renvoie vers la liste des activités.
// Le périmètre reste vérifié par getSession() + authorize() dans chaque page,
// server action et route API.
//
// Toutes les pages reçoivent aussi la politique de sécurité du contenu (CSP).

const PRODUCTION = process.env.NODE_ENV === "production";
const SESSION_COOKIE = PRODUCTION ? "__Host-cvav_session" : "cvav_session";
const PASSWORD_CHANGE_COOKIE = PRODUCTION ? "__Host-cvav_setup" : "cvav_setup";

// Mêmes listes que app/admin/layout.tsx et app/ecrans/layout.tsx.
const ADMIN_AREA_ROLES = new Set(["SUPER_ADMIN", "ADMIN_DOYENNE", "ADMIN_PAROISSE", "CHEF", "CHEF_TERRAIN", "AUMONIER_DIOCESE", "AUMONIER_DOYENNE", "AUMONIER_PAROISSE"]);
const SCREENS_ROLES = new Set(["SUPER_ADMIN", "ADMIN_DOYENNE", "ADMIN_PAROISSE"]);

function isUnder(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function loginRedirect(req: NextRequest) {
  const loginUrl = new URL("/login", req.url);
  loginUrl.searchParams.set("next", `${req.nextUrl.pathname}${req.nextUrl.search}`);
  return NextResponse.redirect(loginUrl);
}

/**
 * Seuls les scripts qui portent le code de cette réponse s'exécutent ; Next lit ce code dans l'en-tête de la requête.
 * Les styles restent permis en ligne : React écrit des attributs `style`.
 */
function contentSecurityPolicy(nonce: string) {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${PRODUCTION ? "" : " 'unsafe-eval'"}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    `connect-src 'self'${PRODUCTION ? "" : " ws:"}`,
    // Le contrôle anti-robot Turnstile s'affiche dans un cadre de Cloudflare.
    "frame-src https://challenges.cloudflare.com",
    // Le service worker des notifications (public/sw.js).
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export async function proxy(req: NextRequest) {
  const refused = isGuarded(req.nextUrl.pathname) ? await guard(req) : null;
  if (refused || req.nextUrl.pathname.startsWith("/api/")) return refused ?? NextResponse.next();
  const policy = contentSecurityPolicy(randomBytes(16).toString("base64"));
  const headers = new Headers(req.headers);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

const isGuarded = (pathname: string) => ["/militant", "/admin", "/ecrans", "/espace", "/api", "/change-password"].some((prefix) => isUnder(pathname, prefix));

/** Redirection ou refus ; null : la page peut être rendue. */
async function guard(req: NextRequest): Promise<NextResponse | null> {
  const { pathname } = req.nextUrl;
  // Formulaires du portail : un visiteur reste public, quels que soient ses cookies.
  if (isUnder(pathname, "/api/public")) return null;
  const hasSession = req.cookies.has(SESSION_COOKIE);
  const hasPasswordChange = req.cookies.has(PASSWORD_CHANGE_COOKIE);
  const isPasswordChangeRoute = pathname === "/change-password";
  const isApi = pathname.startsWith("/api/");

  // Changement du secret initial en cours : rien d'autre n'est accessible.
  if (hasPasswordChange && !hasSession) {
    if (isPasswordChangeRoute) return null;
    if (isApi) return NextResponse.json({ error: "PASSWORD_CHANGE_REQUIRED" }, { status: 403 });
    return NextResponse.redirect(new URL("/change-password", req.url));
  }
  if (isPasswordChangeRoute) return NextResponse.redirect(new URL(hasSession ? "/espace" : "/login", req.url));

  const isPrivatePage = ["/admin", "/militant", "/espace", "/ecrans"].some((prefix) => isUnder(pathname, prefix));
  if (isPrivatePage && !hasSession) return loginRedirect(req);

  if (!hasSession) return null;
  const guarded = isUnder(pathname, "/admin") ? ADMIN_AREA_ROLES : isUnder(pathname, "/ecrans") ? SCREENS_ROLES : null;
  const view = await sessionViewForToken(req.cookies.get(SESSION_COOKIE)?.value, { withRoles: Boolean(guarded) });
  if (!view) return isPrivatePage ? loginRedirect(req) : null;

  if (view.method === "RECOVERY" && !isRecoveryPathAllowed(pathname)) {
    if (isApi) return NextResponse.json({ error: "RECOVERY_SCOPE" }, { status: 403 });
    return NextResponse.redirect(new URL("/admin/activites", req.url));
  }
  if (guarded && !view.roles.some((role) => guarded.has(role))) {
    return NextResponse.redirect(new URL(guarded === SCREENS_ROLES ? "/espace" : "/militant/dashboard", req.url));
  }

  return null;
}

export const config = {
  // Tout sauf les fichiers : ni les ressources de Next, ni /assets.
  matcher: ["/((?!_next/static|_next/image|assets/|favicon.ico|robots.txt|sitemap.xml).*)"],
};
