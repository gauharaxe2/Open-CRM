export const CURRENCIES = ["PKR", "USD", "GBP", "AED"] as const;
export const PLAN_CATEGORIES = ["PERSONAL", "BUSINESS", "INDUSTRIAL"] as const;
export const PLAN_TIERS = [
  "PERSONAL_STARTER",
  "PERSONAL_PLUS",
  "PERSONAL_PRO",
  "BUSINESS_CORE",
  "BUSINESS_GROWTH",
  "BUSINESS_SCALE",
  "INDUSTRIAL_PRO",
  "INDUSTRIAL_ENTERPRISE",
  "INDUSTRIAL_ULTIMATE",
] as const;
export const PLAN_STATUSES = ["ACTIVE", "TRIAL", "PAST_DUE", "SUSPENDED"] as const;
export const ROLES = ["OWNER", "ADMIN", "MANAGER", "AGENT"] as const;
export const CONTACT_STATUSES = ["LEAD", "ACTIVE", "CUSTOMER", "LOST"] as const;
export const PRIORITIES = ["LOW", "MEDIUM", "HIGH"] as const;
export const TASK_STATUSES = ["OPEN", "DONE"] as const;
export const STAGE_KINDS = ["OPEN", "WON", "LOST"] as const;
export const LANGUAGES = ["en", "ur", "roman"] as const;
export const TONES = ["warm", "professional", "reminder", "closing"] as const;
export const FIELD_TYPES = ["text", "number"] as const;
export const INBOX_CHANNELS = ["whatsapp", "instagram", "messenger", "email", "webchat"] as const;
export const CONVERSATION_STATUSES = ["open", "pending", "resolved"] as const;
export const MESSAGE_DIRECTIONS = ["inbound", "outbound", "internal"] as const;
export const MESSAGE_KINDS = ["text", "note", "audio", "media", "system", "booking", "payment"] as const;
export const DELIVERY_STATUSES = ["queued", "sent", "delivered", "read", "failed"] as const;
export const KNOWLEDGE_KINDS = ["faq", "catalog", "pricing", "document", "url"] as const;
export const ASSIGN_MODES = ["round_robin", "least_busy"] as const;
export const AGENT_LANGUAGE_MODES = ["en", "ur", "roman", "auto"] as const;
export const QUALIFICATION_STEPS = ["need", "budget", "timeline", "qualified"] as const;
export const AUTOMATION_TRIGGERS = [
  "contact.created",
  "deal.stage_changed",
  "deal.won",
  "inbox.message_received",
  "whatsapp.message_received",
  "whatsapp.keyword",
  "whatsapp.lead_created",
  "quote.signed",
  "quote.paid",
  "lead.stale",
] as const;
export const AUTOMATION_ACTIONS = [
  "send_message",
  "send_template",
  "ai_reply",
  "move_stage",
  "assign_rep",
  "create_task",
  "add_tag",
  "add_note",
  "outbound_webhook",
] as const;
export const QUOTE_STATUSES = ["draft", "sent", "signed", "paid", "expired"] as const;
export const CONDITION_OPS = ["eq", "neq", "contains", "gt", "lt"] as const;

export type Currency = (typeof CURRENCIES)[number];
export type PlanCategory = (typeof PLAN_CATEGORIES)[number];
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
export type InboxChannel = (typeof INBOX_CHANNELS)[number];
export type ConversationStatus = (typeof CONVERSATION_STATUSES)[number];
export type MessageDirection = (typeof MESSAGE_DIRECTIONS)[number];
export type MessageKind = (typeof MESSAGE_KINDS)[number];
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];
export type KnowledgeKind = (typeof KNOWLEDGE_KINDS)[number];
export type AssignMode = (typeof ASSIGN_MODES)[number];
export type AgentLanguageMode = (typeof AGENT_LANGUAGE_MODES)[number];
export type QualificationStep = (typeof QUALIFICATION_STEPS)[number];
export type AutomationTrigger = (typeof AUTOMATION_TRIGGERS)[number];
export type AutomationActionType = (typeof AUTOMATION_ACTIONS)[number];
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];
export type ConditionOp = (typeof CONDITION_OPS)[number];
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
  googleSub: string | null;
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
  whatsappOptIn: boolean;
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
  metaName: string;
  metaLanguage: string;
  metaStatus: string;
  category: string;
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

export type InboxSettings = {
  id: string;
  workspaceId: string;
  autoAssign: boolean;
  assignMode: AssignMode;
  slaMinutes: number;
  lastAssigneeIndex: number;
  bookingUrl: string;
  paymentUrl: string;
  widgetGreeting: string;
  widgetColor: string;
  updatedAt: string;
};

export type ChannelConfig = {
  id: string;
  workspaceId: string;
  channel: InboxChannel;
  enabled: boolean;
  displayName: string;
  phoneNumberId: string;
  wabaId: string;
  businessPhone: string;
  accessToken: string;
  verifyToken: string;
  pageId: string;
  pageAccessToken: string;
  instagramAccountId: string;
  inboundAddress: string;
  updatedAt: string;
};

export type QualificationState = {
  need: string;
  budget: string;
  timeline: string;
  step: QualificationStep;
};

export type Conversation = {
  id: string;
  workspaceId: string;
  channel: InboxChannel;
  status: ConversationStatus;
  contactId: string;
  dealId: string | null;
  assigneeId: string | null;
  unread: boolean;
  lastMessageAt: string;
  lastInboundAt: string | null;
  lastOutboundAt: string | null;
  lastPreview: string;
  subject: string;
  externalThreadId: string;
  visitorId: string;
  aiPaused: boolean;
  qualification: QualificationState;
  createdAt: string;
  updatedAt: string;
};

export type InboxMessage = {
  id: string;
  workspaceId: string;
  conversationId: string;
  direction: MessageDirection;
  kind: MessageKind;
  body: string;
  authorId: string | null;
  authorName: string;
  mentions: string[];
  attachmentUrl: string | null;
  transcript: string | null;
  summary: string | null;
  externalId: string | null;
  deliveryStatus: DeliveryStatus | null;
  createdAt: string;
};

export type SavedReply = {
  id: string;
  workspaceId: string;
  title: string;
  body: string;
  createdAt: string;
};

export type AiAgent = {
  id: string;
  workspaceId: string;
  name: string;
  tone: string;
  languageMode: AgentLanguageMode;
  qualificationNeed: string;
  qualificationBudget: string;
  qualificationTimeline: string;
  handoffKeywords: string[];
  confidenceThreshold: number;
  enabled: boolean;
  autoUpdateCrm: boolean;
  createdAt: string;
  updatedAt: string;
};

export type KnowledgeItem = {
  id: string;
  workspaceId: string;
  kind: KnowledgeKind;
  title: string;
  body: string;
  sourceUrl: string;
  createdAt: string;
  updatedAt: string;
};

export type AiUsage = {
  id: string;
  workspaceId: string;
  month: string;
  messages: number;
};

export type PaymentLink = {
  id: string;
  workspaceId: string;
  conversationId: string | null;
  dealId: string | null;
  contactId: string | null;
  amount: number;
  currency: Currency;
  note: string;
  url: string;
  createdAt: string;
};

export type AutomationCondition = {
  field: string;
  op: ConditionOp;
  value: string;
};

export type AutomationAction = {
  type: AutomationActionType;
  config: Record<string, string>;
};

export type Automation = {
  id: string;
  workspaceId: string;
  name: string;
  enabled: boolean;
  trigger: AutomationTrigger;
  staleHours: number;
  conditions: AutomationCondition[];
  actions: AutomationAction[];
  templateKey: string;
  createdAt: string;
  updatedAt: string;
};

export type AutomationRun = {
  id: string;
  workspaceId: string;
  automationId: string;
  trigger: AutomationTrigger;
  status: "ok" | "skipped" | "error";
  log: string[];
  createdAt: string;
};

export type WorkspaceApiKey = {
  id: string;
  workspaceId: string;
  name: string;
  prefix: string;
  keyHash: string;
  createdAt: string;
  lastUsedAt: string | null;
};

export type OutboundWebhook = {
  id: string;
  workspaceId: string;
  url: string;
  secret: string;
  enabled: boolean;
  createdAt: string;
};

export type WebhookDelivery = {
  id: string;
  workspaceId: string;
  webhookId: string;
  event: string;
  status: "ok" | "error";
  responseCode: number;
  detail: string;
  createdAt: string;
};

export type QuoteLine = {
  description: string;
  qty: number;
  unitPrice: number;
};

export type Quote = {
  id: string;
  workspaceId: string;
  token: string;
  dealId: string | null;
  contactId: string | null;
  title: string;
  currency: Currency;
  lineItems: QuoteLine[];
  taxPercent: number;
  discountAmount: number;
  validityDate: string;
  scopeSummary: string;
  status: QuoteStatus;
  signerName: string;
  signatureData: string;
  signedAt: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CoachSettings = {
  id: string;
  workspaceId: string;
  staleHours: number;
  updatedAt: string;
};

export type WhatsAppBroadcast = {
  id: string;
  workspaceId: string;
  name: string;
  tag: string;
  templateId: string;
  body: string;
  status: "draft" | "sent" | "partial" | "failed";
  sent: number;
  skipped: number;
  failed: number;
  createdAt: string;
};

export type GrowthSettings = {
  id: string;
  workspaceId: string;
  metaPixelId: string;
  metaAccessToken: string;
  googleCustomerId: string;
  googleConversionAction: string;
  googleAccessToken: string;
  reviewUrl: string;
  reviewMessage: string;
  missedCallText: string;
  voiceNumber: string;
  whiteLabelName: string;
  whiteLabelHidePoweredBy: boolean;
  updatedAt: string;
};

export type AdEvent = {
  id: string;
  workspaceId: string;
  provider: "meta" | "google";
  eventName: string;
  contactId: string | null;
  dealId: string | null;
  value: number;
  currency: string;
  status: "queued" | "sent" | "failed" | "not_connected";
  detail: string;
  createdAt: string;
};

export type CallLog = {
  id: string;
  workspaceId: string;
  contactId: string | null;
  fromNumber: string;
  status: "missed" | "answered" | "texted";
  note: string;
  createdAt: string;
};

export type MeetingNote = {
  id: string;
  workspaceId: string;
  contactId: string | null;
  title: string;
  transcript: string;
  summary: string;
  actionItems: string;
  createdAt: string;
};

export type ReviewRequest = {
  id: string;
  workspaceId: string;
  contactId: string;
  status: "queued" | "sent" | "not_connected";
  body: string;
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
  inboxSettings: InboxSettings[];
  channelConfigs: ChannelConfig[];
  conversations: Conversation[];
  inboxMessages: InboxMessage[];
  savedReplies: SavedReply[];
  aiAgents: AiAgent[];
  knowledgeItems: KnowledgeItem[];
  aiUsage: AiUsage[];
  paymentLinks: PaymentLink[];
  automations: Automation[];
  automationRuns: AutomationRun[];
  apiKeys: WorkspaceApiKey[];
  outboundWebhooks: OutboundWebhook[];
  webhookDeliveries: WebhookDelivery[];
  quotes: Quote[];
  coachSettings: CoachSettings[];
  broadcasts: WhatsAppBroadcast[];
  growthSettings: GrowthSettings[];
  adEvents: AdEvent[];
  callLogs: CallLog[];
  meetingNotes: MeetingNote[];
  reviewRequests: ReviewRequest[];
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
