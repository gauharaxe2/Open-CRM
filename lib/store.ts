import { mkdir, readFile, rename, stat, writeFile } from "fs/promises";
import { tmpdir } from "os";
import path from "path";
import { get, put } from "@vercel/blob";
import { logActivity } from "./activity";
import { parseCsv, toCsv } from "./csv";
import { ensureDeveloperAdmin } from "./developer-admin";
import { PLANS, billingBlocked, effectiveStatus, normalizeTier, publicPaymentMethod, trialEndsAt } from "./plans";
import { periodEndIso } from "./safepay";
import { removeDemoData } from "./remove-demo";
import { HttpError } from "./errors";
import { dayKey, money, todayKey } from "./format";
import { newId, nowIso } from "./ids";
import { hashPassword, verifyPassword } from "./password";
import { can } from "./permissions";
import { nextColor, provisionWorkspace } from "./provision";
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
 * Persistence boundary for Open-CRM.
 * Phase 1 keeps records in data/store.json so the app runs with no database.
 * Later, a hosted database can replace this module. Callers should keep using
 * these functions instead of reading the file themselves.
 */

const LOCAL_FILE = path.join(process.cwd(), "data", "store.json");

let cached: Database | null = null;
let cachedMtime = 0;

async function fileMtime(file: string) {
  try {
    return (await stat(file)).mtimeMs;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return 0;
    throw error;
  }
}
let storeFile: string | null = null;

function isReadOnlyFs(error: unknown) {
  const code = (error as NodeJS.ErrnoException).code;
  return code === "ENOENT" || code === "EACCES" || code === "EPERM" || code === "EROFS" || code === "ENOTDIR";
}

async function resolveStoreFile() {
  if (storeFile) return storeFile;
  try {
    await mkdir(path.dirname(LOCAL_FILE), { recursive: true });
    storeFile = LOCAL_FILE;
  } catch (error) {
    if (!isReadOnlyFs(error)) throw error;
    storeFile = path.join(tmpdir(), "opencrm", "store.json");
    await mkdir(path.dirname(storeFile), { recursive: true });
  }
  return storeFile;
}

let queue: Promise<void> = Promise.resolve();

function blank(): Database {
  return {
    users: [],
    workspaces: [],
    memberships: [],
    invites: [],
    stages: [],
    fields: [],
    contacts: [],
    notes: [],
    deals: [],
    tasks: [],
    templates: [],
    activities: [],
    safepayPlans: {},
    safepayEvents: [],
  };
}

function asArray<T>(value: unknown, name: string): T[] {
  if (value == null) return [];
  if (!Array.isArray(value)) throw new Error(`data/store.json has an invalid ${name} list`);
  return value as T[];
}

function migrateWorkspace(workspace: Workspace): Workspace {
  const createdAt = workspace.createdAt || nowIso();
  const next: Workspace = {
    ...workspace,
    createdAt,
    planTier: normalizeTier(String(workspace.planTier)),
    trialEndsAt: workspace.trialEndsAt || trialEndsAt(createdAt),
    paymentMethod: workspace.paymentMethod ?? null,
    paidUntil: workspace.paidUntil ?? null,
    safepayReference: workspace.safepayReference ?? null,
    safepaySubscriptionId: workspace.safepaySubscriptionId ?? null,
    subscriptionStatus: workspace.subscriptionStatus ?? null,
  };
  next.planStatus = effectiveStatus(next);
  return next;
}

function normalize(input: Partial<Database>): Database {
  return {
    users: asArray(input.users, "users"),
    workspaces: asArray<Workspace>(input.workspaces, "workspaces").map(migrateWorkspace),
    memberships: asArray(input.memberships, "memberships"),
    invites: asArray(input.invites, "invites"),
    stages: asArray(input.stages, "stages"),
    fields: asArray(input.fields, "fields"),
    contacts: asArray(input.contacts, "contacts"),
    notes: asArray(input.notes, "notes"),
    deals: asArray(input.deals, "deals"),
    tasks: asArray(input.tasks, "tasks"),
    templates: asArray(input.templates, "templates"),
    activities: asArray(input.activities, "activities"),
    safepayPlans: input.safepayPlans && typeof input.safepayPlans === "object" ? input.safepayPlans : {},
    safepayEvents: asArray(input.safepayEvents, "safepayEvents"),
  };
}

const BLOB_PATH = "opencrm/store.json";

function blobEnabled() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

async function readBlobStore() {
  const result = await get(BLOB_PATH, { access: "private", useCache: false });
  if (!result || result.statusCode !== 200 || !result.stream) return null;
  return await new Response(result.stream).text();
}

async function writeBlobStore(raw: string) {
  await put(BLOB_PATH, raw, {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
    cacheControlMaxAge: 60,
  });
}

async function persist(db: Database) {
  const raw = JSON.stringify(db, null, 2);
  if (blobEnabled()) {
    await writeBlobStore(raw);
    return;
  }
  const file = await resolveStoreFile();
  const tmp = `${file}.tmp`;
  await writeFile(tmp, raw);
  await rename(tmp, file);
}

async function load() {
  if (blobEnabled()) {
    let db = blank();
    const raw = await readBlobStore();
    if (raw) db = normalize(JSON.parse(raw) as Partial<Database>);
    const before = JSON.stringify(db);
    removeDemoData(db);
    await ensureDeveloperAdmin(db);
    cached = db;
    if (JSON.stringify(db) !== before) await persist(db);
    return db;
  }
  const file = await resolveStoreFile();
  const mtime = await fileMtime(file);
  if (cached && mtime === cachedMtime) return cached;
  let db = blank();
  try {
    const raw = await readFile(file, "utf8");
    db = normalize(JSON.parse(raw) as Partial<Database>);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "ENOENT") throw error;
  }
  const before = JSON.stringify(db);
  removeDemoData(db);
  await ensureDeveloperAdmin(db);
  cached = db;
  cachedMtime = mtime;
  if (JSON.stringify(db) !== before) {
    try {
      await persist(db);
      cachedMtime = await fileMtime(file);
    } catch (error) {
      if (!isReadOnlyFs(error)) throw error;
    }
  }
  return db;
}

function run<T>(fn: () => Promise<T>) {
  const job = queue.then(fn);
  queue = job.then(
    () => undefined,
    () => undefined,
  );
  return job;
}

async function updateDb<T>(fn: (db: Database) => Promise<T> | T) {
  return run(async () => {
    const db = await load();
    const snapshot = structuredClone(db);
    try {
      const result = await fn(db);
      await persist(db);
      if (!blobEnabled()) cachedMtime = await fileMtime(await resolveStoreFile());
      return result;
    } catch (error) {
      cached = snapshot;
      throw error;
    }
  });
}

async function viewDb<T>(fn: (db: Database) => T) {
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

function stagesOf(db: Database, workspaceId: string) {
  return db.stages.filter((stage) => stage.workspaceId === workspaceId).sort((a, b) => a.order - b.order);
}

function fieldsOf(db: Database, workspaceId: string) {
  return db.fields.filter((field) => field.workspaceId === workspaceId).sort((a, b) => a.order - b.order);
}

function membersOf(db: Database, workspaceId: string) {
  return db.memberships
    .filter((member) => member.workspaceId === workspaceId)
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

export async function authenticate(email: string, password: string) {
  const user = await viewDb((db) => db.users.find((item) => item.email === email) ?? null);
  if (!user) return null;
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
    assertWritable(requireWorkspace(db, workspaceId));
    const template = { id: newId(), workspaceId, name: input.name, body: input.body, language: input.language, createdAt: nowIso() };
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
  return viewDb((db) => ({ members: membersOf(db, workspaceId), invites: db.invites.filter((invite) => invite.workspaceId === workspaceId && !invite.acceptedAt) }));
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
    assertWritable(requireWorkspace(db, workspaceId));
    let user = db.users.find((item) => item.email === input.email);
    if (user?.isSuperAdmin) throw new HttpError(400, "That email belongs to the platform admin");
    const existing = user ? db.memberships.find((member) => member.userId === user!.id) : undefined;
    if (existing?.workspaceId === workspaceId) throw new HttpError(409, "That person is already on this workspace");
    if (existing) throw new HttpError(409, "That email already belongs to another workspace");
    if (!user) {
      user = { id: newId(), email: input.email, name: input.name, passwordHash, isSuperAdmin: false, createdAt: nowIso() };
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
    db.memberships = db.memberships.filter((item) => item.id !== membershipId);
    logActivity(db, workspaceId, `${userName(db, member.userId)} was removed from the workspace.`);
    return { ok: true };
  });
}

export async function createInvite(workspaceId: string, role: Role, email: string, memberRole: Role) {
  if (!can(role, "team")) throw new HttpError(403, "Only an admin can invite teammates");
  if (memberRole === "OWNER") throw new HttpError(400, "Invite an admin, manager, or agent. The owner role stays with the founder.");
  return updateDb((db) => {
    assertWritable(requireWorkspace(db, workspaceId));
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
    assertWritable(requireWorkspace(db, invite.workspaceId));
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
      user = { id: newId(), email: invite.email, name, passwordHash, isSuperAdmin: false, createdAt: nowIso() };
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
    assertWritable(requireWorkspace(db, workspaceId));
    if (action === "create") {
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

export async function adminOverview() {
  return viewDb((db) => ({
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
          members: db.memberships.filter((member) => member.workspaceId === workspace.id).length,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name)),
  }));
}

export async function getBilling(workspaceId: string) {
  return viewDb((db) => {
    const workspace = db.workspaces.find((item) => item.id === workspaceId);
    if (!workspace) throw new HttpError(404, "Workspace not found");
    return {
      planTier: workspace.planTier,
      planStatus: effectiveStatus(workspace),
      trialEndsAt: workspace.trialEndsAt,
      paidUntil: workspace.paidUntil,
      subscriptionStatus: workspace.subscriptionStatus,
      paymentMethod: publicPaymentMethod(workspace.paymentMethod),
      plans: PLANS,
    };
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
    logActivity(db, workspaceId, `Started a Safepay checkout for ${PLANS[workspace.planTier].name}.`);
    return { planTier: workspace.planTier, reference };
  });
}

export async function applySafepayEvent(event: {
  token?: string;
  type?: string;
  data?: {
    id?: string;
    reference?: string;
    current_period_end_date?: { seconds?: number };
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
    if (!workspace) return { duplicate: false, matched: false };
    if (event.data?.id) workspace.safepaySubscriptionId = event.data.id;
    if (event.type === "subscription.created") {
      if (workspace.subscriptionStatus !== "active") workspace.subscriptionStatus = "pending";
    } else if (event.type === "subscription.payment.succeeded" || event.type === "subscription.resumed") {
      workspace.subscriptionStatus = "active";
      workspace.paidUntil = periodEndIso(event.data?.current_period_end_date?.seconds);
      logActivity(db, workspace.id, `Safepay payment received for ${PLANS[workspace.planTier].name}.`);
    } else if (
      event.type === "subscription.payment.failed" ||
      event.type === "subscription.canceled" ||
      event.type === "subscription.paused" ||
      event.type === "subscription.unpaid" ||
      event.type === "subscription.ended"
    ) {
      workspace.subscriptionStatus = event.type.replace("subscription.", "");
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
    workspace.planTier = planTier;
    refreshBilling(workspace);
    logActivity(db, workspaceId, `Changed the workspace plan to ${PLANS[planTier].name}. No charge was made.`);
    return getBillingFrom(workspace);
  });
}

function getBillingFrom(workspace: Workspace) {
  return {
    planTier: workspace.planTier,
    planStatus: effectiveStatus(workspace),
    trialEndsAt: workspace.trialEndsAt,
    paidUntil: workspace.paidUntil,
    subscriptionStatus: workspace.subscriptionStatus,
    paymentMethod: publicPaymentMethod(workspace.paymentMethod),
    plans: PLANS,
  };
}

export async function removeWorkspaceByOwnerEmail(email: string) {
  return updateDb((db) => {
    const owner = db.users.find((user) => user.email === email && !user.isSuperAdmin);
    if (!owner) return { removed: false };
    const workspaceIds = new Set(
      db.memberships.filter((member) => member.userId === owner.id).map((member) => member.workspaceId),
    );
    const memberIds = new Set(
      db.memberships.filter((member) => workspaceIds.has(member.workspaceId)).map((member) => member.userId),
    );
    db.workspaces = db.workspaces.filter((workspace) => !workspaceIds.has(workspace.id));
    db.memberships = db.memberships.filter((member) => !workspaceIds.has(member.workspaceId));
    db.invites = db.invites.filter((invite) => !workspaceIds.has(invite.workspaceId));
    db.stages = db.stages.filter((stage) => !workspaceIds.has(stage.workspaceId));
    db.fields = db.fields.filter((field) => !workspaceIds.has(field.workspaceId));
    db.contacts = db.contacts.filter((contact) => !workspaceIds.has(contact.workspaceId));
    db.notes = db.notes.filter((note) => !workspaceIds.has(note.workspaceId));
    db.deals = db.deals.filter((deal) => !workspaceIds.has(deal.workspaceId));
    db.tasks = db.tasks.filter((task) => !workspaceIds.has(task.workspaceId));
    db.templates = db.templates.filter((template) => !workspaceIds.has(template.workspaceId));
    db.activities = db.activities.filter((activity) => !workspaceIds.has(activity.workspaceId));
    db.users = db.users.filter((user) => user.isSuperAdmin || !memberIds.has(user.id));
    return { removed: true, email };
  });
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
