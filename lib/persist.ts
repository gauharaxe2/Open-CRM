import { copyFile, mkdir, readFile, rename, stat, writeFile } from "fs/promises";
import { tmpdir } from "os";
import path from "path";
import { get, put } from "@vercel/blob";
import { firebaseConfigured, getAdminFirestore } from "./firebase";
import { normalizeTier, trialEndsAt } from "./plans";
import { nowIso } from "./ids";
import type { Database, PlanTier, User, Workspace } from "./types";

const LOCAL_FILE = path.join(process.cwd(), "data", "store.json");
const BLOB_PATH = "opencrm/store.json";
const BLOB_BACKUP_PATH = "opencrm/store.backup.json";

const COLLECTIONS = [
  "users",
  "workspaces",
  "memberships",
  "invites",
  "stages",
  "fields",
  "contacts",
  "notes",
  "deals",
  "tasks",
  "templates",
  "activities",
  "passwordResets",
  "billingEvents",
  "inboxSettings",
  "channelConfigs",
  "conversations",
  "inboxMessages",
  "savedReplies",
  "aiAgents",
  "knowledgeItems",
  "aiUsage",
  "paymentLinks",
  "automations",
  "automationRuns",
  "apiKeys",
  "outboundWebhooks",
  "webhookDeliveries",
  "quotes",
  "coachSettings",
  "broadcasts",
  "growthSettings",
  "adEvents",
  "callLogs",
  "meetingNotes",
  "reviewRequests",
] as const;

type CollectionName = (typeof COLLECTIONS)[number];

export type StoreBackend = "firestore" | "blob" | "file";

export class StoreConflictError extends Error {
  constructor() {
    super("The store changed while this request was saving. Retrying.");
    this.name = "StoreConflictError";
  }
}

export function storeBackend(): StoreBackend {
  if (firebaseConfigured()) return "firestore";
  if (process.env.BLOB_READ_WRITE_TOKEN) return "blob";
  return "file";
}

export function blank(): Database {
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
    passwordResets: [],
    billingEvents: [],
    inboxSettings: [],
    channelConfigs: [],
    conversations: [],
    inboxMessages: [],
    savedReplies: [],
    aiAgents: [],
    knowledgeItems: [],
    aiUsage: [],
    paymentLinks: [],
    automations: [],
    automationRuns: [],
    apiKeys: [],
    outboundWebhooks: [],
    webhookDeliveries: [],
    quotes: [],
    coachSettings: [],
    broadcasts: [],
    growthSettings: [],
    adEvents: [],
    callLogs: [],
    meetingNotes: [],
    reviewRequests: [],
    safepayPlans: {},
    safepayEvents: [],
  };
}

function asArray<T>(value: unknown, name: string): T[] {
  if (value == null) return [];
  if (!Array.isArray(value)) throw new Error(`The AI CRM SPACE store has an invalid ${name} list`);
  return value as T[];
}

function migrateWorkspace(workspace: Workspace): Workspace {
  const createdAt = workspace.createdAt || nowIso();
  return {
    ...workspace,
    createdAt,
    planTier: normalizeTier(String(workspace.planTier)),
    trialEndsAt: workspace.trialEndsAt || trialEndsAt(createdAt),
    paymentMethod: workspace.paymentMethod ?? null,
    paidUntil: workspace.paidUntil ?? null,
    safepayReference: workspace.safepayReference ?? null,
    safepaySubscriptionId: workspace.safepaySubscriptionId ?? null,
    subscriptionStatus: workspace.subscriptionStatus ?? null,
    cancelAtPeriodEnd: Boolean(workspace.cancelAtPeriodEnd),
    cancelledAt: workspace.cancelledAt ?? null,
    pendingPlanTier: workspace.pendingPlanTier ? normalizeTier(String(workspace.pendingPlanTier)) : null,
  };
}

export function normalize(input: Partial<Database> & { revision?: number }): Database {
  return {
    users: asArray<User>(input.users, "users").map((user) => ({ ...user, googleSub: user.googleSub ?? null })),
    workspaces: asArray<Workspace>(input.workspaces, "workspaces").map(migrateWorkspace),
    memberships: asArray(input.memberships, "memberships"),
    invites: asArray(input.invites, "invites"),
    stages: asArray(input.stages, "stages"),
    fields: asArray(input.fields, "fields"),
    contacts: asArray<import("./types").Contact>(input.contacts, "contacts").map((contact) => ({
      ...contact,
      whatsappOptIn: Boolean(contact.whatsappOptIn),
    })),
    notes: asArray(input.notes, "notes"),
    deals: asArray(input.deals, "deals"),
    tasks: asArray(input.tasks, "tasks"),
    templates: asArray<import("./types").WhatsTemplate>(input.templates, "templates").map((template) => ({
      ...template,
      metaName: template.metaName || "",
      metaLanguage: template.metaLanguage || (template.language === "ur" ? "ur" : "en"),
      metaStatus: template.metaStatus || "LOCAL",
      category: template.category || "UTILITY",
    })),
    activities: asArray(input.activities, "activities"),
    passwordResets: asArray(input.passwordResets, "passwordResets"),
    billingEvents: asArray(input.billingEvents, "billingEvents"),
    inboxSettings: asArray(input.inboxSettings, "inboxSettings"),
    channelConfigs: asArray<import("./types").ChannelConfig>(input.channelConfigs, "channelConfigs").map((config) => ({
      ...config,
      wabaId: config.wabaId || "",
      businessPhone: config.businessPhone || "",
    })),
    conversations: asArray(input.conversations, "conversations"),
    inboxMessages: asArray<import("./types").InboxMessage>(input.inboxMessages, "inboxMessages").map((message) => ({
      ...message,
      deliveryStatus: message.deliveryStatus ?? null,
    })),
    savedReplies: asArray(input.savedReplies, "savedReplies"),
    aiAgents: asArray(input.aiAgents, "aiAgents"),
    knowledgeItems: asArray(input.knowledgeItems, "knowledgeItems"),
    aiUsage: asArray(input.aiUsage, "aiUsage"),
    paymentLinks: asArray(input.paymentLinks, "paymentLinks"),
    automations: asArray(input.automations, "automations"),
    automationRuns: asArray(input.automationRuns, "automationRuns"),
    apiKeys: asArray(input.apiKeys, "apiKeys"),
    outboundWebhooks: asArray(input.outboundWebhooks, "outboundWebhooks"),
    webhookDeliveries: asArray(input.webhookDeliveries, "webhookDeliveries"),
    quotes: asArray(input.quotes, "quotes"),
    coachSettings: asArray(input.coachSettings, "coachSettings"),
    broadcasts: asArray(input.broadcasts, "broadcasts"),
    growthSettings: asArray(input.growthSettings, "growthSettings"),
    adEvents: asArray(input.adEvents, "adEvents"),
    callLogs: asArray(input.callLogs, "callLogs"),
    meetingNotes: asArray(input.meetingNotes, "meetingNotes"),
    reviewRequests: asArray(input.reviewRequests, "reviewRequests"),
    safepayPlans: input.safepayPlans && typeof input.safepayPlans === "object" ? input.safepayPlans : {},
    safepayEvents: asArray<string>(input.safepayEvents, "safepayEvents").slice(-2000),
  };
}

function hasRecords(db: Database) {
  return db.users.length > 0 || db.workspaces.length > 0 || db.contacts.length > 0;
}

type PackedStore = Partial<Database> & { revision?: number };

function pack(db: Database, revision: number) {
  return JSON.stringify({ ...db, revision }, null, 2);
}

function unpack(raw: string): { db: Database; revision: number } {
  const parsed = JSON.parse(raw) as PackedStore;
  const revision = typeof parsed.revision === "number" && Number.isFinite(parsed.revision) ? parsed.revision : 0;
  return { db: normalize(parsed), revision };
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

async function fileMtime(file: string) {
  try {
    return (await stat(file)).mtimeMs;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return 0;
    throw error;
  }
}

async function readLocalFile(): Promise<{ db: Database; revision: number } | null> {
  const file = await resolveStoreFile();
  try {
    const raw = await readFile(file, "utf8");
    if (!raw.trim()) return { db: blank(), revision: 0 };
    return unpack(raw);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return null;
    throw error;
  }
}

async function writeLocalFile(db: Database, revision: number, previousRaw: string | null) {
  const file = await resolveStoreFile();
  if (previousRaw) {
    try {
      await writeFile(`${file}.bak`, previousRaw);
    } catch (error) {
      if (!isReadOnlyFs(error)) throw error;
    }
  }
  const tmp = `${file}.tmp`;
  await writeFile(tmp, pack(db, revision));
  await rename(tmp, file);
}

async function readBlob(pathname: string) {
  const result = await get(pathname, { access: "private", useCache: false });
  if (!result || result.statusCode !== 200 || !result.stream) return null;
  return await new Response(result.stream).text();
}

async function writeBlob(pathname: string, raw: string) {
  await put(pathname, raw, {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
    cacheControlMaxAge: 0,
  });
}

async function readFallbackStore(): Promise<{ db: Database; revision: number; raw: string | null }> {
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const raw = await readBlob(BLOB_PATH);
    if (!raw) return { db: blank(), revision: 0, raw: null };
    return { ...unpack(raw), raw };
  }
  const loaded = await readLocalFile();
  if (!loaded) return { db: blank(), revision: 0, raw: null };
  return { ...loaded, raw: pack(loaded.db, loaded.revision) };
}

type MetaDoc = {
  revision?: number;
  safepayPlans?: Partial<Record<PlanTier, string>>;
  safepayEvents?: string[];
  migratedFrom?: string | null;
  updatedAt?: string;
};

async function readFirestore(): Promise<{ db: Database; revision: number }> {
  const db = getAdminFirestore();
  const [metaSnap, ...snaps] = await Promise.all([
    db.collection("meta").doc("store").get(),
    ...COLLECTIONS.map((name) => db.collection(name).get()),
  ]);
  const next = blank();
  COLLECTIONS.forEach((name, index) => {
    const rows = snaps[index].docs.map((doc) => ({ id: doc.id, ...doc.data() }));
    Object.assign(next, { [name]: rows });
  });
  const meta = (metaSnap.data() ?? {}) as MetaDoc;
  next.safepayPlans = meta.safepayPlans && typeof meta.safepayPlans === "object" ? meta.safepayPlans : {};
  next.safepayEvents = Array.isArray(meta.safepayEvents) ? meta.safepayEvents.slice(-2000) : [];
  const revision = typeof meta.revision === "number" ? meta.revision : 0;
  const normalized = normalize(next);

  if (!metaSnap.exists && !hasRecords(normalized)) {
    const fallback = await readFallbackStore();
    if (hasRecords(fallback.db)) {
      await writeFirestore(fallback.db, 0, blank(), process.env.BLOB_READ_WRITE_TOKEN ? "blob" : "file");
      return { db: fallback.db, revision: 1 };
    }
  }
  return { db: normalized, revision };
}

function docPayload(row: { id: string }) {
  const { id: _id, ...rest } = row as { id: string } & Record<string, unknown>;
  return rest;
}

async function writeFirestore(db: Database, expectedRevision: number, previous: Database, migratedFrom?: string | null) {
  const firestore = getAdminFirestore();
  const metaRef = firestore.collection("meta").doc("store");
  const ops: { type: "set" | "delete"; collection: CollectionName; id: string; data?: Record<string, unknown> }[] = [];

  for (const name of COLLECTIONS) {
    const before = new Map((previous[name] as { id: string }[]).map((row) => [row.id, row]));
    const after = new Map((db[name] as { id: string }[]).map((row) => [row.id, row]));
    for (const [id, row] of after) {
      const prior = before.get(id);
      if (!prior || JSON.stringify(prior) !== JSON.stringify(row)) {
        ops.push({ type: "set", collection: name, id, data: docPayload(row) });
      }
    }
    for (const id of before.keys()) {
      if (!after.has(id)) ops.push({ type: "delete", collection: name, id });
    }
  }

  const applyMeta = (revision: number) => ({
    revision,
    safepayPlans: db.safepayPlans,
    safepayEvents: db.safepayEvents.slice(-2000),
    migratedFrom: migratedFrom ?? null,
    updatedAt: nowIso(),
  });

  if (ops.length <= 400) {
    await firestore.runTransaction(async (tx) => {
      const meta = await tx.get(metaRef);
      const current = typeof meta.data()?.revision === "number" ? (meta.data()?.revision as number) : 0;
      if (current !== expectedRevision) throw new StoreConflictError();
      for (const op of ops) {
        const ref = firestore.collection(op.collection).doc(op.id);
        if (op.type === "delete") tx.delete(ref);
        else tx.set(ref, op.data ?? {});
      }
      tx.set(metaRef, applyMeta(current + 1));
    });
    return expectedRevision + 1;
  }

  await firestore.runTransaction(async (tx) => {
    const meta = await tx.get(metaRef);
    const current = typeof meta.data()?.revision === "number" ? (meta.data()?.revision as number) : 0;
    if (current !== expectedRevision) throw new StoreConflictError();
    tx.set(metaRef, { ...applyMeta(current + 1), writing: true });
  });

  for (let index = 0; index < ops.length; index += 400) {
    const batch = firestore.batch();
    for (const op of ops.slice(index, index + 400)) {
      const ref = firestore.collection(op.collection).doc(op.id);
      if (op.type === "delete") batch.delete(ref);
      else batch.set(ref, op.data ?? {});
    }
    await batch.commit();
  }
  await metaRef.set(applyMeta(expectedRevision + 1));
  return expectedRevision + 1;
}

export async function readStore(): Promise<{ db: Database; revision: number }> {
  const backend = storeBackend();
  if (backend === "firestore") return readFirestore();
  const loaded = await readFallbackStore();
  return { db: loaded.db, revision: loaded.revision };
}

export async function writeStore(db: Database, expectedRevision: number, previous: Database) {
  if (!hasRecords(db) && hasRecords(previous)) {
    throw new Error("Refusing to overwrite a populated AI CRM SPACE store with an empty snapshot.");
  }
  const backend = storeBackend();
  if (backend === "firestore") {
    await writeFirestore(db, expectedRevision, previous);
    return expectedRevision + 1;
  }

  const latest = await readFallbackStore();
  if (latest.revision !== expectedRevision) throw new StoreConflictError();
  const nextRevision = expectedRevision + 1;
  const raw = pack(db, nextRevision);

  if (backend === "blob") {
    if (latest.raw) await writeBlob(BLOB_BACKUP_PATH, latest.raw);
    const again = await readFallbackStore();
    if (again.revision !== expectedRevision) throw new StoreConflictError();
    await writeBlob(BLOB_PATH, raw);
    return nextRevision;
  }

  await writeLocalFile(db, nextRevision, latest.raw);
  return nextRevision;
}

export async function localStoreMtime() {
  if (storeBackend() !== "file") return 0;
  return fileMtime(await resolveStoreFile());
}

export async function copyLocalBackup() {
  if (storeBackend() !== "file") return;
  const file = await resolveStoreFile();
  try {
    await copyFile(file, `${file}.bak`);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}
