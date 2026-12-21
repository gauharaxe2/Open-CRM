import { NextRequest, NextResponse } from "next/server";
import { GOOGLE_STATE_COOKIE, googleAuthUrl, googleConfigured, newOAuthState } from "@/lib/google-auth";

function cookieSecure(req: NextRequest) {
  const forwarded = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  return forwarded ? forwarded === "https" : new URL(req.url).protocol === "https:";
}

export async function GET(req: NextRequest) {
  const origin = new URL(req.url).origin;
  if (!googleConfigured()) {
    const url = new URL("/login", origin);
    url.searchParams.set("error", "google-unconfigured");
    return NextResponse.redirect(url);
  }
  const state = newOAuthState();
  const next = new URL(req.url).searchParams.get("next") || "";
  const response = NextResponse.redirect(googleAuthUrl(origin, state));
  response.cookies.set(GOOGLE_STATE_COOKIE, `${state}|${next.startsWith("/") && !next.startsWith("//") ? next : ""}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: cookieSecure(req),
    path: "/",
    maxAge: 600,
  });
  return response;
}
