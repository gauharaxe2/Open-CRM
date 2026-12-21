import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { COOKIE_NAME, verifyToken } from "@/lib/session-token";

const APP = ["/dashboard", "/inbox", "/ai-agent", "/automations", "/quotes", "/deals", "/contacts", "/pipeline", "/tasks", "/whatsapp", "/team", "/settings"];

function matches(pathname: string, base: string) {
  return pathname === base || pathname.startsWith(`${base}/`);
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const inApp = APP.some((base) => matches(pathname, base));
  const inAdmin = matches(pathname, "/admin");
  if (!inApp && !inAdmin) return NextResponse.next();

  const session = await verifyToken(request.cookies.get(COOKIE_NAME)?.value);
  if (!session) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  if (inAdmin && !session.sa) {
    const url = request.nextUrl.clone();
    url.pathname = session.wid ? "/dashboard" : "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  if (inApp && !session.wid) {
    const url = request.nextUrl.clone();
    url.pathname = session.sa ? "/admin" : "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard",
    "/dashboard/:path*",
    "/inbox",
    "/inbox/:path*",
    "/ai-agent",
    "/ai-agent/:path*",
    "/automations",
    "/automations/:path*",
    "/quotes",
    "/quotes/:path*",
    "/deals",
    "/deals/:path*",
    "/contacts",
    "/contacts/:path*",
    "/pipeline",
    "/pipeline/:path*",
    "/tasks",
    "/tasks/:path*",
    "/whatsapp",
    "/whatsapp/:path*",
    "/team",
    "/team/:path*",
    "/settings",
    "/settings/:path*",
    "/admin",
    "/admin/:path*",
  ],
};
