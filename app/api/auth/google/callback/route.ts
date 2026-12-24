import { NextRequest, NextResponse } from "next/server";
import {
  GOOGLE_PENDING_COOKIE,
  GOOGLE_STATE_COOKIE,
  exchangeGoogleCode,
  googleConfigured,
  sealPending,
} from "@/lib/google-auth";
import { COOKIE_NAME, createToken } from "@/lib/session-token";
import { acceptGoogleInvite, findGoogleAccount, linkGoogleAccount } from "@/lib/store";

function cookieSecure(req: NextRequest) {
  const forwarded = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  return forwarded ? forwarded === "https" : new URL(req.url).protocol === "https:";
}

function fail(origin: string, code: string) {
  const url = new URL("/login", origin);
  url.searchParams.set("error", code);
  return NextResponse.redirect(url);
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const origin = url.origin;
  if (!googleConfigured()) return fail(origin, "google-unconfigured");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const stored = req.cookies.get(GOOGLE_STATE_COOKIE)?.value || "";
  const [expectedState, next] = stored.split("|");
  if (!code || !state || !expectedState || state !== expectedState) return fail(origin, "google-state");

  try {
    const profile = await exchangeGoogleCode(code, origin);
    const existing = await findGoogleAccount(profile.email, profile.sub);
    const secure = cookieSecure(req);
    if (existing) {
      const linked = existing.googleSub === profile.sub ? existing : await linkGoogleAccount(profile.email, profile.sub, profile.name);
      const joined = linked.workspaceId ? linked : (await acceptGoogleInvite(profile.email, profile.sub, profile.name)) ?? linked;
      const token = await createToken({ uid: joined.user.id, wid: joined.workspaceId, sa: joined.user.isSuperAdmin });
      const redirect = joined.user.isSuperAdmin && !joined.workspaceId ? "/admin" : next || "/dashboard";
      const response = NextResponse.redirect(new URL(redirect, origin));
      response.cookies.set(COOKIE_NAME, token, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 60 * 60 * 24 * 14 });
      response.cookies.set(GOOGLE_STATE_COOKIE, "", { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 0 });
      return response;
    }
    const invited = await acceptGoogleInvite(profile.email, profile.sub, profile.name);
    if (invited) {
      const token = await createToken({ uid: invited.user.id, wid: invited.workspaceId, sa: false });
      const response = NextResponse.redirect(new URL(next || "/dashboard", origin));
      response.cookies.set(COOKIE_NAME, token, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 60 * 60 * 24 * 14 });
      response.cookies.set(GOOGLE_STATE_COOKIE, "", { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 0 });
      return response;
    }
    const response = NextResponse.redirect(new URL("/signup?google=1", origin));
    response.cookies.set(GOOGLE_PENDING_COOKIE, sealPending(profile), {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge: 900,
    });
    response.cookies.set(GOOGLE_STATE_COOKIE, "", { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 0 });
    return response;
  } catch (error) {
    console.error(error);
    return fail(origin, "google-failed");
  }
}
