export const CURRENCIES = ["PKR", "USD", "GBP", "AED"] as const;
export const PLAN_TIERS = ["PERSONAL", "BUSINESS", "INDUSTRIAL"] as const;
export const PLAN_STATUSES = ["ACTIVE", "TRIAL", "PAST_DUE", "SUSPENDED"] as const;
export const ROLES = ["OWNER", "ADMIN", "MANAGER", "AGENT"] as const;
export const CONTACT_STATUSES = ["LEAD", "ACTIVE", "CUSTOMER", "LOST"] as const;
export const PRIORITIES = ["LOW", "MEDIUM", "HIGH"] as const;
export const TASK_STATUSES = ["OPEN", "DONE"] as const;
export const STAGE_KINDS = ["OPEN", "WON", "LOST"] as const;
export const LANGUAGES = ["en", "ur", "roman"] as const;
export const TONES = ["warm", "professional", "reminder", "closing"] as const;
export const FIELD_TYPES = ["text", "number"] as const;

export type Currency = (typeof CURRENCIES)[number];
export type PlanTier = (typeof PLAN_TIERS)[number];
export type PlanStatus = (typeof PLAN_STATUSES)[number];
export type Role = (typeof ROLES)[number];
export type ContactStatus = (typeof CONTACT_STATUSES)[number];
export type Priority = (typeof PRIORITIES)[number];
export type TaskStatus = (typeof TASK_STATUSES)[number];
export type StageKind = (typeof STAGE_KINDS)[number];
export type TemplateLanguage = (typeof LANGUAGES)[number];
export type DraftTone = (typeof TONES)[number];
export type FieldType = (typeof FIELD_TYPES)[number];
export type IndustryTemplate =
  | "REAL_ESTATE"
  | "MEDICAL"
  | "AGENCY"
  | "RETAIL"
  | "EDUCATION"
  | "GENERAL";

export type User = {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  isSuperAdmin: boolean;
  createdAt: string;
};

export type PaymentMethod = {
  brand: string;
  last4: string;
  expMonth: number;
  expYear: number;
  name: string;
};

export type Workspace = {
  id: string;
  slug: string;
  name: string;
  industryTemplate: IndustryTemplate;
  currency: Currency;
  timezone: string;
  planTier: PlanTier;
  planStatus: PlanStatus;
  trialEndsAt: string;
  paymentMethod: PaymentMethod | null;
  paidUntil: string | null;
  safepayReference: string | null;
  safepaySubscriptionId: string | null;
  subscriptionStatus: string | null;
  cancelAtPeriodEnd: boolean;
  cancelledAt: string | null;
  pendingPlanTier: PlanTier | null;
  createdAt: string;
};

export type Membership = {
  id: string;
  workspaceId: string;
  userId: string;
  role: Role;
  createdAt: string;
};

export type Invite = {
  id: string;
  workspaceId: string;
  email: string;
  role: Role;
  token: string;
  expiresAt: string;
  acceptedAt: string | null;
  createdAt: string;
};

export type Stage = {
  id: string;
  workspaceId: string;
  name: string;
  kind: StageKind;
  color: string;
  order: number;
};

export type CustomField = {
  id: string;
  workspaceId: string;
  key: string;
  label: string;
  type: FieldType;
  order: number;
};

export type Contact = {
  id: string;
  workspaceId: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  status: ContactStatus;
  source: string;
  tags: string[];
  assigneeId: string | null;
  custom: Record<string, string>;
  createdAt: string;
  updatedAt: string;
};

export type Note = {
  id: string;
  workspaceId: string;
  contactId: string;
  authorId: string;
  body: string;
  createdAt: string;
};

export type Deal = {
  id: string;
  workspaceId: string;
  title: string;
  contactId: string;
  stageId: string;
  amount: number;
  assigneeId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Task = {
  id: string;
  workspaceId: string;
  title: string;
  details: string;
  dueAt: string;
  priority: Priority;
  status: TaskStatus;
  contactId: string | null;
  dealId: string | null;
  assigneeId: string | null;
  createdAt: string;
};

export type WhatsTemplate = {
  id: string;
  workspaceId: string;
  name: string;
  body: string;
  language: TemplateLanguage;
  createdAt: string;
};

export type Activity = {
  id: string;
  workspaceId: string;
  message: string;
  createdAt: string;
};

export type PasswordReset = {
  id: string;
  userId: string;
  email: string;
  tokenHash: string;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
  createdBy: "self" | "admin";
};

export type BillingEvent = {
  id: string;
  workspaceId: string | null;
  eventToken: string | null;
  type: string;
  status: string;
  amountUsd: number | null;
  currency: string;
  reference: string | null;
  subscriptionId: string | null;
  transactionId: string | null;
  planTier: PlanTier | null;
  createdAt: string;
};

export type Database = {
  users: User[];
  workspaces: Workspace[];
  memberships: Membership[];
  invites: Invite[];
  stages: Stage[];
  fields: CustomField[];
  contacts: Contact[];
  notes: Note[];
  deals: Deal[];
  tasks: Task[];
  templates: WhatsTemplate[];
  activities: Activity[];
  passwordResets: PasswordReset[];
  billingEvents: BillingEvent[];
  safepayPlans: Partial<Record<PlanTier, string>>;
  safepayEvents: string[];
};

export type PublicUser = {
  id: string;
  email: string;
  name: string;
  isSuperAdmin: boolean;
};

export type ClientSession = {
  user: PublicUser;
  workspace: null | {
    id: string;
    slug: string;
    name: string;
    industryTemplate: IndustryTemplate;
    industryLabel: string;
    currency: Currency;
    timezone: string;
    planTier: PlanTier;
    planStatus: PlanStatus;
    trialEndsAt: string;
    paymentMethod: PaymentMethod | null;
    paidUntil: string | null;
    subscriptionStatus: string | null;
  };
  role: Role | null;
};

export function isOneOf<T extends string>(list: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (list as readonly string[]).includes(value);
}
