import { newId, nowIso } from "./ids";
import { hashPassword } from "./password";
import type { Database } from "./types";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Creates the developer platform admin from the environment.
 * The password is read from DEVELOPER_ADMIN_PASSWORD and is never written into the repo.
 * An existing account keeps its password. A new account is created only when the
 * email is valid and the password is at least 12 characters.
 */
export async function ensureDeveloperAdmin(db: Database) {
  const email = (process.env.DEVELOPER_ADMIN_EMAIL || "").trim().toLowerCase();
  const password = process.env.DEVELOPER_ADMIN_PASSWORD || "";
  const name = (process.env.DEVELOPER_ADMIN_NAME || "").trim() || "Developer";
  if (!email || !EMAIL.test(email) || password.length < 12) return;

  const existing = db.users.find((user) => user.email === email);
  if (existing) {
    existing.isSuperAdmin = true;
    return;
  }

  db.users.push({
    id: newId(),
    email,
    name,
    passwordHash: await hashPassword(password),
    isSuperAdmin: true,
    createdAt: nowIso(),
  });
}
