import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";
import { isProductionRuntime } from "./session-token";

const PREFIX = "enc:v1:";

function keyBytes() {
  const secret = process.env.CHANNEL_SECRET?.trim() || process.env.SESSION_SECRET?.trim();
  if (!secret) {
    if (isProductionRuntime()) {
      throw new Error("CHANNEL_SECRET or SESSION_SECRET is required before storing channel credentials.");
    }
    return createHash("sha256").update("opencrm-dev-only-channel-secret").digest();
  }
  return createHash("sha256").update(secret).digest();
}

export function sealSecret(value: string) {
  const plain = value.trim();
  if (!plain) return "";
  if (plain.startsWith(PREFIX)) return plain;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyBytes(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function openSecret(value: string) {
  if (!value) return "";
  if (!value.startsWith(PREFIX)) return value;
  const parts = value.slice(PREFIX.length).split(".");
  if (parts.length !== 3) return "";
  try {
    const decipher = createDecipheriv("aes-256-gcm", keyBytes(), Buffer.from(parts[0], "base64url"));
    decipher.setAuthTag(Buffer.from(parts[1], "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(parts[2], "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return "";
  }
}

export function secretIsSet(value: string) {
  return Boolean(openSecret(value));
}
