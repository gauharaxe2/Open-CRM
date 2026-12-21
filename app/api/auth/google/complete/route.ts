import { NextRequest, NextResponse } from "next/server";
import { GOOGLE_PENDING_COOKIE, readPending } from "@/lib/google-auth";
import { COOKIE_NAME, createToken } from "@/lib/session-token";
import { signupWithGoogle } from "@/lib/store";
import { CURRENCIES, PLAN_TIERS, isOneOf, type Currency, type IndustryTemplate, type PlanTier } from "@/lib/types";
import { INDUSTRY_ORDER } from "@/lib/templates";
import { isTimezone } from "@/lib/format";
import { isHttpError } from "@/lib/errors";

function cookieSecure(req: NextRequest) {
  const forwarded = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  return forwarded ? forwarded === "https" : new URL(req.url).protocol === "https:";
}

function text(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export async function POST(req: NextRequest) {
  const pending = readPending(req.cookies.get(GOOGLE_PENDING_COOKIE)?.value);
  if (!pending) return NextResponse.json({ error: "Google sign-in expired. Continue with Google again." }, { status: 401 });
  let body: Record<string, unknown> = {};
  try {
    const value = await req.json();
    if (value && typeof value === "object" && !Array.isArray(value)) body = value as Record<string, unknown>;
  } catch {
    body = {};
  }
  const name = text(body.name, 80) || pending.name;
  const workspaceName = text(body.workspaceName, 80);
  const industry = INDUSTRY_ORDER.includes(body.industry as IndustryTemplate) ? (body.industry as IndustryTemplate) : "GENERAL";
  const currency = isOneOf(CURRENCIES, body.currency) ? (body.currency as Currency) : "PKR";
  const timezone = text(body.timezone, 64) || "Asia/Karachi";
  const planTier = isOneOf(PLAN_TIERS, body.planTier) ? (body.planTier as PlanTier) : "PERSONAL_STARTER";
  if (name.length < 2 || workspaceName.length < 2) {
    return NextResponse.json({ error: "Name and workspace name are required" }, { status: 400 });
  }
  if (!isTimezone(timezone)) return NextResponse.json({ error: "Choose a valid timezone" }, { status: 400 });
  try {
    const created = await signupWithGoogle({
      name,
      email: pending.email,
      googleSub: pending.sub,
      workspaceName,
      industry,
      currency,
      timezone,
      planTier,
    });
    const token = await createToken({ uid: created.user.id, wid: created.workspaceId, sa: false });
    const response = NextResponse.json({ ok: true, redirect: "/dashboard" });
    const secure = cookieSecure(req);
    response.cookies.set(COOKIE_NAME, token, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 60 * 60 * 24 * 14 });
    response.cookies.set(GOOGLE_PENDING_COOKIE, "", { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 0 });
    return response;
  } catch (error) {
    if (isHttpError(error)) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error(error);
    return NextResponse.json({ error: "Could not create the workspace" }, { status: 500 });
  }
}
