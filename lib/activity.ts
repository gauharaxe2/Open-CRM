import type { Database } from "./types";
import { newId, nowIso } from "./ids";

export function logActivity(db: Database, workspaceId: string, message: string) {
  db.activities.push({ id: newId(), workspaceId, message, createdAt: nowIso() });
  const mine = db.activities.filter((item) => item.workspaceId === workspaceId);
  if (mine.length > 300) {
    const drop = new Set(mine.slice(0, mine.length - 300).map((item) => item.id));
    db.activities = db.activities.filter((item) => !drop.has(item.id));
  }
}
