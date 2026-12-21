import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";

const DEFAULT_PROJECT_ID = "open-crm-axe";
const DEFAULT_DATABASE_ID = "opencrm";

type ServiceAccount = {
  projectId: string;
  clientEmail: string;
  privateKey: string;
};

function parseServiceAccountJson(): ServiceAccount | null {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as {
      project_id?: string;
      client_email?: string;
      private_key?: string;
      projectId?: string;
      clientEmail?: string;
      privateKey?: string;
    };
    const projectId = parsed.project_id || parsed.projectId || "";
    const clientEmail = parsed.client_email || parsed.clientEmail || "";
    const privateKey = (parsed.private_key || parsed.privateKey || "").replace(/\\n/g, "\n");
    if (!projectId || !clientEmail || !privateKey) {
      throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is missing project_id, client_email, or private_key");
    }
    return { projectId, clientEmail, privateKey };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("FIREBASE_SERVICE_ACCOUNT_JSON")) throw error;
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON");
  }
}

function parseSplitCredentials(): ServiceAccount | null {
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim() || "";
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim() || "";
  const privateKey = (process.env.FIREBASE_PRIVATE_KEY || "").replace(/\\n/g, "\n").trim();
  if (!projectId && !clientEmail && !privateKey) return null;
  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      "Firebase Admin needs FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY together, or FIREBASE_SERVICE_ACCOUNT_JSON.",
    );
  }
  return { projectId, clientEmail, privateKey };
}

export function firebaseConfigured() {
  try {
    return Boolean(parseServiceAccountJson() || parseSplitCredentials());
  } catch {
    return false;
  }
}

function credentials(): ServiceAccount {
  const fromJson = parseServiceAccountJson();
  if (fromJson) return fromJson;
  const split = parseSplitCredentials();
  if (split) return split;
  throw new Error("Firebase Admin credentials are not configured");
}

let app: App | null = null;
let firestore: Firestore | null = null;

export function getAdminApp() {
  if (app) return app;
  const account = credentials();
  app =
    getApps()[0] ??
    initializeApp({
      credential: cert({
        projectId: account.projectId,
        clientEmail: account.clientEmail,
        privateKey: account.privateKey,
      }),
      projectId: account.projectId || DEFAULT_PROJECT_ID,
    });
  return app;
}

export function getAdminFirestore() {
  if (firestore) return firestore;
  const databaseId = process.env.FIRESTORE_DATABASE_ID?.trim() || DEFAULT_DATABASE_ID;
  firestore = getFirestore(getAdminApp(), databaseId);
  firestore.settings({ ignoreUndefinedProperties: true });
  return firestore;
}

export function firebaseProjectId() {
  return process.env.FIREBASE_PROJECT_ID?.trim() || DEFAULT_PROJECT_ID;
}

export function firestoreDatabaseId() {
  return process.env.FIRESTORE_DATABASE_ID?.trim() || DEFAULT_DATABASE_ID;
}
