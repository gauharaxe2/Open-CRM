import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { isProductionRuntime, sessionSecretConfigured } from "./session-token";

export const GOOGLE_STATE_COOKIE = "oc_google_state";
export const GOOGLE_PENDING_COOKIE = "oc_google_pending";

export type GooglePending = {
  email: string;
  name: string;
  sub: string;
  exp: number;
};

function secret() {
  const value = process.env.SESSION_SECRET?.trim();
  if (value) return value;
  if (isProductionRuntime() || sessionSecretConfigured()) {
    throw new Error("SESSION_SECRET is missing.");
  }
  return "opencrm-dev-only-session-secret";
}

export function googleConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim());
}

export function googleRedirectUri(origin: string) {
  const base = (process.env.APP_URL || origin).replace(/\/$/, "");
  return `${base}/api/auth/google/callback`;
}

export function googleAuthUrl(origin: string, state: string) {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
    redirect_uri: googleRedirectUri(origin),
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export function newOAuthState() {
  return randomBytes(24).toString("hex");
}

function sign(body: string) {
  return createHmac("sha256", secret()).update(body).digest("base64url");
}

export function sealPending(input: Omit<GooglePending, "exp">) {
  const payload: GooglePending = { ...input, exp: Math.floor(Date.now() / 1000) + 15 * 60 };
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${sign(body)}`;
}

export function readPending(token: string | undefined | null): GooglePending | null {
  if (!token) return null;
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const expected = sign(body);
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as GooglePending;
    if (!parsed.email || !parsed.sub || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function exchangeGoogleCode(code: string, origin: string) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
      client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
      redirect_uri: googleRedirectUri(origin),
      grant_type: "authorization_code",
    }),
  });
  if (!response.ok) throw new Error("Google could not finish sign-in");
  const tokens = (await response.json()) as { access_token?: string };
  if (!tokens.access_token) throw new Error("Google did not return an access token");
  const profileResponse = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  if (!profileResponse.ok) throw new Error("Google did not return the account profile");
  const profile = (await profileResponse.json()) as { sub?: string; email?: string; email_verified?: boolean; name?: string };
  if (!profile.sub || !profile.email) throw new Error("Google did not return an email address");
  if (profile.email_verified === false) throw new Error("Verify the Google email address before signing in");
  return {
    sub: profile.sub,
    email: profile.email.trim().toLowerCase(),
    name: (profile.name || profile.email.split("@")[0] || "Google user").slice(0, 80),
  };
}
