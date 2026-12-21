import type { Database } from "./types";

const DEMO_EMAILS = new Set([
  "admin@opencrm.app",
  "owner@multanprime.pk",
  "ayesha@multanprime.pk",
  "bilal@multanprime.pk",
  "owner@apexdigital.io",
  "marcus@apexdigital.io",
  "priya@apexdigital.io",
]);

const DEMO_SLUGS = new Set(["multan-prime", "apex-digital"]);

/** Drops the old sample workspaces and their records from a store that already has them. */
export function removeDemoData(db: Database) {
  const demoUserIds = new Set(db.users.filter((user) => DEMO_EMAILS.has(user.email)).map((user) => user.id));
  const demoWorkspaceIds = new Set(
    db.workspaces
      .filter(
        (workspace) =>
          DEMO_SLUGS.has(workspace.slug) ||
          db.memberships.some((member) => member.workspaceId === workspace.id && demoUserIds.has(member.userId)),
      )
      .map((workspace) => workspace.id),
  );

  if (demoUserIds.size === 0 && demoWorkspaceIds.size === 0) return;

  const keepWorkspace = (workspaceId: string) => !demoWorkspaceIds.has(workspaceId);
  db.users = db.users.filter((user) => !demoUserIds.has(user.id));
  db.workspaces = db.workspaces.filter((workspace) => keepWorkspace(workspace.id));
  db.memberships = db.memberships.filter(
    (member) => keepWorkspace(member.workspaceId) && !demoUserIds.has(member.userId),
  );
  db.invites = db.invites.filter((invite) => keepWorkspace(invite.workspaceId));
  db.stages = db.stages.filter((stage) => keepWorkspace(stage.workspaceId));
  db.fields = db.fields.filter((field) => keepWorkspace(field.workspaceId));
  db.contacts = db.contacts.filter((contact) => keepWorkspace(contact.workspaceId));
  db.notes = db.notes.filter((note) => keepWorkspace(note.workspaceId));
  db.deals = db.deals.filter((deal) => keepWorkspace(deal.workspaceId));
  db.tasks = db.tasks.filter((task) => keepWorkspace(task.workspaceId));
  db.templates = db.templates.filter((template) => keepWorkspace(template.workspaceId));
  db.activities = db.activities.filter((activity) => keepWorkspace(activity.workspaceId));

  for (const contact of db.contacts) {
    if (contact.assigneeId && demoUserIds.has(contact.assigneeId)) contact.assigneeId = null;
  }
  for (const deal of db.deals) {
    if (deal.assigneeId && demoUserIds.has(deal.assigneeId)) deal.assigneeId = null;
  }
  for (const task of db.tasks) {
    if (task.assigneeId && demoUserIds.has(task.assigneeId)) task.assigneeId = null;
  }
}
