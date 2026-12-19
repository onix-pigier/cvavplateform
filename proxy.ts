import { NextResponse, type NextRequest } from "next/server";

// proxy.ts (Next 16, ex-middleware) : redirection OPTIMISTE uniquement.
//
// Les cookies de session sont opaques : le proxy ne voit que leur présence.
// Le contrôle réel (session valide en base, rôle, périmètre) est fait côté
// serveur : layouts app/admin, app/militant, app/espace, app/ecrans, puis
// getSession() + authorize() dans chaque page, server action et route API.

const PRODUCTION = process.env.NODE_ENV === "production";
const SESSION_COOKIE = PRODUCTION ? "__Host-cvav_session" : "cvav_session";
const PASSWORD_CHANGE_COOKIE = PRODUCTION ? "__Host-cvav_setup" : "cvav_setup";

export function proxy(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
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

  const isPrivatePage = ["/admin", "/militant", "/espace", "/ecrans"].some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  if (isPrivatePage && !hasSession) {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/militant/:path*", "/admin/:path*", "/ecrans", "/ecrans/:path*", "/espace", "/espace/:path*", "/api/:path*", "/change-password"],
};
