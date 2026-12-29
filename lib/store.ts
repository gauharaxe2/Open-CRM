import { createHash, randomBytes } from "crypto";
import { logActivity } from "./activity";
import { parseCsv, toCsv } from "./csv";
import { ensureDeveloperAdmin } from "./developer-admin";
import { PLANS, billingBlocked, effectiveStatus, publicPaymentMethod } from "./plans";
import { periodEndIso } from "./safepay";
import { removeDemoData } from "./remove-demo";
import { HttpError } from "./errors";
import { dayKey, money, todayKey } from "./format";
import { newId, nowIso } from "./ids";
import { assertFitsPlan, assertPlanLimit, usageAgainstPlan, workspaceUsage } from "./limits";
import { emailConfigured, emailSetupNotice, sendMail } from "./mail";
import { hashPassword, verifyPassword } from "./password";
import { can } from "./permissions";
import { StoreConflictError, readStore, storeBackend, writeStore } from "./persist";
import { nextColor, provisionWorkspace } from "./provision";
import { firebaseConfigured, firebaseProjectId, firestoreDatabaseId } from "./firebase";
import { sessionSecretConfigured } from "./session-token";
import { fieldKey } from "./slug";
import type {
  Contact,
  ContactStatus,
  Currency,
  CustomField,
  Database,
  Deal,
  FieldType,
  IndustryTemplate,
  Membership,
  PlanStatus,
  PlanTier,
  Priority,
  Role,
  Stage,
  StageKind,
  TaskStatus,
  TemplateLanguage,
  User,
  Workspace,
} from "./types";

/**
 * Persistence boundary for AI CRM SPACE.
 * Firestore is used when Firebase Admin credentials are set. Otherwise the app
 * falls back to Vercel Blob or a local JSON file so previews and local dev keep working.
 */

let queue: Promise<void> = Promise.resolve();

function run<T>(fn: () => Promise<T>) {
  const job = queue.then(fn);
  queue = job.then(
    () => undefined,
    () => undefined,
  );
  return job;
}

async function hydrate(db: Database) {
  const before = JSON.stringify(db);
  removeDemoData(db);
  await ensureDeveloperAdmin(db);
  db.workspaces.forEach((workspace) => {
    workspace.planStatus = effectiveStatus(workspace);
  });
  return JSON.stringify(db) !== before;
}

async function load() {
  const loaded = await readStore();
  const previous = structuredClone(loaded.db);
  const db = loaded.db;
  if (await hydrate(db)) {
    try {
      await writeStore(db, loaded.revision, previous);
    } catch (error) {
      if (!(error instanceof StoreConflictError)) throw error;
    }
  }
  return db;
}

export async function updateDb<T>(fn: (db: Database) => Promise<T> | T) {
  return run(async () => {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const loaded = await readStore();
      const previous = structuredClone(loaded.db);
      const db = loaded.db;
      await hydrate(db);
      try {
        const result = await fn(db);
        await writeStore(db, loaded.revision, previous);
        return result;
      } catch (error) {
        if (error instanceof StoreConflictError) continue;
        throw error;
      }
    }
    throw new HttpError(409, "The workspace store was busy. Try that change again.");
  });
}

export async function viewDb<T>(fn: (db: Database) => T) {
  return run(async () => fn(await load()));
}

export async function ensureSeed() {
  return viewDb((db) => ({
    users: db.users.length,
    workspaces: db.workspaces.length,
    contacts: db.contacts.length,
    deals: db.deals.length,
  }));
}

function publicUser(user: User) {
  return { id: user.id, email: user.email, name: user.name, isSuperAdmin: user.isSuperAdmin };
}

function userName(db: Database, id: string | null) {
  if (!id) return "";
  return db.users.find((user) => user.id === id)?.name ?? "";
}

function lastDays(timeZone: string, count: number) {
  const days: string[] = [];
  const today = todayKey(timeZone);
  const [year, month, day] = today.split("-").map(Number);
  const cursor = new Date(Date.UTC(year, month - 1, day));
  for (let i = count - 1; i >= 0; i -= 1) {
    const point = new Date(cursor);
    point.setUTCDate(cursor.getUTCDate() - i);
    days.push(point.toISOString().slice(0, 10));
  }
  return days;
}

function stagesOf(db: Database, workspaceId: string) {
  return db.stages.filter((stage) => stage.workspaceId === workspaceId).sort((a, b) => a.order - b.order);
}

function fieldsOf(db: Database, workspaceId: string) {
  return db.fields.filter((field) => field.workspaceId === workspaceId).sort((a, b) => a.order - b.order);
}

function membersOf(db: Database, workspaceId: string) {
  const userIds = new Set(db.users.map((user) => user.id));
  return db.memberships
    .filter((member) => member.workspaceId === workspaceId && userIds.has(member.userId))
    .map((member) => ({
      id: member.id,
      userId: member.userId,
      name: userName(db, member.userId),
      email: db.users.find((user) => user.id === member.userId)?.email ?? "",
      role: member.role,
      createdAt: member.createdAt,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function contactDto(db: Database, contact: Contact) {
  return { ...contact, tags: [...contact.tags], custom: { ...contact.custom }, assigneeName: userName(db, contact.assigneeId) };
}

function dealDto(db: Database, deal: Deal) {
  const contact = db.contacts.find((item) => item.id === deal.contactId);
  return {
    ...deal,
    contactName: contact?.name ?? "Unknown contact",
    contactPhone: contact?.phone ?? "",
    contactCompany: contact?.company ?? "",
    assigneeName: userName(db, deal.assigneeId),
  };
}

function assertAssignee(db: Database, workspaceId: string, assigneeId: string | null) {
  if (!assigneeId) return;
  const ok = db.memberships.some((member) => member.workspaceId === workspaceId && member.userId === assigneeId);
  if (!ok) throw new HttpError(400, "Choose an assignee from this workspace");
}

function assertWritable(workspace: Workspace) {
  if (workspace.planStatus === "SUSPENDED") {
    throw new HttpError(403, "This workspace is suspended. A platform admin can restore it.");
  }
  if (billingBlocked(workspace)) {
    throw new HttpError(402, "Your 7-day free trial has ended. Pay with Safepay on the Plans page to keep making changes.");
  }
}

function refreshBilling(workspace: Workspace) {
  workspace.planStatus = effectiveStatus(workspace);
}

export async function readSessionContext(userId: string, workspaceId: string | null) {
  return viewDb((db) => {
    const user = db.users.find((item) => item.id === userId);
    if (!user) return null;
    const found = workspaceId ? db.workspaces.find((item) => item.id === workspaceId) ?? null : null;
    const workspace = found ? { ...found, planStatus: effectiveStatus(found) } : null;
    const membership = workspace
      ? db.memberships.find((item) => item.workspaceId === workspace.id && item.userId === user.id) ?? null
      : null;
    if (workspaceId && !membership) return null;
    return { user, workspace, membership };
  });
}

export async function googleOnlyAccount(email: string) {
  return viewDb((db) => {
    const user = db.users.find((item) => item.email === email);
    return Boolean(user && user.googleSub && !user.passwordHash);
  });
}

export async function authenticate(email: string, password: string) {
  const user = await viewDb((db) => db.users.find((item) => item.email === email) ?? null);
  if (!user) return null;
  if (!user.passwordHash) return null;
  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) return null;
  const membership = await viewDb(
    (db) => db.memberships.find((item) => item.userId === user.id) ?? null,
  );
  return { user: publicUser(user), workspaceId: membership?.workspaceId ?? null };
}

export async function signup(input: {
  name: string;
  email: string;
  password: string;
  workspaceName: string;
  industry: IndustryTemplate;
  currency: Currency;
  timezone: string;
  planTier: PlanTier;
}) {
  const passwordHash = await hashPassword(input.password);
  return updateDb((db) => {
    if (db.users.some((user) => user.email === input.email)) {
      throw new HttpError(409, "An account with that email already exists");
    }
    const user: User = {
      id: newId(),
      email: input.email,
      name: input.name,
      passwordHash,
      googleSub: null,
      isSuperAdmin: false,
      createdAt: nowIso(),
    };
    db.users.push(user);
    const { workspace } = provisionWorkspace(db, {
      name: input.workspaceName,
      industry: input.industry,
      currency: input.currency,
      timezone: input.timezone,
      ownerId: user.id,
      planTier: input.planTier,
      planStatus: "TRIAL",
    });
    return { user: publicUser(user), workspaceId: workspace.id };
  });
}

export async function acceptGoogleInvite(email: string, googleSub: string, name: string) {
  return updateDb((db) => {
    const invite = db.invites.find((item) => item.email === email && !item.acceptedAt && item.expiresAt >= nowIso());
    if (!invite) return null;
    const workspace = requireWorkspace(db, invite.workspaceId);
    assertWritable(workspace);
    let user = db.users.find((item) => item.googleSub === googleSub || item.email === email);
    if (user?.isSuperAdmin) throw new HttpError(400, "That email belongs to the platform admin");
    if (user?.googleSub && user.googleSub !== googleSub) {
      throw new HttpError(409, "That email is already linked to a different Google account");
    }
    const membership = user ? db.memberships.find((item) => item.userId === user!.id) : undefined;
    if (membership && membership.workspaceId !== invite.workspaceId) {
      throw new HttpError(409, "That email already belongs to another workspace");
    }
    if (!user) {
      user = {
        id: newId(),
        email,
        name: name || email.split("@")[0] || "Teammate",
        passwordHash: "",
        googleSub,
        isSuperAdmin: false,
        createdAt: nowIso(),
      };
      db.users.push(user);
    } else {
      user.googleSub = googleSub;
      if (!user.name && name) user.name = name;
    }
    if (!membership) {
      db.memberships.push({ id: newId(), workspaceId: invite.workspaceId, userId: user.id, role: invite.role, createdAt: nowIso() });
    }
    invite.acceptedAt = nowIso();
    logActivity(db, invite.workspaceId, `${user.name} joined with Google as ${invite.role.toLowerCase()}.`);
    return { user: publicUser(user), workspaceId: invite.workspaceId };
  });
}

export async function cancelInvite(workspaceId: string, role: Role, inviteId: string) {
  if (!can(role, "team")) throw new HttpError(403, "Only an admin can cancel an invite");
  return updateDb((db) => {
    const invite = db.invites.find((item) => item.id === inviteId && item.workspaceId === workspaceId && !item.acceptedAt);
    if (!invite) throw new HttpError(404, "Invite not found");
    db.invites = db.invites.filter((item) => item.id !== inviteId);
    return { ok: true };
  });
}

export async function findGoogleAccount(email: string, googleSub: string) {
  return viewDb((db) => {
    const user = db.users.find((item) => item.googleSub === googleSub || item.email === email) ?? null;
    if (!user) return null;
    const membership = db.memberships.find((item) => item.userId === user.id) ?? null;
    return { user: publicUser(user), workspaceId: membership?.workspaceId ?? null, googleSub: user.googleSub };
  });
}

export async function linkGoogleAccount(email: string, googleSub: string, name: string) {
  return updateDb((db) => {
    const user = db.users.find((item) => item.email === email);
    if (!user) throw new HttpError(404, "Account not found");
    if (user.isSuperAdmin) throw new HttpError(400, "That email belongs to the platform admin");
    if (user.googleSub && user.googleSub !== googleSub) {
      throw new HttpError(409, "That email is already linked to a different Google account");
    }
    user.googleSub = googleSub;
    if (!user.name && name) user.name = name;
    const membership = db.memberships.find((item) => item.userId === user.id) ?? null;
    return { user: publicUser(user), workspaceId: membership?.workspaceId ?? null };
  });
}

export async function signupWithGoogle(input: {
  name: string;
  email: string;
  googleSub: string;
  workspaceName: string;
  industry: IndustryTemplate;
  currency: Currency;
  timezone: string;
  planTier: PlanTier;
}) {
  return updateDb((db) => {
    if (db.users.some((user) => user.email === input.email || user.googleSub === input.googleSub)) {
      throw new HttpError(409, "An account with that Google email already exists. Sign in instead.");
    }
    const user: User = {
      id: newId(),
      email: input.email,
      name: input.name,
      passwordHash: "",
      googleSub: input.googleSub,
      isSuperAdmin: false,
      createdAt: nowIso(),
    };
    db.users.push(user);
    const { workspace } = provisionWorkspace(db, {
      name: input.workspaceName,
      industry: input.industry,
      currency: input.currency,
      timezone: input.timezone,
      ownerId: user.id,
      planTier: input.planTier,
      planStatus: "TRIAL",
    });
    return { user: publicUser(user), workspaceId: workspace.id };
  });
}

export async function dashboard(workspaceId: string) {
  return viewDb((db) => {
    const workspace = db.workspaces.find((item) => item.id === workspaceId);
    if (!workspace) throw new HttpError(404, "Workspace not found");
    const stages = stagesOf(db, workspaceId);
    const deals = db.deals.filter((deal) => deal.workspaceId === workspaceId);
    const kindOf = (stageId: string) => stages.find((stage) => stage.id === stageId)?.kind ?? "OPEN";
    const openPipeline = deals.filter((deal) => kindOf(deal.stageId) === "OPEN").reduce((sum, deal) => sum + deal.amount, 0);
    const wonRevenue = deals.filter((deal) => kindOf(deal.stageId) === "WON").reduce((sum, deal) => sum + deal.amount, 0);
    const wonCount = deals.filter((deal) => kindOf(deal.stageId) === "WON").length;
    const today = todayKey(workspace.timezone);
    const tasks = db.tasks.filter((task) => task.workspaceId === workspaceId);
    const dueToday = tasks.filter((task) => task.status === "OPEN" && dayKey(task.dueAt, workspace.timezone) === today);
    return {
      currency: workspace.currency,
      timezone: workspace.timezone,
      kpis: {
        contacts: db.contacts.filter((contact) => contact.workspaceId === workspaceId).length,
        openPipeline,
        wonRevenue,
        tasksDueToday: dueToday.length,
        conversionRate: deals.length === 0 ? 0 : Math.round((wonCount / deals.length) * 1000) / 10,
      },
      stages: stages.map((stage) => {
        const rows = deals.filter((deal) => deal.stageId === stage.id);
        return {
          id: stage.id,
          name: stage.name,
          kind: stage.kind,
          color: stage.color,
          count: rows.length,
          value: rows.reduce((sum, deal) => sum + deal.amount, 0),
        };
      }),
      dueToday: dueToday.slice(0, 5).map((task) => ({
        id: task.id,
        title: task.title,
        priority: task.priority,
        dueAt: task.dueAt,
        contactName: db.contacts.find((contact) => contact.id === task.contactId)?.name ?? "",
      })),
      activity: db.activities
        .filter((item) => item.workspaceId === workspaceId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 12),
      trend: lastDays(workspace.timezone, 14).map((day) => {
        const rows = deals.filter((deal) => dayKey(deal.createdAt, workspace.timezone) === day);
        return { day, deals: rows.length, value: rows.reduce((sum, deal) => sum + deal.amount, 0) };
      }),
      coachEnabled: PLANS[workspace.planTier].features.dealCoach,
    };
  });
}

export async function getWorkspace(workspaceId: string) {
  return viewDb((db) => {
    const workspace = db.workspaces.find((item) => item.id === workspaceId);
    if (!workspace) throw new HttpError(404, "Workspace not found");
    return {
      workspace,
      stages: stagesOf(db, workspaceId),
      fields: fieldsOf(db, workspaceId),
      members: membersOf(db, workspaceId),
    };
  });
}

export async function updateWorkspace(
  workspaceId: string,
  role: Role,
  patch: { name?: string; currency?: Currency; timezone?: string },
) {
  if (!can(role, "workspace")) throw new HttpError(403, "Only an admin can edit the workspace profile");
  return updateDb((db) => {
    const workspace = db.workspaces.find((item) => item.id === workspaceId);
    if (!workspace) throw new HttpError(404, "Workspace not found");
    assertWritable(workspace);
    if (patch.name) workspace.name = patch.name;
    if (patch.currency) workspace.currency = patch.currency;
    if (patch.timezone) workspace.timezone = patch.timezone;
    logActivity(db, workspaceId, "Workspace profile was updated.");
    return workspace;
  });
}

function requireWorkspace(db: Database, workspaceId: string) {
  const workspace = db.workspaces.find((item) => item.id === workspaceId);
  if (!workspace) throw new HttpError(404, "Workspace not found");
  return workspace;
}

export async function queryContacts(
  workspaceId: string,
  filters: { q?: string; status?: string; source?: string; tag?: string; assigneeId?: string },
) {
  return viewDb((db) => {
    const q = (filters.q || "").trim().toLowerCase();
    let rows = db.contacts.filter((contact) => contact.workspaceId === workspaceId);
    if (filters.status) rows = rows.filter((contact) => contact.status === filters.status);
    if (filters.source) rows = rows.filter((contact) => contact.source === filters.source);
    if (filters.tag) rows = rows.filter((contact) => contact.tags.includes(filters.tag!));
    if (filters.assigneeId) rows = rows.filter((contact) => contact.assigneeId === filters.assigneeId);
    if (q) {
      rows = rows.filter((contact) => {
        const hay = [contact.name, contact.email, contact.phone, contact.company, contact.source, contact.tags.join(" "), ...Object.values(contact.custom)]
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      });
    }
    rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const all = db.contacts.filter((contact) => contact.workspaceId === workspaceId);
    return {
      contacts: rows.map((contact) => contactDto(db, contact)),
      fields: fieldsOf(db, workspaceId),
      members: membersOf(db, workspaceId),
      sources: [...new Set(all.map((contact) => contact.source).filter(Boolean))].sort(),
      tags: [...new Set(all.flatMap((contact) => contact.tags))].sort(),
    };
  });
}

export async function getContact(workspaceId: string, id: string) {
  return viewDb((db) => {
    const contact = db.contacts.find((item) => item.id === id && item.workspaceId === workspaceId);
    if (!contact) throw new HttpError(404, "Contact not found");
    const notes = db.notes
      .filter((note) => note.workspaceId === workspaceId && note.contactId === id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((note) => ({ ...note, authorName: userName(db, note.authorId) }));
    const deals = db.deals
      .filter((deal) => deal.workspaceId === workspaceId && deal.contactId === id)
      .map((deal) => dealDto(db, deal));
    const tasks = db.tasks
      .filter((task) => task.workspaceId === workspaceId && task.contactId === id)
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
    return {
      contact: contactDto(db, contact),
      notes,
      deals,
      tasks,
      fields: fieldsOf(db, workspaceId),
      templates: db.templates.filter((template) => template.workspaceId === workspaceId),
      members: membersOf(db, workspaceId),
      stages: stagesOf(db, workspaceId),
      currency: requireWorkspace(db, workspaceId).currency,
    };
  });
}

function customFrom(fields: CustomField[], value: unknown, existing?: Record<string, string>) {
  const source = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const next = { ...(existing ?? {}) };
  for (const field of fields) {
    if (!(field.key in source)) continue;
    const raw = source[field.key];
    const text = typeof raw === "number" ? String(raw) : typeof raw === "string" ? raw.trim() : "";
    if (field.type === "number" && text && !Number.isFinite(Number(text))) {
      throw new HttpError(400, `${field.label} should be a number`);
    }
    next[field.key] = text.slice(0, 200);
  }
  return next;
}

export async function createContact(
  workspaceId: string,
  role: Role,
  input: {
    name: string;
    email: string;
    phone: string;
    company: string;
    status: ContactStatus;
    source: string;
    tags: string[];
    assigneeId: string | null;
    custom: unknown;
  },
) {
  if (!can(role, "write")) throw new HttpError(403, "You cannot add contacts");
  return updateDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertWritable(workspace);
    assertPlanLimit(db, workspace, "contacts");
    assertAssignee(db, workspaceId, input.assigneeId);
    const stamp = nowIso();
    const contact: Contact = {
      id: newId(),
      workspaceId,
      name: input.name,
      email: input.email,
      phone: input.phone,
      company: input.company,
      status: input.status,
      source: input.source,
      tags: input.tags,
      assigneeId: input.assigneeId,
      whatsappOptIn: false,
      custom: customFrom(fieldsOf(db, workspaceId), input.custom),
      createdAt: stamp,
      updatedAt: stamp,
    };
    db.contacts.push(contact);
    logActivity(db, workspaceId, `${input.name} was added as a contact.`);
    return contactDto(db, contact);
  });
}

export async function updateContact(
  workspaceId: string,
  role: Role,
  id: string,
  input: Partial<{
    name: string;
    email: string;
    phone: string;
    company: string;
    status: ContactStatus;
    source: string;
    tags: string[];
    assigneeId: string | null;
    custom: unknown;
  }>,
) {
  if (!can(role, "write")) throw new HttpError(403, "You cannot edit contacts");
  return updateDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertWritable(workspace);
    const contact = db.contacts.find((item) => item.id === id && item.workspaceId === workspaceId);
    if (!contact) throw new HttpError(404, "Contact not found");
    if (input.assigneeId !== undefined) assertAssignee(db, workspaceId, input.assigneeId);
    if (input.name) contact.name = input.name;
    if (input.email !== undefined) contact.email = input.email;
    if (input.phone !== undefined) contact.phone = input.phone;
    if (input.company !== undefined) contact.company = input.company;
    if (input.status) contact.status = input.status;
    if (input.source !== undefined) contact.source = input.source;
    if (input.tags) contact.tags = input.tags;
    if (input.assigneeId !== undefined) contact.assigneeId = input.assigneeId;
    if (input.custom !== undefined) contact.custom = customFrom(fieldsOf(db, workspaceId), input.custom, contact.custom);
    contact.updatedAt = nowIso();
    logActivity(db, workspaceId, `${contact.name} was updated.`);
    return contactDto(db, contact);
  });
}

export async function deleteContact(workspaceId: string, role: Role, id: string) {
  if (!can(role, "delete")) throw new HttpError(403, "You cannot delete contacts");
  return updateDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertWritable(workspace);
    const contact = db.contacts.find((item) => item.id === id && item.workspaceId === workspaceId);
    if (!contact) throw new HttpError(404, "Contact not found");
    const dealIds = new Set(db.deals.filter((deal) => deal.workspaceId === workspaceId && deal.contactId === id).map((deal) => deal.id));
    db.deals = db.deals.filter((deal) => !(deal.workspaceId === workspaceId && deal.contactId === id));
    db.notes = db.notes.filter((note) => !(note.workspaceId === workspaceId && note.contactId === id));
    db.tasks = db.tasks.filter(
      (task) => !(task.workspaceId === workspaceId && (task.contactId === id || (task.dealId && dealIds.has(task.dealId)))),
    );
    const conversationIds = new Set(
      db.conversations.filter((item) => item.workspaceId === workspaceId && item.contactId === id).map((item) => item.id),
    );
    db.inboxMessages = db.inboxMessages.filter((item) => !conversationIds.has(item.conversationId));
    db.conversations = db.conversations.filter((item) => !conversationIds.has(item.id));
    db.quotes = db.quotes.filter((quote) => !(quote.workspaceId === workspaceId && (quote.contactId === id || (quote.dealId && dealIds.has(quote.dealId)))));
    db.contacts = db.contacts.filter((item) => item.id !== id);
    logActivity(db, workspaceId, `${contact.name} was removed, along with linked deals.`);
    return { ok: true };
  });
}

export async function importContacts(workspaceId: string, role: Role, csvText: string) {
  if (!can(role, "write")) throw new HttpError(403, "You cannot import contacts");
  const table = parseCsv(csvText);
  if (table.length < 2) throw new HttpError(400, "The CSV needs a header row and at least one contact");
  if (table.length > 1001) throw new HttpError(400, "Import up to 1000 contacts at a time");
  return updateDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertWritable(workspace);
    const contactLimit = PLANS[workspace.planTier].limits.contacts;
    const remaining = contactLimit >= 1_000_000 ? 1000 : contactLimit - workspaceUsage(db, workspaceId).contacts;
    if (remaining <= 0) assertPlanLimit(db, workspace, "contacts");
    const headers = table[0].map((header) => header.trim().toLowerCase());
    const fields = fieldsOf(db, workspaceId);
    const indexOf = (...names: string[]) => headers.findIndex((header) => names.includes(header));
    const nameIndex = indexOf("name");
    if (nameIndex < 0) throw new HttpError(400, "The CSV needs a name column");
    const emailIndex = indexOf("email");
    const phoneIndex = indexOf("phone");
    const companyIndex = indexOf("company");
    const statusIndex = indexOf("status");
    const sourceIndex = indexOf("source");
    const tagsIndex = indexOf("tags");
    const assigneeIndex = indexOf("assigneeemail", "assignee");
    const fieldIndexes = fields.map((field) => ({
      field,
      index: indexOf(field.key.toLowerCase(), field.label.toLowerCase()),
    }));
    let created = 0;
    let skipped = 0;
    const errors: { row: number; message: string }[] = [];
    const statuses = new Set(["LEAD", "ACTIVE", "CUSTOMER", "LOST"]);

    table.slice(1).forEach((row, offset) => {
      const line = offset + 2;
      const name = (row[nameIndex] || "").trim();
      if (!name) {
        errors.push({ row: line, message: "Name is required" });
        return;
      }
      if (created >= remaining) {
        errors.push({ row: line, message: `This plan allows ${PLANS[workspace.planTier].limits.contacts} contacts` });
        return;
      }
      const email = emailIndex >= 0 ? (row[emailIndex] || "").trim().toLowerCase() : "";
      if (email && db.contacts.some((contact) => contact.workspaceId === workspaceId && contact.email === email)) {
        skipped += 1;
        errors.push({ row: line, message: "Email already exists in this workspace" });
        return;
      }
      const statusRaw = statusIndex >= 0 ? (row[statusIndex] || "").trim().toUpperCase() : "LEAD";
      const status = (statuses.has(statusRaw) ? statusRaw : "LEAD") as ContactStatus;
      let assigneeId: string | null = null;
      if (assigneeIndex >= 0 && row[assigneeIndex]?.trim()) {
        const emailValue = row[assigneeIndex].trim().toLowerCase();
        const member = membersOf(db, workspaceId).find((item) => item.email === emailValue);
        if (!member) {
          errors.push({ row: line, message: "Assignee email is not on this workspace" });
          return;
        }
        assigneeId = member.userId;
      }
      const custom: Record<string, string> = {};
      for (const item of fieldIndexes) {
        if (item.index < 0) continue;
        const text = (row[item.index] || "").trim();
        if (item.field.type === "number" && text && !Number.isFinite(Number(text))) {
          errors.push({ row: line, message: `${item.field.label} should be a number` });
          return;
        }
        custom[item.field.key] = text.slice(0, 200);
      }
      const tags = tagsIndex >= 0 ? row[tagsIndex].split(",").map((tag) => tag.trim()).filter(Boolean).slice(0, 12) : [];
      const stamp = nowIso();
      db.contacts.push({
        id: newId(),
        workspaceId,
        name: name.slice(0, 120),
        email,
        phone: phoneIndex >= 0 ? (row[phoneIndex] || "").trim().slice(0, 40) : "",
        company: companyIndex >= 0 ? (row[companyIndex] || "").trim().slice(0, 160) : "",
        status,
        source: sourceIndex >= 0 ? (row[sourceIndex] || "").trim().slice(0, 80) : "CSV import",
        tags,
        assigneeId,
        whatsappOptIn: false,
        custom,
        createdAt: stamp,
        updatedAt: stamp,
      });
      created += 1;
    });
    if (created > 0) logActivity(db, workspaceId, `${created} contact${created === 1 ? "" : "s"} imported from CSV.`);
    return { created, skipped, errors };
  });
}

export async function exportContacts(
  workspaceId: string,
  filters: { q?: string; status?: string; source?: string; tag?: string; assigneeId?: string },
) {
  const data = await queryContacts(workspaceId, filters);
  const workspace = await viewDb((db) => db.workspaces.find((item) => item.id === workspaceId));
  const headers = ["name", "email", "phone", "company", "status", "source", "tags", "assigneeEmail", ...data.fields.map((field) => field.label)];
  const rows = data.contacts.map((contact) => [
    contact.name,
    contact.email,
    contact.phone,
    contact.company,
    contact.status,
    contact.source,
    contact.tags.join(", "),
    data.members.find((member) => member.userId === contact.assigneeId)?.email ?? "",
    ...data.fields.map((field) => contact.custom[field.key] ?? ""),
  ]);
  return { filename: `${workspace?.slug || "contacts"}-contacts.csv`, csv: toCsv(headers, rows) };
}

export async function sampleCsv(workspaceId: string) {
  return viewDb((db) => {
    const fields = fieldsOf(db, workspaceId);
    const headers = ["name", "email", "phone", "company", "status", "source", "tags", "assigneeEmail", ...fields.map((field) => field.label)];
    const sample = ["Amina Yusuf", "amina@example.com", "923001234567", "Yusuf & Co", "LEAD", "WhatsApp", "priority", "", ...fields.map(() => "")];
    return toCsv(headers, [sample]);
  });
}

export async function pipeline(workspaceId: string) {
  return viewDb((db) => ({
    stages: stagesOf(db, workspaceId),
    deals: db.deals
      .filter((deal) => deal.workspaceId === workspaceId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((deal) => dealDto(db, deal)),
    contacts: db.contacts
      .filter((contact) => contact.workspaceId === workspaceId)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((contact) => ({ id: contact.id, name: contact.name, company: contact.company, phone: contact.phone })),
    members: membersOf(db, workspaceId),
    currency: requireWorkspace(db, workspaceId).currency,
  }));
}

export async function createDeal(
  workspaceId: string,
  role: Role,
  input: { title: string; contactId: string; stageId: string; amount: number; assigneeId: string | null },
) {
  if (!can(role, "write")) throw new HttpError(403, "You cannot add deals");
  return updateDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertWritable(workspace);
    const contact = db.contacts.find((item) => item.id === input.contactId && item.workspaceId === workspaceId);
    if (!contact) throw new HttpError(400, "Choose a contact from this workspace");
    const stage = db.stages.find((item) => item.id === input.stageId && item.workspaceId === workspaceId);
    if (!stage) throw new HttpError(400, "Choose a pipeline stage from this workspace");
    if (stage.kind === "OPEN") assertPlanLimit(db, workspace, "activeDeals");
    assertAssignee(db, workspaceId, input.assigneeId);
    const stamp = nowIso();
    const deal: Deal = {
      id: newId(),
      workspaceId,
      title: input.title,
      contactId: input.contactId,
      stageId: input.stageId,
      amount: input.amount,
      assigneeId: input.assigneeId,
      createdAt: stamp,
      updatedAt: stamp,
    };
    db.deals.push(deal);
    logActivity(db, workspaceId, `${deal.title} was added in ${stage.name}.`);
    return dealDto(db, deal);
  });
}

export async function updateDeal(
  workspaceId: string,
  role: Role,
  id: string,
  input: Partial<{ title: string; contactId: string; stageId: string; amount: number; assigneeId: string | null }>,
) {
  if (!can(role, "write")) throw new HttpError(403, "You cannot edit deals");
  return updateDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertWritable(workspace);
    const deal = db.deals.find((item) => item.id === id && item.workspaceId === workspaceId);
    if (!deal) throw new HttpError(404, "Deal not found");
    const previous = db.stages.find((stage) => stage.id === deal.stageId)?.name;
    if (input.contactId) {
      const contact = db.contacts.find((item) => item.id === input.contactId && item.workspaceId === workspaceId);
      if (!contact) throw new HttpError(400, "Choose a contact from this workspace");
      deal.contactId = input.contactId;
    }
    if (input.stageId) {
      const stage = db.stages.find((item) => item.id === input.stageId && item.workspaceId === workspaceId);
      if (!stage) throw new HttpError(400, "Choose a pipeline stage from this workspace");
      deal.stageId = input.stageId;
      if (stage.name !== previous) {
        logActivity(db, workspaceId, `${deal.title} moved from ${previous} to ${stage.name}.`);
      }
    }
    if (input.assigneeId !== undefined) {
      assertAssignee(db, workspaceId, input.assigneeId);
      deal.assigneeId = input.assigneeId;
    }
    if (input.title) deal.title = input.title;
    if (input.amount !== undefined) deal.amount = input.amount;
    deal.updatedAt = nowIso();
    return dealDto(db, deal);
  });
}

export async function deleteDeal(workspaceId: string, role: Role, id: string) {
  if (!can(role, "delete")) throw new HttpError(403, "You cannot delete deals");
  return updateDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertWritable(workspace);
    const deal = db.deals.find((item) => item.id === id && item.workspaceId === workspaceId);
    if (!deal) throw new HttpError(404, "Deal not found");
    db.tasks.forEach((task) => {
      if (task.workspaceId === workspaceId && task.dealId === id) task.dealId = null;
    });
    db.deals = db.deals.filter((item) => item.id !== id);
    logActivity(db, workspaceId, `${deal.title} was removed from the pipeline.`);
    return { ok: true };
  });
}

export async function listTasks(workspaceId: string) {
  return viewDb((db) => ({
    tasks: db.tasks
      .filter((task) => task.workspaceId === workspaceId)
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt))
      .map((task) => ({
        ...task,
        contactName: db.contacts.find((contact) => contact.id === task.contactId)?.name ?? "",
        dealTitle: db.deals.find((deal) => deal.id === task.dealId)?.title ?? "",
        assigneeName: userName(db, task.assigneeId),
      })),
    contacts: db.contacts
      .filter((contact) => contact.workspaceId === workspaceId)
      .map((contact) => ({ id: contact.id, name: contact.name })),
    deals: db.deals
      .filter((deal) => deal.workspaceId === workspaceId)
      .map((deal) => ({ id: deal.id, title: deal.title, contactId: deal.contactId })),
    members: membersOf(db, workspaceId),
    timezone: requireWorkspace(db, workspaceId).timezone,
  }));
}

export async function createTask(
  workspaceId: string,
  role: Role,
  input: {
    title: string;
    details: string;
    dueAt: string;
    priority: Priority;
    contactId: string | null;
    dealId: string | null;
    assigneeId: string | null;
  },
) {
  if (!can(role, "write")) throw new HttpError(403, "You cannot add tasks");
  return updateDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertWritable(workspace);
    let contactId = input.contactId;
    const dealId = input.dealId;
    if (dealId) {
      const deal = db.deals.find((item) => item.id === dealId && item.workspaceId === workspaceId);
      if (!deal) throw new HttpError(400, "Choose a deal from this workspace");
      if (contactId && deal.contactId !== contactId) throw new HttpError(400, "That deal belongs to a different contact");
      contactId = contactId || deal.contactId;
    }
    if (contactId && !db.contacts.some((contact) => contact.id === contactId && contact.workspaceId === workspaceId)) {
      throw new HttpError(400, "Choose a contact from this workspace");
    }
    assertAssignee(db, workspaceId, input.assigneeId);
    const task = {
      id: newId(),
      workspaceId,
      title: input.title,
      details: input.details,
      dueAt: input.dueAt,
      priority: input.priority,
      status: "OPEN" as const,
      contactId,
      dealId,
      assigneeId: input.assigneeId,
      createdAt: nowIso(),
    };
    db.tasks.push(task);
    logActivity(db, workspaceId, `Task added: ${task.title}.`);
    return task;
  });
}

export async function updateTask(
  workspaceId: string,
  role: Role,
  id: string,
  input: Partial<{
    title: string;
    details: string;
    dueAt: string;
    priority: Priority;
    status: TaskStatus;
    contactId: string | null;
    dealId: string | null;
    assigneeId: string | null;
  }>,
) {
  if (!can(role, "write")) throw new HttpError(403, "You cannot edit tasks");
  return updateDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertWritable(workspace);
    const task = db.tasks.find((item) => item.id === id && item.workspaceId === workspaceId);
    if (!task) throw new HttpError(404, "Task not found");
    if (input.contactId) {
      if (!db.contacts.some((contact) => contact.id === input.contactId && contact.workspaceId === workspaceId)) {
        throw new HttpError(400, "Choose a contact from this workspace");
      }
    }
    if (input.dealId) {
      if (!db.deals.some((deal) => deal.id === input.dealId && deal.workspaceId === workspaceId)) {
        throw new HttpError(400, "Choose a deal from this workspace");
      }
    }
    if (input.assigneeId !== undefined) assertAssignee(db, workspaceId, input.assigneeId);
    const was = task.status;
    if (input.title) task.title = input.title;
    if (input.details !== undefined) task.details = input.details;
    if (input.dueAt) task.dueAt = input.dueAt;
    if (input.priority) task.priority = input.priority;
    if (input.status) task.status = input.status;
    if (input.contactId !== undefined) task.contactId = input.contactId;
    if (input.dealId !== undefined) task.dealId = input.dealId;
    if (input.assigneeId !== undefined) task.assigneeId = input.assigneeId;
    if (was !== "DONE" && task.status === "DONE") logActivity(db, workspaceId, `Completed: ${task.title}.`);
    return task;
  });
}

export async function deleteTask(workspaceId: string, role: Role, id: string) {
  if (!can(role, "delete")) throw new HttpError(403, "You cannot delete tasks");
  return updateDb((db) => {
    assertWritable(requireWorkspace(db, workspaceId));
    const task = db.tasks.find((item) => item.id === id && item.workspaceId === workspaceId);
    if (!task) throw new HttpError(404, "Task not found");
    db.tasks = db.tasks.filter((item) => item.id !== id);
    return { ok: true };
  });
}

export async function createNote(workspaceId: string, role: Role, authorId: string, contactId: string, body: string) {
  if (!can(role, "write")) throw new HttpError(403, "You cannot add notes");
  return updateDb((db) => {
    assertWritable(requireWorkspace(db, workspaceId));
    const contact = db.contacts.find((item) => item.id === contactId && item.workspaceId === workspaceId);
    if (!contact) throw new HttpError(404, "Contact not found");
    const note = { id: newId(), workspaceId, contactId, authorId, body, createdAt: nowIso() };
    db.notes.push(note);
    contact.updatedAt = note.createdAt;
    logActivity(db, workspaceId, `A note was added on ${contact.name}.`);
    return { ...note, authorName: userName(db, authorId) };
  });
}

export async function deleteNote(workspaceId: string, role: Role, authorId: string, id: string) {
  return updateDb((db) => {
    assertWritable(requireWorkspace(db, workspaceId));
    const note = db.notes.find((item) => item.id === id && item.workspaceId === workspaceId);
    if (!note) throw new HttpError(404, "Note not found");
    if (note.authorId !== authorId && !can(role, "delete")) throw new HttpError(403, "You cannot delete this note");
    db.notes = db.notes.filter((item) => item.id !== id);
    return { ok: true };
  });
}

export async function listTemplates(workspaceId: string) {
  return viewDb((db) => ({
    templates: db.templates.filter((template) => template.workspaceId === workspaceId),
    contacts: db.contacts
      .filter((contact) => contact.workspaceId === workspaceId)
      .map((contact) => ({ id: contact.id, name: contact.name, phone: contact.phone, company: contact.company })),
    deals: db.deals
      .filter((deal) => deal.workspaceId === workspaceId)
      .map((deal) => ({ id: deal.id, title: deal.title, amount: deal.amount, contactId: deal.contactId })),
    currency: requireWorkspace(db, workspaceId).currency,
  }));
}

export async function createTemplate(
  workspaceId: string,
  role: Role,
  input: { name: string; body: string; language: TemplateLanguage },
) {
  if (!can(role, "templates")) throw new HttpError(403, "You cannot add templates");
  return updateDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertWritable(workspace);
    assertPlanLimit(db, workspace, "whatsappTemplates");
    const template = {
      id: newId(),
      workspaceId,
      name: input.name,
      body: input.body,
      language: input.language,
      metaName: "",
      metaLanguage: input.language === "ur" ? "ur" : "en",
      metaStatus: "LOCAL",
      category: "UTILITY",
      createdAt: nowIso(),
    };
    db.templates.push(template);
    return template;
  });
}

export async function updateTemplate(
  workspaceId: string,
  role: Role,
  id: string,
  input: Partial<{ name: string; body: string; language: TemplateLanguage }>,
) {
  if (!can(role, "templates")) throw new HttpError(403, "You cannot edit templates");
  return updateDb((db) => {
    assertWritable(requireWorkspace(db, workspaceId));
    const template = db.templates.find((item) => item.id === id && item.workspaceId === workspaceId);
    if (!template) throw new HttpError(404, "Template not found");
    if (input.name) template.name = input.name;
    if (input.body) template.body = input.body;
    if (input.language) template.language = input.language;
    return template;
  });
}

export async function deleteTemplate(workspaceId: string, role: Role, id: string) {
  if (!can(role, "templates")) throw new HttpError(403, "You cannot delete templates");
  return updateDb((db) => {
    assertWritable(requireWorkspace(db, workspaceId));
    const template = db.templates.find((item) => item.id === id && item.workspaceId === workspaceId);
    if (!template) throw new HttpError(404, "Template not found");
    db.templates = db.templates.filter((item) => item.id !== id);
    return { ok: true };
  });
}

export async function draftContext(workspaceId: string, contactId: string, dealId: string | null) {
  return viewDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    const contact = db.contacts.find((item) => item.id === contactId && item.workspaceId === workspaceId);
    if (!contact) throw new HttpError(404, "Contact not found");
    const deal = dealId ? db.deals.find((item) => item.id === dealId && item.workspaceId === workspaceId) : undefined;
    if (dealId && !deal) throw new HttpError(404, "Deal not found");
    const stage = deal ? db.stages.find((item) => item.id === deal.stageId) : undefined;
    const amountValue = deal?.amount ?? Number(contact.custom.budget || contact.custom.monthly_budget || "");
    const amount = Number.isFinite(amountValue) ? money(amountValue, workspace.currency) : "—";
    return {
      workspace,
      contact,
      deal,
      stageName: stage?.name ?? "open",
      amount,
      currency: workspace.currency,
    };
  });
}

export async function listTeam(workspaceId: string) {
  return viewDb((db) => ({
    members: membersOf(db, workspaceId),
    invites: db.invites
      .filter((invite) => invite.workspaceId === workspaceId && !invite.acceptedAt)
      .map((invite) => ({ id: invite.id, email: invite.email, role: invite.role, expiresAt: invite.expiresAt })),
  }));
}

export async function addMember(
  workspaceId: string,
  role: Role,
  input: { name: string; email: string; password: string; memberRole: Role },
) {
  if (!can(role, "team")) throw new HttpError(403, "Only an admin can add teammates");
  if (input.memberRole === "OWNER" && role !== "OWNER") throw new HttpError(403, "Only an owner can add another owner");
  const passwordHash = await hashPassword(input.password);
  return updateDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertWritable(workspace);
    assertPlanLimit(db, workspace, "seats");
    let user = db.users.find((item) => item.email === input.email);
    if (user?.isSuperAdmin) throw new HttpError(400, "That email belongs to the platform admin");
    const existing = user ? db.memberships.find((member) => member.userId === user!.id) : undefined;
    if (existing?.workspaceId === workspaceId) throw new HttpError(409, "That person is already on this workspace");
    if (existing) throw new HttpError(409, "That email already belongs to another workspace");
    if (!user) {
      user = { id: newId(), email: input.email, name: input.name, passwordHash, googleSub: null, isSuperAdmin: false, createdAt: nowIso() };
      db.users.push(user);
    }
    const membership: Membership = { id: newId(), workspaceId, userId: user.id, role: input.memberRole, createdAt: nowIso() };
    db.memberships.push(membership);
    logActivity(db, workspaceId, `${user.name} joined as ${input.memberRole.toLowerCase()}.`);
    return membersOf(db, workspaceId).find((member) => member.id === membership.id)!;
  });
}

export async function updateMemberRole(workspaceId: string, actorRole: Role, membershipId: string, nextRole: Role) {
  if (!can(actorRole, "team")) throw new HttpError(403, "Only an admin can change roles");
  return updateDb((db) => {
    assertWritable(requireWorkspace(db, workspaceId));
    const member = db.memberships.find((item) => item.id === membershipId && item.workspaceId === workspaceId);
    if (!member) throw new HttpError(404, "Teammate not found");
    if ((member.role === "OWNER" || nextRole === "OWNER") && actorRole !== "OWNER") {
      throw new HttpError(403, "Only an owner can change the owner role");
    }
    if (member.role === "OWNER" && nextRole !== "OWNER") {
      const owners = db.memberships.filter((item) => item.workspaceId === workspaceId && item.role === "OWNER");
      if (owners.length <= 1) throw new HttpError(400, "The workspace needs at least one owner");
    }
    member.role = nextRole;
    logActivity(db, workspaceId, `${userName(db, member.userId)} is now ${nextRole.toLowerCase()}.`);
    return membersOf(db, workspaceId);
  });
}

export async function removeMember(workspaceId: string, actorRole: Role, membershipId: string) {
  if (!can(actorRole, "team")) throw new HttpError(403, "Only an admin can remove teammates");
  return updateDb((db) => {
    assertWritable(requireWorkspace(db, workspaceId));
    const member = db.memberships.find((item) => item.id === membershipId && item.workspaceId === workspaceId);
    if (!member) throw new HttpError(404, "Teammate not found");
    if (member.role === "OWNER") {
      if (actorRole !== "OWNER") throw new HttpError(403, "Only an owner can remove an owner");
      const owners = db.memberships.filter((item) => item.workspaceId === workspaceId && item.role === "OWNER");
      if (owners.length <= 1) throw new HttpError(400, "The workspace needs at least one owner");
    }
    const removedEmail = db.users.find((user) => user.id === member.userId)?.email;
    db.memberships = db.memberships.filter((item) => item.id !== membershipId);
    if (removedEmail) {
      db.invites = db.invites.filter((invite) => !(invite.workspaceId === workspaceId && invite.email === removedEmail && !invite.acceptedAt));
    }
    logActivity(db, workspaceId, `${userName(db, member.userId)} was removed from the workspace.`);
    return { ok: true };
  });
}

export async function createInvite(workspaceId: string, role: Role, email: string, memberRole: Role) {
  if (!can(role, "team")) throw new HttpError(403, "Only an admin can invite teammates");
  if (memberRole === "OWNER") throw new HttpError(400, "Invite an admin, manager, or agent. The owner role stays with the founder.");
  return updateDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertWritable(workspace);
    assertPlanLimit(db, workspace, "seats");
    if (db.invites.some((item) => item.workspaceId === workspaceId && item.email === email && !item.acceptedAt && item.expiresAt >= nowIso())) {
      throw new HttpError(409, "That email already has a Google invite");
    }
    const memberUser = db.users.find((item) => item.email === email);
    if (memberUser && db.memberships.some((item) => item.workspaceId === workspaceId && item.userId === memberUser.id)) {
      throw new HttpError(409, "That person is already on this workspace");
    }
    const invite = {
      id: newId(),
      workspaceId,
      email,
      role: memberRole,
      token: inviteToken(),
      expiresAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
      acceptedAt: null,
      createdAt: nowIso(),
    };
    db.invites.push(invite);
    return { token: invite.token, email: invite.email, role: invite.role, expiresAt: invite.expiresAt };
  });
}

export async function previewInvite(token: string) {
  return viewDb((db) => {
    const invite = db.invites.find((item) => item.token === token);
    if (!invite) throw new HttpError(404, "Invite not found");
    const workspace = db.workspaces.find((item) => item.id === invite.workspaceId);
    return {
      email: invite.email,
      role: invite.role,
      workspaceName: workspace?.name ?? "Workspace",
      expired: invite.acceptedAt !== null || invite.expiresAt < nowIso(),
    };
  });
}

export async function acceptInvite(token: string, name: string, password: string) {
  const passwordHash = await hashPassword(password);
  return updateDb(async (db) => {
    const invite = db.invites.find((item) => item.token === token);
    if (!invite || invite.acceptedAt || invite.expiresAt < nowIso()) throw new HttpError(400, "This invite is no longer valid");
    const inviteWorkspace = requireWorkspace(db, invite.workspaceId);
    assertWritable(inviteWorkspace);
    const alreadyMember = db.users.find((item) => item.email === invite.email)
      ? db.memberships.some((member) => member.workspaceId === invite.workspaceId && member.userId === db.users.find((item) => item.email === invite.email)!.id)
      : false;
    if (!alreadyMember) {
      const usage = workspaceUsage(db, invite.workspaceId);
      if (usage.seats > PLANS[inviteWorkspace.planTier].limits.seats) assertPlanLimit(db, inviteWorkspace, "seats");
    }
    let user = db.users.find((item) => item.email === invite.email);
    if (user?.isSuperAdmin) throw new HttpError(400, "That email belongs to the platform admin");
    if (user) {
      const ok = await verifyPassword(password, user.passwordHash);
      if (!ok) throw new HttpError(401, "That email already has an account. Use its current password to accept.");
      const existing = db.memberships.find((member) => member.userId === user!.id);
      if (existing && existing.workspaceId !== invite.workspaceId) {
        throw new HttpError(409, "That email already belongs to another workspace");
      }
      if (!existing) {
        db.memberships.push({ id: newId(), workspaceId: invite.workspaceId, userId: user.id, role: invite.role, createdAt: nowIso() });
      }
    } else {
      user = { id: newId(), email: invite.email, name, passwordHash, googleSub: null, isSuperAdmin: false, createdAt: nowIso() };
      db.users.push(user);
      db.memberships.push({ id: newId(), workspaceId: invite.workspaceId, userId: user.id, role: invite.role, createdAt: nowIso() });
    }
    invite.acceptedAt = nowIso();
    logActivity(db, invite.workspaceId, `${user.name} accepted an invite as ${invite.role.toLowerCase()}.`);
    return { user: publicUser(user), workspaceId: invite.workspaceId };
  });
}

export async function mutateStage(
  workspaceId: string,
  role: Role,
  action: "create" | "update" | "delete" | "reorder",
  payload: { id?: string; name?: string; kind?: StageKind; ids?: string[] },
) {
  if (!can(role, "pipeline")) throw new HttpError(403, "You cannot edit the pipeline");
  return updateDb((db) => {
    assertWritable(requireWorkspace(db, workspaceId));
    if (action === "create") {
      const order = stagesOf(db, workspaceId).length;
      const stage: Stage = {
        id: newId(),
        workspaceId,
        name: payload.name || "New stage",
        kind: payload.kind || "OPEN",
        color: nextColor(db, workspaceId),
        order,
      };
      db.stages.push(stage);
      logActivity(db, workspaceId, `Pipeline stage “${stage.name}” was added.`);
    }
    if (action === "update" && payload.id) {
      const stage = db.stages.find((item) => item.id === payload.id && item.workspaceId === workspaceId);
      if (!stage) throw new HttpError(404, "Stage not found");
      if (payload.name) stage.name = payload.name;
      if (payload.kind) stage.kind = payload.kind;
    }
    if (action === "delete" && payload.id) {
      const mine = stagesOf(db, workspaceId);
      if (mine.length <= 1) throw new HttpError(400, "Keep at least one stage");
      if (db.deals.some((deal) => deal.workspaceId === workspaceId && deal.stageId === payload.id)) {
        throw new HttpError(400, "Move deals out of this stage before deleting it");
      }
      db.stages = db.stages.filter((stage) => stage.id !== payload.id);
      stagesOf(db, workspaceId).forEach((stage, index) => {
        stage.order = index;
      });
    }
    if (action === "reorder" && payload.ids) {
      const mine = stagesOf(db, workspaceId);
      const ids = payload.ids;
      if (ids.length !== mine.length || new Set(ids).size !== ids.length || !ids.every((id) => mine.some((stage) => stage.id === id))) {
        throw new HttpError(400, "Stage order is incomplete");
      }
      ids.forEach((id, index) => {
        const stage = db.stages.find((item) => item.id === id);
        if (stage) stage.order = index;
      });
    }
    return stagesOf(db, workspaceId);
  });
}

export async function mutateField(
  workspaceId: string,
  role: Role,
  action: "create" | "update" | "delete" | "reorder",
  payload: { id?: string; label?: string; type?: FieldType; ids?: string[] },
) {
  if (!can(role, "pipeline")) throw new HttpError(403, "You cannot edit custom fields");
  return updateDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertWritable(workspace);
    if (action === "create") {
      assertPlanLimit(db, workspace, "customFields");
      const label = payload.label || "New field";
      const base = fieldKey(label) || "field";
      let key = base;
      let n = 2;
      while (db.fields.some((field) => field.workspaceId === workspaceId && field.key === key)) {
        key = `${base}_${n}`;
        n += 1;
      }
      db.fields.push({
        id: newId(),
        workspaceId,
        key,
        label,
        type: payload.type || "text",
        order: fieldsOf(db, workspaceId).length,
      });
    }
    if (action === "update" && payload.id) {
      const field = db.fields.find((item) => item.id === payload.id && item.workspaceId === workspaceId);
      if (!field) throw new HttpError(404, "Field not found");
      if (payload.label) field.label = payload.label;
      if (payload.type) field.type = payload.type;
    }
    if (action === "delete" && payload.id) {
      db.fields = db.fields.filter((field) => field.id !== payload.id);
      fieldsOf(db, workspaceId).forEach((field, index) => {
        field.order = index;
      });
    }
    if (action === "reorder" && payload.ids) {
      const mine = fieldsOf(db, workspaceId);
      const ids = payload.ids;
      if (ids.length !== mine.length || new Set(ids).size !== ids.length || !ids.every((id) => mine.some((field) => field.id === id))) {
        throw new HttpError(400, "Field order is incomplete");
      }
      ids.forEach((id, index) => {
        const field = db.fields.find((item) => item.id === id);
        if (field) field.order = index;
      });
    }
    return fieldsOf(db, workspaceId);
  });
}

export function platformDiagnostics() {
  return {
    storage: storeBackend(),
    firebaseConfigured: firebaseConfigured(),
    firebaseProjectId: firebaseProjectId(),
    firestoreDatabaseId: firestoreDatabaseId(),
    sessionSecretConfigured: sessionSecretConfigured(),
    emailConfigured: emailConfigured(),
    emailNotice: emailSetupNotice(),
    safepaySecretConfigured: Boolean(process.env.SAFEPAY_SECRET_KEY),
    safepayWebhookConfigured: Boolean(process.env.SAFEPAY_WEBHOOK_SECRET),
    safepayWebhookNotice: process.env.SAFEPAY_WEBHOOK_SECRET
      ? null
      : "SAFEPAY_WEBHOOK_SECRET is not configured. Safepay payments will not activate a workspace until the webhook shared secret is set.",
    openaiConfigured: Boolean(process.env.OPENAI_API_KEY),
    whatsappConfigured: Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID),
    metaConfigured: Boolean(process.env.META_APP_SECRET),
  };
}

export async function adminOverview() {
  return viewDb((db) => ({
    diagnostics: platformDiagnostics(),
    pendingResets: db.passwordResets
      .filter((item) => !item.usedAt && item.expiresAt >= nowIso())
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 20)
      .map((item) => ({ id: item.id, email: item.email, expiresAt: item.expiresAt, createdAt: item.createdAt, createdBy: item.createdBy })),
    stats: {
      workspaces: db.workspaces.length,
      users: db.users.length,
      contacts: db.contacts.length,
      deals: db.deals.length,
    },
    workspaces: db.workspaces
      .map((workspace) => {
        const ownerId = db.memberships.find((member) => member.workspaceId === workspace.id && member.role === "OWNER")?.userId;
        const owner = db.users.find((user) => user.id === ownerId);
        return {
          ...workspace,
          ownerName: owner?.name ?? "",
          ownerEmail: owner?.email ?? "",
          contacts: db.contacts.filter((contact) => contact.workspaceId === workspace.id).length,
          deals: db.deals.filter((deal) => deal.workspaceId === workspace.id).length,
          members: db.memberships.filter((member) => member.workspaceId === workspace.id && db.users.some((user) => user.id === member.userId)).length,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name)),
  }));
}

export async function getBilling(workspaceId: string) {
  return viewDb((db) => {
    const workspace = db.workspaces.find((item) => item.id === workspaceId);
    if (!workspace) throw new HttpError(404, "Workspace not found");
    return billingPayload(db, workspace);
  });
}

export async function rememberSafepayPlan(tier: PlanTier, planId: string) {
  return updateDb((db) => {
    db.safepayPlans[tier] = planId;
    return planId;
  });
}

export async function savedSafepayPlan(tier: PlanTier) {
  return viewDb((db) => db.safepayPlans[tier] ?? null);
}

export async function startSafepayCheckout(workspaceId: string, role: Role, reference: string) {
  return updateDb((db) => {
    if (!can(role, "workspace")) throw new HttpError(403, "Only an admin can start a Safepay payment");
    const workspace = db.workspaces.find((item) => item.id === workspaceId);
    if (!workspace) throw new HttpError(404, "Workspace not found");
    if (workspace.planStatus === "SUSPENDED") throw new HttpError(403, "This workspace is suspended.");
    workspace.safepayReference = reference;
    workspace.subscriptionStatus = workspace.subscriptionStatus === "active" ? "active" : "pending";
    const tier = workspace.pendingPlanTier ?? workspace.planTier;
    logActivity(db, workspaceId, `Started a Safepay checkout for ${PLANS[tier].name}.`);
    return { planTier: tier, reference };
  });
}

function recordBillingEvent(
  db: Database,
  workspace: Workspace | undefined,
  event: {
    token?: string;
    type?: string;
    data?: {
      id?: string;
      reference?: string;
      transaction_id?: string;
      amount?: number | string;
      currency?: string;
    };
  },
) {
  const amountRaw = event.data?.amount;
  const amountNumber = typeof amountRaw === "number" ? amountRaw : typeof amountRaw === "string" ? Number(amountRaw) : NaN;
  db.billingEvents.push({
    id: newId(),
    workspaceId: workspace?.id ?? null,
    eventToken: event.token ?? null,
    type: event.type || "unknown",
    status: event.type?.includes("failed") ? "failed" : event.type?.includes("succeeded") ? "paid" : event.type || "recorded",
    amountUsd: Number.isFinite(amountNumber) ? Math.round((amountNumber > 1000 ? amountNumber / 100 : amountNumber) * 100) / 100 : workspace ? PLANS[workspace.planTier].priceUsd : null,
    currency: event.data?.currency || "USD",
    reference: event.data?.reference ?? workspace?.safepayReference ?? null,
    subscriptionId: event.data?.id ?? workspace?.safepaySubscriptionId ?? null,
    transactionId: event.data?.transaction_id ?? null,
    planTier: workspace?.planTier ?? null,
    createdAt: nowIso(),
  });
  if (db.billingEvents.length > 2000) db.billingEvents = db.billingEvents.slice(-2000);
}

export async function applySafepayEvent(event: {
  token?: string;
  type?: string;
  data?: {
    id?: string;
    reference?: string;
    transaction_id?: string;
    amount?: number | string;
    currency?: string;
    current_period_end_date?: { seconds?: number };
    cancel_at_period_end?: boolean;
  };
}) {
  return updateDb((db) => {
    const token = event.token;
    if (token && db.safepayEvents.includes(token)) return { duplicate: true };
    if (token) db.safepayEvents.push(token);
    const reference = event.data?.reference;
    const workspace = reference
      ? db.workspaces.find((item) => item.safepayReference === reference)
      : event.data?.id
        ? db.workspaces.find((item) => item.safepaySubscriptionId === event.data?.id)
        : undefined;
    recordBillingEvent(db, workspace, event);
    if (!workspace) return { duplicate: false, matched: false };
    if (event.data?.id && event.type !== "payment.succeeded" && event.type !== "payment.failed") {
      workspace.safepaySubscriptionId = event.data.id;
    }
    if (event.type === "subscription.created") {
      if (workspace.subscriptionStatus !== "active") workspace.subscriptionStatus = "pending";
    } else if (event.type === "subscription.payment.succeeded" || event.type === "subscription.resumed") {
      workspace.subscriptionStatus = "active";
      workspace.cancelAtPeriodEnd = Boolean(event.data?.cancel_at_period_end);
      workspace.cancelledAt = null;
      workspace.paidUntil = periodEndIso(event.data?.current_period_end_date?.seconds);
      if (workspace.pendingPlanTier) {
        workspace.planTier = workspace.pendingPlanTier;
        workspace.pendingPlanTier = null;
      }
      logActivity(db, workspace.id, `Safepay payment received for ${PLANS[workspace.planTier].name}.`);
    } else if (event.type === "payment.succeeded" || event.type === "payment.failed") {
      logActivity(db, workspace.id, `Safepay reported ${event.type.replaceAll(".", " ")}.`);
    } else if (
      event.type === "subscription.payment.failed" ||
      event.type === "subscription.canceled" ||
      event.type === "subscription.cancelled" ||
      event.type === "subscription.paused" ||
      event.type === "subscription.unpaid" ||
      event.type === "subscription.ended"
    ) {
      workspace.subscriptionStatus = event.type.replace("subscription.", "").replace("cancelled", "canceled");
      if (event.type === "subscription.canceled" || event.type === "subscription.cancelled" || event.type === "subscription.ended") {
        workspace.cancelledAt = nowIso();
        workspace.cancelAtPeriodEnd = workspace.paidUntil ? Date.parse(workspace.paidUntil) > Date.now() : false;
      }
      logActivity(db, workspace.id, `Safepay reported ${event.type.replace("subscription.", "").replaceAll(".", " ")}.`);
    }
    refreshBilling(workspace);
    return { duplicate: false, matched: true };
  });
}

export async function changeWorkspacePlan(workspaceId: string, role: Role, planTier: PlanTier) {
  return updateDb((db) => {
    if (!can(role, "workspace")) throw new HttpError(403, "Only an admin can change the plan");
    const workspace = db.workspaces.find((item) => item.id === workspaceId);
    if (!workspace) throw new HttpError(404, "Workspace not found");
    if (workspace.planStatus === "SUSPENDED") throw new HttpError(403, "This workspace is suspended.");
    assertFitsPlan(db, workspace, planTier);
    const paid = workspace.subscriptionStatus === "active" && Boolean(workspace.safepaySubscriptionId);
    if (paid && workspace.planTier !== planTier) {
      workspace.pendingPlanTier = planTier;
      logActivity(db, workspaceId, `Selected ${PLANS[planTier].name}. Pay with Safepay to switch the monthly charge.`);
    } else {
      workspace.planTier = planTier;
      workspace.pendingPlanTier = null;
      logActivity(db, workspaceId, `Changed the workspace plan to ${PLANS[planTier].name}.`);
    }
    refreshBilling(workspace);
    return billingPayload(db, workspace);
  });
}

export async function markCancelAtPeriodEnd(workspaceId: string, role: Role) {
  return updateDb((db) => {
    if (!can(role, "workspace")) throw new HttpError(403, "Only an admin can cancel billing");
    const workspace = db.workspaces.find((item) => item.id === workspaceId);
    if (!workspace) throw new HttpError(404, "Workspace not found");
    workspace.cancelAtPeriodEnd = true;
    workspace.cancelledAt = nowIso();
    logActivity(db, workspaceId, "Cancellation is scheduled at the end of the current paid period.");
    refreshBilling(workspace);
    return { billing: billingPayload(db, workspace), subscriptionId: workspace.safepaySubscriptionId };
  });
}

export async function markSubscriptionCancelled(workspaceId: string, role: Role) {
  return updateDb((db) => {
    if (!can(role, "workspace")) throw new HttpError(403, "Only an admin can cancel billing");
    const workspace = db.workspaces.find((item) => item.id === workspaceId);
    if (!workspace) throw new HttpError(404, "Workspace not found");
    workspace.subscriptionStatus = "canceled";
    workspace.cancelAtPeriodEnd = Boolean(workspace.paidUntil && Date.parse(workspace.paidUntil) > Date.now());
    workspace.cancelledAt = nowIso();
    logActivity(db, workspaceId, "The Safepay subscription was cancelled.");
    refreshBilling(workspace);
    return billingPayload(db, workspace);
  });
}

function billingPayload(db: Database, workspace: Workspace) {
  const usage = workspaceUsage(db, workspace.id);
  return {
    planTier: workspace.planTier,
    pendingPlanTier: workspace.pendingPlanTier,
    planStatus: effectiveStatus(workspace),
    trialEndsAt: workspace.trialEndsAt,
    paidUntil: workspace.paidUntil,
    subscriptionStatus: workspace.subscriptionStatus,
    cancelAtPeriodEnd: workspace.cancelAtPeriodEnd,
    cancelledAt: workspace.cancelledAt,
    paymentMethod: publicPaymentMethod(workspace.paymentMethod),
    plans: PLANS,
    usage,
    meters: usageAgainstPlan(usage, workspace.pendingPlanTier ?? workspace.planTier),
    invoices: db.billingEvents
      .filter((item) => item.workspaceId === workspace.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 50),
    diagnostics: platformDiagnostics(),
  };
}

export async function updatePlan(workspaceId: string, patch: { planTier?: PlanTier; planStatus?: PlanStatus }) {
  return updateDb((db) => {
    const workspace = db.workspaces.find((item) => item.id === workspaceId);
    if (!workspace) throw new HttpError(404, "Workspace not found");
    if (patch.planTier) workspace.planTier = patch.planTier;
    if (patch.planStatus === "SUSPENDED") workspace.planStatus = "SUSPENDED";
    else refreshBilling(workspace);
    logActivity(
      db,
      workspaceId,
      `Platform admin set the plan to ${workspace.planTier} and the status to ${workspace.planStatus}. No charge was made.`,
    );
    return workspace;
  });
}

export function workspaceBySlug(slug: string) {
  return viewDb((db) => db.workspaces.find((workspace) => workspace.slug === slug) ?? null);
}

export function userByEmail(email: string) {
  return viewDb((db) => db.users.find((user) => user.email === email) ?? null);
}

function inviteToken() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function hashResetToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function resetToken() {
  return randomBytes(32).toString("hex");
}

export async function requestPasswordReset(email: string, origin: string, createdBy: "self" | "admin" = "self") {
  const token = resetToken();
  const tokenHash = hashResetToken(token);
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const created = await updateDb((db) => {
    const user = db.users.find((item) => item.email === email);
    if (!user) return null;
    db.passwordResets.forEach((item) => {
      if (item.userId === user.id && !item.usedAt) item.usedAt = nowIso();
    });
    db.passwordResets.push({
      id: newId(),
      userId: user.id,
      email: user.email,
      tokenHash,
      expiresAt,
      usedAt: null,
      createdAt: nowIso(),
      createdBy,
    });
    if (db.passwordResets.length > 500) db.passwordResets = db.passwordResets.slice(-500);
    return { email: user.email, name: user.name };
  });
  const resetUrl = `${origin.replace(/\/$/, "")}/reset-password?token=${token}`;
  if (!created) {
    return { ok: true, emailed: false, adminAssisted: !emailConfigured(), resetUrl: null as string | null };
  }
  if (emailConfigured() && createdBy === "self") {
    try {
      await sendMail({
        to: created.email,
        subject: "Reset your AI CRM SPACE password",
        text: `Hello ${created.name},\n\nUse this one-time link to reset your AI CRM SPACE password. It expires in 1 hour.\n\n${resetUrl}\n\nIf you did not ask for this, you can ignore this email.`,
      });
      return { ok: true, emailed: true, adminAssisted: false, resetUrl: null as string | null };
    } catch (error) {
      console.error(error);
    }
  }
  return {
    ok: true,
    emailed: false,
    adminAssisted: true,
    resetUrl: createdBy === "admin" ? resetUrl : null,
  };
}

export async function previewPasswordReset(token: string) {
  const tokenHash = hashResetToken(token);
  return viewDb((db) => {
    const reset = db.passwordResets.find((item) => item.tokenHash === tokenHash);
    if (!reset) throw new HttpError(404, "This reset link is not valid");
    return {
      email: reset.email,
      expired: Boolean(reset.usedAt) || reset.expiresAt < nowIso(),
    };
  });
}

export async function completePasswordReset(token: string, password: string) {
  const tokenHash = hashResetToken(token);
  const passwordHash = await hashPassword(password);
  return updateDb((db) => {
    const reset = db.passwordResets.find((item) => item.tokenHash === tokenHash);
    if (!reset || reset.usedAt || reset.expiresAt < nowIso()) {
      throw new HttpError(400, "This reset link is no longer valid");
    }
    const user = db.users.find((item) => item.id === reset.userId);
    if (!user) throw new HttpError(404, "Account not found");
    user.passwordHash = passwordHash;
    reset.usedAt = nowIso();
    db.passwordResets.forEach((item) => {
      if (item.userId === user.id && !item.usedAt) item.usedAt = nowIso();
    });
    return { ok: true };
  });
}
