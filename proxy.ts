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

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  // Formulaires du portail : un visiteur reste public, quels que soient ses cookies.
  if (isUnder(pathname, "/api/public")) return NextResponse.next();
  const hasSession = req.cookies.has(SESSION_COOKIE);
  const hasPasswordChange = req.cookies.has(PASSWORD_CHANGE_COOKIE);
  const isPasswordChangeRoute = pathname === "/change-password";
  const isApi = pathname.startsWith("/api/");

  // Changement du secret initial en cours : rien d'autre n'est accessible.
  if (hasPasswordChange && !hasSession) {
    if (isPasswordChangeRoute) return NextResponse.next();
    if (isApi) return NextResponse.json({ error: "PASSWORD_CHANGE_REQUIRED" }, { status: 403 });
    return NextResponse.redirect(new URL("/change-password", req.url));
  }
  if (isPasswordChangeRoute) return NextResponse.redirect(new URL(hasSession ? "/espace" : "/login", req.url));

  const isPrivatePage = ["/admin", "/militant", "/espace", "/ecrans"].some((prefix) => isUnder(pathname, prefix));
  if (isPrivatePage && !hasSession) return loginRedirect(req);

  if (!hasSession) return NextResponse.next();
  const guarded = isUnder(pathname, "/admin") ? ADMIN_AREA_ROLES : isUnder(pathname, "/ecrans") ? SCREENS_ROLES : null;
  const view = await sessionViewForToken(req.cookies.get(SESSION_COOKIE)?.value, { withRoles: Boolean(guarded) });
  if (!view) return isPrivatePage ? loginRedirect(req) : NextResponse.next();

  if (view.method === "RECOVERY" && !isRecoveryPathAllowed(pathname)) {
    if (isApi) return NextResponse.json({ error: "RECOVERY_SCOPE" }, { status: 403 });
    return NextResponse.redirect(new URL("/admin/activites", req.url));
  }
  if (guarded && !view.roles.some((role) => guarded.has(role))) {
    return NextResponse.redirect(new URL(guarded === SCREENS_ROLES ? "/espace" : "/militant/dashboard", req.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/militant/:path*", "/admin/:path*", "/ecrans", "/ecrans/:path*", "/espace", "/espace/:path*", "/api/:path*", "/change-password"],
};
