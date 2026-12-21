import { createHash } from "crypto";
import { nowIso } from "./ids";
import { hashPassword } from "./password";
import type { Database } from "./types";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * The same email always maps to the same user id.
 * Vercel keeps a separate store on each instance, so a random id would make a
 * session from one instance look signed-out on the next.
 */
export function developerUserId(email: string) {
  const hex = createHash("sha256").update(`open-crm-developer:${email}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function moveUserId(db: Database, from: string, to: string) {
  if (from === to) return;
  for (const member of db.memberships) if (member.userId === from) member.userId = to;
  for (const contact of db.contacts) if (contact.assigneeId === from) contact.assigneeId = to;
  for (const note of db.notes) if (note.authorId === from) note.authorId = to;
  for (const deal of db.deals) if (deal.assigneeId === from) deal.assigneeId = to;
  for (const task of db.tasks) if (task.assigneeId === from) task.assigneeId = to;
}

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

  const id = developerUserId(email);
  const existing = db.users.find((user) => user.email === email);
  if (existing) {
    moveUserId(db, existing.id, id);
    existing.id = id;
    existing.isSuperAdmin = true;
    return;
  }

  db.users.push({
    id,
    email,
    name,
    passwordHash: await hashPassword(password),
    googleSub: null,
    isSuperAdmin: true,
    createdAt: nowIso(),
  });
}
