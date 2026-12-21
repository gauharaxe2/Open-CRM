export const COOKIE_NAME = "oc_session";

export type SessionPayload = {
  uid: string;
  wid: string | null;
  sa: boolean;
  exp: number;
};

const DEV_SESSION_SECRET = "opencrm-dev-only-session-secret";

export function isProductionRuntime() {
  return process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
}

export function sessionSecretConfigured() {
  return Boolean(process.env.SESSION_SECRET?.trim());
}

function secret() {
  const value = process.env.SESSION_SECRET?.trim();
  if (value) return value;
  if (isProductionRuntime()) {
    throw new Error(
      "SESSION_SECRET is missing. Set a long random SESSION_SECRET in the production environment before serving requests.",
    );
  }
  return DEV_SESSION_SECRET;
}

function bytesToB64url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

function b64urlToString(value: string) {
  const pad = value.length % 4 === 0 ? "" : "=".repeat(4 - (value.length % 4));
  const binary = atob(value.replaceAll("-", "+").replaceAll("_", "/") + pad);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function stringToB64url(value: string) {
  return bytesToB64url(new TextEncoder().encode(value));
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function sign(body: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return bytesToB64url(new Uint8Array(mac));
}

export async function createToken(input: { uid: string; wid: string | null; sa: boolean }) {
  const payload: SessionPayload = {
    uid: input.uid,
    wid: input.wid,
    sa: input.sa,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 14,
  };
  const body = stringToB64url(JSON.stringify(payload));
  const mac = await sign(body);
  return `${body}.${mac}`;
}

export async function verifyToken(token: string | undefined | null): Promise<SessionPayload | null> {
  if (!token) return null;
  const [body, mac] = token.split(".");
  if (!body || !mac) return null;
  const expected = await sign(body);
  if (!safeEqual(expected, mac)) return null;
  try {
    const parsed = JSON.parse(b64urlToString(body)) as Partial<SessionPayload>;
    if (!parsed.uid || typeof parsed.exp !== "number") return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    if (parsed.wid !== null && typeof parsed.wid !== "string") return null;
    return {
      uid: parsed.uid,
      wid: parsed.wid ?? null,
      sa: Boolean(parsed.sa),
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}
