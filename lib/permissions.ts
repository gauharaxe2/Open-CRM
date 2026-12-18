import type { Role } from "./types";

const RANK: Record<Role, number> = { AGENT: 1, MANAGER: 2, ADMIN: 3, OWNER: 4 };

export type Action = "write" | "delete" | "templates" | "pipeline" | "team" | "workspace";

const NEED: Record<Action, number> = {
  write: 1,
  delete: 2,
  templates: 2,
  pipeline: 2,
  team: 3,
  workspace: 3,
};

export function can(role: Role | null | undefined, action: Action) {
  if (!role) return false;
  return RANK[role] >= NEED[action];
}
