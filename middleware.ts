import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose";

// D-015 : les segments (public)/(auth)/(militant)/(admin) sont physiquement
// isolés. Ce middleware vérifie le rôle AVANT le rendu de la page — jamais
// un contrôle d'accès recodé à la main dans chaque composant.
//
// Remarque : le middleware tourne en Edge Runtime, donc pas d'accès direct à
// Prisma ici. On se contente de vérifier la présence et la validité du JWT
// de session ; la résolution RBAC fine (lib/rbac/authorize.ts) se fait dans
// les Route Handlers / Server Actions, côté Node.

const SESSION_COOKIE = "cvav_session";
const SESSION_ISSUER = "cvav-platform";
const SESSION_AUDIENCE = "cvav-web";

function getSecret(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET manquant ou trop court.");
  return new TextEncoder().encode(secret);
}

interface MinimalSession {
  roles?: { roleCode: string }[];
  mustChangePassword?: boolean;
}

async function readSession(req: NextRequest): Promise<MinimalSession | null> {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSecret(), { issuer: SESSION_ISSUER, audience: SESSION_AUDIENCE });
    return payload as MinimalSession;
  } catch {
    return null;
  }
}

function hasAnyRole(session: MinimalSession | null, roleCodes: string[]): boolean {
  if (!session?.roles) return false;
  return session.roles.some((r) => roleCodes.includes(r.roleCode));
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const session = await readSession(req);

  const isMilitantRoute = pathname.startsWith("/militant");
  const isAdminRoute = pathname.startsWith("/admin");
  const isScreensGallery = pathname === "/ecrans" || pathname.startsWith("/ecrans/");
  const isPasswordChangeRoute = pathname === "/change-password";

  if (session?.mustChangePassword) {
    if (isPasswordChangeRoute) return NextResponse.next();
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "PASSWORD_CHANGE_REQUIRED" }, { status: 403 });
    return NextResponse.redirect(new URL("/change-password", req.url));
  }
  if (isPasswordChangeRoute) return NextResponse.redirect(new URL(session ? "/espace" : "/login", req.url));

  if ((isMilitantRoute || isAdminRoute) && !session) {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("next", `${pathname}${req.nextUrl.search}`);
    return NextResponse.redirect(loginUrl);
  }

  // Galerie des maquettes : administrateurs uniquement (revérifié en base
  // par app/ecrans/layout.tsx).
  if (isScreensGallery) {
    if (!session) return NextResponse.redirect(new URL("/login", req.url));
    if (!hasAnyRole(session, ["SUPER_ADMIN", "ADMIN_DOYENNE", "ADMIN_PAROISSE"])) {
      return NextResponse.redirect(new URL("/espace", req.url));
    }
  }

  if (isAdminRoute) {
    const allowed = hasAnyRole(session, [
      "SUPER_ADMIN",
      "ADMIN_DOYENNE",
      "ADMIN_PAROISSE",
      "CHEF",
      "AUMONIER_DIOCESE",
      "AUMONIER_DOYENNE",
      "AUMONIER_PAROISSE",
    ]);
    if (!allowed) {
      return NextResponse.redirect(new URL("/militant/dashboard", req.url));
    }
  }

  // Les routes militant restent accessibles à tout compte authentifié
  // (un CHEF ou un ADMIN a aussi, par construction, le rôle MILITANT —
  // Volume 00 : un chef n'est pas une personne différente du militant).

  return NextResponse.next();
}

export const config = {
  matcher: ["/militant/:path*", "/admin/:path*", "/ecrans", "/ecrans/:path*", "/espace/:path*", "/api/:path*", "/change-password"],
};
