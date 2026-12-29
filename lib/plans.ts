import type { PaymentMethod, PlanCategory, PlanStatus, PlanTier, Workspace } from "./types";
import { PLAN_TIERS } from "./types";

export const TRIAL_DAYS = 7;
export const UNLIMITED = 1_000_000;

export type PlanLimits = {
  seats: number;
  contacts: number;
  activeDeals: number;
  customFields: number;
  whatsappTemplates: number;
  aiAgents: number;
  knowledgeItems: number;
  aiMessagesMonthly: number;
  savedReplies: number;
  automations: number;
  quotes: number;
};

export type PlanFeatureStatus = "included" | "rolling";

export type PlanMatrixItem = {
  label: string;
  status: PlanFeatureStatus;
};

export type PlanFeatures = {
  inboxChannels: ("whatsapp" | "instagram" | "messenger" | "email" | "webchat")[];
  aiCopilot: boolean;
  aiAgent: boolean;
  voiceNotes: boolean;
  omnichannel: boolean;
  savedReplies: boolean;
  paymentLinks: boolean;
  booking: boolean;
  assignment: boolean;
  followUpRules: boolean;
  quotes: boolean;
  automations: boolean;
  dealCoach: boolean;
  eSign: boolean;
  instantPay: boolean;
  outboundWebhooks: boolean;
  apiKeys: boolean;
  whatsappBroadcasts: boolean;
  adsAttribution: boolean;
  reviews: boolean;
  notetaker: boolean;
  voiceReceptionist: boolean;
  whiteLabel: boolean;
};

export type PlanDefinition = {
  id: PlanTier;
  category: PlanCategory;
  name: string;
  shortName: string;
  priceUsd: number;
  fit: string;
  recommended: boolean;
  limits: PlanLimits;
  features: PlanFeatures;
  highlights: string[];
  matrix: PlanMatrixItem[];
};

const EMAIL_CHAT: PlanFeatures["inboxChannels"] = ["email", "webchat"];
const ALL_CHANNELS: PlanFeatures["inboxChannels"] = ["whatsapp", "instagram", "messenger", "email", "webchat"];

function matrix(included: string[], rolling: string[] = []): PlanMatrixItem[] {
  return [
    ...included.map((label) => ({ label, status: "included" as const })),
    ...rolling.map((label) => ({ label, status: "rolling" as const })),
  ];
}

export const PLANS: Record<PlanTier, PlanDefinition> = {
  PERSONAL_STARTER: {
    id: "PERSONAL_STARTER",
    category: "PERSONAL",
    name: "Personal Starter",
    shortName: "Starter",
    priceUsd: 20,
    fit: "Solo operators who need a pipeline, contacts, website chat, and email follow-up.",
    recommended: false,
    limits: { seats: 1, contacts: 500, activeDeals: 50, customFields: 5, whatsappTemplates: 8, aiAgents: 0, knowledgeItems: 0, aiMessagesMonthly: 0, savedReplies: 0, automations: 0, quotes: 0 },
    features: { inboxChannels: EMAIL_CHAT, aiCopilot: false, aiAgent: false, voiceNotes: false, omnichannel: false, savedReplies: false, paymentLinks: false, booking: false, assignment: false, followUpRules: false, quotes: false, automations: false, dealCoach: false, eSign: false, instantPay: false, outboundWebhooks: false, apiKeys: false, whatsappBroadcasts: false, adsAttribution: false, reviews: false, notetaker: false, voiceReceptionist: false, whiteLabel: false },
    highlights: ["Core CRM", "Website chat widget and email inbox", "Manual WhatsApp drafter"],
    matrix: matrix(["Core CRM", "Web chat widget", "Email inbox", "Manual WhatsApp drafter"]),
  },
  PERSONAL_PLUS: {
    id: "PERSONAL_PLUS",
    category: "PERSONAL",
    name: "Personal Plus",
    shortName: "Plus",
    priceUsd: 35,
    fit: "Freelancers who want AI reply help, saved replies, and cleaner lead capture.",
    recommended: true,
    limits: { seats: 2, contacts: 1500, activeDeals: 150, customFields: 10, whatsappTemplates: 15, aiAgents: 0, knowledgeItems: 0, aiMessagesMonthly: 200, savedReplies: 15, automations: 3, quotes: 0 },
    features: { inboxChannels: EMAIL_CHAT, aiCopilot: true, aiAgent: false, voiceNotes: false, omnichannel: false, savedReplies: true, paymentLinks: false, booking: false, assignment: true, followUpRules: true, quotes: false, automations: false, dealCoach: false, eSign: false, instantPay: false, outboundWebhooks: false, apiKeys: false, whatsappBroadcasts: false, adsAttribution: false, reviews: false, notetaker: false, voiceReceptionist: false, whiteLabel: false },
    highlights: ["Everything in Starter", "AI reply copilot suggestions", "Saved replies"],
    matrix: matrix(
      ["Core CRM", "Web chat widget", "Email inbox", "Manual WhatsApp drafter", "AI reply copilot", "Saved replies", "Basic follow-up rules"],
      ["UTM lead capture"],
    ),
  },
  PERSONAL_PRO: {
    id: "PERSONAL_PRO",
    category: "PERSONAL",
    name: "Personal Pro",
    shortName: "Pro",
    priceUsd: 50,
    fit: "A small desk that wants one AI sales agent, qualification, and payment links.",
    recommended: false,
    limits: { seats: 3, contacts: 3000, activeDeals: 300, customFields: 15, whatsappTemplates: 25, aiAgents: 1, knowledgeItems: 25, aiMessagesMonthly: 800, savedReplies: 25, automations: 3, quotes: 40 },
    features: { inboxChannels: EMAIL_CHAT, aiCopilot: true, aiAgent: true, voiceNotes: false, omnichannel: false, savedReplies: true, paymentLinks: true, booking: false, assignment: true, followUpRules: true, quotes: true, automations: false, dealCoach: false, eSign: false, instantPay: false, outboundWebhooks: false, apiKeys: false, whatsappBroadcasts: false, adsAttribution: false, reviews: false, notetaker: false, voiceReceptionist: false, whiteLabel: false },
    highlights: ["Everything in Plus", "1 AI sales agent with knowledge base and qualification", "One-click quotes and payment links"],
    matrix: matrix(
      ["Core CRM", "Web chat and email inbox", "AI reply copilot", "Saved replies", "1 AI sales agent", "Knowledge base and qualification", "Payment links", "One-click quotes"],
      [],
    ),
  },
  BUSINESS_CORE: {
    id: "BUSINESS_CORE",
    category: "BUSINESS",
    name: "Business Core",
    shortName: "Core",
    priceUsd: 75,
    fit: "A growing team sharing one omnichannel inbox and a 24/7 AI agent.",
    recommended: false,
    limits: { seats: 6, contacts: 6000, activeDeals: 600, customFields: 20, whatsappTemplates: 40, aiAgents: 1, knowledgeItems: 50, aiMessagesMonthly: 2000, savedReplies: 40, automations: 5, quotes: 80 },
    features: { inboxChannels: ALL_CHANNELS, aiCopilot: true, aiAgent: true, voiceNotes: false, omnichannel: true, savedReplies: true, paymentLinks: true, booking: true, assignment: true, followUpRules: true, quotes: true, automations: false, dealCoach: false, eSign: false, instantPay: false, outboundWebhooks: false, apiKeys: false, whatsappBroadcasts: true, adsAttribution: false, reviews: false, notetaker: false, voiceReceptionist: false, whiteLabel: false },
    highlights: ["Full omnichannel inbox", "Round-robin assignment, SLA alerts, internal notes", "1 AI sales agent with calendar booking"],
    matrix: matrix([
      "Full omnichannel inbox",
      "WhatsApp Cloud API, Instagram, Messenger, email, web chat",
      "Round-robin assignment",
      "SLA alerts",
      "Internal notes",
      "1 AI sales agent",
      "Calendar booking links",
      "WhatsApp broadcasts",
    ]),
  },
  BUSINESS_GROWTH: {
    id: "BUSINESS_GROWTH",
    category: "BUSINESS",
    name: "Business Growth",
    shortName: "Growth",
    priceUsd: 100,
    fit: "Teams that need a second AI agent and room to automate follow-up.",
    recommended: true,
    limits: { seats: 12, contacts: 15000, activeDeals: 1500, customFields: 30, whatsappTemplates: 60, aiAgents: 2, knowledgeItems: 80, aiMessagesMonthly: 4000, savedReplies: 60, automations: 20, quotes: 150 },
    features: { inboxChannels: ALL_CHANNELS, aiCopilot: true, aiAgent: true, voiceNotes: false, omnichannel: true, savedReplies: true, paymentLinks: true, booking: true, assignment: true, followUpRules: true, quotes: true, automations: true, dealCoach: true, eSign: false, instantPay: false, outboundWebhooks: false, apiKeys: true, whatsappBroadcasts: true, adsAttribution: false, reviews: false, notetaker: false, voiceReceptionist: false, whiteLabel: false },
    highlights: ["Everything in Core", "2 AI agents", "Visual automations and AI deal coach"],
    matrix: matrix(
      ["Full omnichannel inbox", "2 AI agents", "Calendar booking", "Payment links", "Visual business automations", "Industry starter flows", "AI deal coach and stale-lead radar", "WhatsApp broadcasts"],
      ["Meta Lead Ads sync"],
    ),
  },
  BUSINESS_SCALE: {
    id: "BUSINESS_SCALE",
    category: "BUSINESS",
    name: "Business Scale",
    shortName: "Scale",
    priceUsd: 125,
    fit: "High-touch teams that need voice-note transcription and a third AI agent.",
    recommended: false,
    limits: { seats: 20, contacts: 30000, activeDeals: 3000, customFields: 40, whatsappTemplates: 80, aiAgents: 3, knowledgeItems: 120, aiMessagesMonthly: 8000, savedReplies: 80, automations: 40, quotes: 300 },
    features: { inboxChannels: ALL_CHANNELS, aiCopilot: true, aiAgent: true, voiceNotes: true, omnichannel: true, savedReplies: true, paymentLinks: true, booking: true, assignment: true, followUpRules: true, quotes: true, automations: true, dealCoach: true, eSign: true, instantPay: true, outboundWebhooks: true, apiKeys: true, whatsappBroadcasts: true, adsAttribution: false, reviews: true, notetaker: false, voiceReceptionist: false, whiteLabel: false },
    highlights: ["Everything in Growth", "3 AI agents", "E-sign quotes, instant pay, and outbound webhooks"],
    matrix: matrix(
      ["Full omnichannel inbox", "3 AI agents", "WhatsApp voice-note transcription", "Calendar booking", "Payment links", "Visual business automations", "AI deal coach", "E-sign quotes and instant pay", "Outbound webhooks", "Google reviews engine"],
      [],
    ),
  },
  INDUSTRIAL_PRO: {
    id: "INDUSTRIAL_PRO",
    category: "INDUSTRIAL",
    name: "Industrial Pro",
    shortName: "Pro",
    priceUsd: 150,
    fit: "High-volume desks that need five AI agents and larger caps.",
    recommended: false,
    limits: { seats: 35, contacts: 60000, activeDeals: 6000, customFields: 60, whatsappTemplates: 120, aiAgents: 5, knowledgeItems: 200, aiMessagesMonthly: 15000, savedReplies: 120, automations: 80, quotes: 600 },
    features: { inboxChannels: ALL_CHANNELS, aiCopilot: true, aiAgent: true, voiceNotes: true, omnichannel: true, savedReplies: true, paymentLinks: true, booking: true, assignment: true, followUpRules: true, quotes: true, automations: true, dealCoach: true, eSign: true, instantPay: true, outboundWebhooks: true, apiKeys: true, whatsappBroadcasts: true, adsAttribution: true, reviews: true, notetaker: true, voiceReceptionist: false, whiteLabel: false },
    highlights: ["Everything in Business Scale", "5 AI agents", "Voice-note transcription"],
    matrix: matrix(
      ["Full omnichannel inbox", "5 AI agents", "Voice-note transcription", "Automations, quotes, e-sign, and webhooks", "Ads management and Meta CAPI / Google offline conversions", "AI call and meeting notetaker"],
      ["Custom audience sync"],
    ),
  },
  INDUSTRIAL_ENTERPRISE: {
    id: "INDUSTRIAL_ENTERPRISE",
    category: "INDUSTRIAL",
    name: "Industrial Enterprise",
    shortName: "Enterprise",
    priceUsd: 185,
    fit: "Larger operations that need ten AI agents and room for every desk.",
    recommended: true,
    limits: { seats: 60, contacts: 120000, activeDeals: 12000, customFields: 80, whatsappTemplates: 200, aiAgents: 10, knowledgeItems: 400, aiMessagesMonthly: 30000, savedReplies: 200, automations: 150, quotes: 1200 },
    features: { inboxChannels: ALL_CHANNELS, aiCopilot: true, aiAgent: true, voiceNotes: true, omnichannel: true, savedReplies: true, paymentLinks: true, booking: true, assignment: true, followUpRules: true, quotes: true, automations: true, dealCoach: true, eSign: true, instantPay: true, outboundWebhooks: true, apiKeys: true, whatsappBroadcasts: true, adsAttribution: true, reviews: true, notetaker: true, voiceReceptionist: true, whiteLabel: false },
    highlights: ["Everything in Industrial Pro", "10 AI agents", "Higher monthly AI allowance"],
    matrix: matrix(
      ["Full omnichannel inbox", "10 AI agents", "Voice-note transcription", "Automations, quotes, e-sign, and webhooks", "AI voice receptionist and missed-call text-back"],
      ["Priority webhooks and API", "Custom SLA and analytics"],
    ),
  },
  INDUSTRIAL_ULTIMATE: {
    id: "INDUSTRIAL_ULTIMATE",
    category: "INDUSTRIAL",
    name: "Industrial Ultimate",
    shortName: "Ultimate",
    priceUsd: 230,
    fit: "Teams that want unlimited workspace capacity and every AI CRM SPACE feature.",
    recommended: false,
    limits: {
      seats: UNLIMITED,
      contacts: UNLIMITED,
      activeDeals: UNLIMITED,
      customFields: UNLIMITED,
      whatsappTemplates: UNLIMITED,
      aiAgents: UNLIMITED,
      knowledgeItems: UNLIMITED,
      aiMessagesMonthly: UNLIMITED,
      savedReplies: UNLIMITED,
      automations: UNLIMITED,
      quotes: UNLIMITED,
    },
    features: { inboxChannels: ALL_CHANNELS, aiCopilot: true, aiAgent: true, voiceNotes: true, omnichannel: true, savedReplies: true, paymentLinks: true, booking: true, assignment: true, followUpRules: true, quotes: true, automations: true, dealCoach: true, eSign: true, instantPay: true, outboundWebhooks: true, apiKeys: true, whatsappBroadcasts: true, adsAttribution: true, reviews: true, notetaker: true, voiceReceptionist: true, whiteLabel: true },
    highlights: ["Unlimited seats, contacts, deals, fields, and templates", "Unlimited AI agents", "Full access to every feature"],
    matrix: matrix(
      ["Full omnichannel inbox", "Unlimited AI agents", "Voice-note transcription", "Every Phase 2A and 2B feature", "White-label branding"],
      ["Custom domain", "Client sub-accounts"],
    ),
  },
};

export const PLAN_CATEGORY_META: Record<PlanCategory, { label: string; blurb: string }> = {
  PERSONAL: { label: "Personal", blurb: "Solo and freelancers" },
  BUSINESS: { label: "Business", blurb: "Growing teams" },
  INDUSTRIAL: { label: "Industrial", blurb: "High-volume teams" },
};

const LEGACY_TIERS: Record<string, PlanTier> = {
  PERSONAL: "PERSONAL_STARTER",
  BUSINESS: "BUSINESS_CORE",
  INDUSTRIAL: "INDUSTRIAL_PRO",
  STARTER: "PERSONAL_STARTER",
  GROWTH: "BUSINESS_CORE",
  ENTERPRISE: "INDUSTRIAL_PRO",
  "personal": "PERSONAL_STARTER",
  "business": "BUSINESS_CORE",
  "industrial": "INDUSTRIAL_PRO",
  "personal-starter": "PERSONAL_STARTER",
  "personal-plus": "PERSONAL_PLUS",
  "personal-pro": "PERSONAL_PRO",
  "business-core": "BUSINESS_CORE",
  "business-growth": "BUSINESS_GROWTH",
  "business-scale": "BUSINESS_SCALE",
  "industrial-pro": "INDUSTRIAL_PRO",
  "industrial-enterprise": "INDUSTRIAL_ENTERPRISE",
  "industrial-ultimate": "INDUSTRIAL_ULTIMATE",
};

export function isPlanTier(value: string): value is PlanTier {
  return (PLAN_TIERS as readonly string[]).includes(value);
}

export function coerceTier(value: string): PlanTier | null {
  const raw = value.trim();
  if (!raw) return null;
  if (isPlanTier(raw)) return raw;
  const upper = raw.toUpperCase().replaceAll("-", "_");
  if (isPlanTier(upper)) return upper;
  return LEGACY_TIERS[raw] ?? LEGACY_TIERS[raw.toLowerCase()] ?? LEGACY_TIERS[upper] ?? null;
}

export function normalizeTier(value: string): PlanTier {
  return coerceTier(value) ?? "PERSONAL_STARTER";
}

export function plansInCategory(category: PlanCategory) {
  return PLAN_TIERS.filter((tier) => PLANS[tier].category === category);
}

export function isUnlimited(limit: number) {
  return limit >= UNLIMITED;
}

export function formatLimit(limit: number) {
  return isUnlimited(limit) ? "Unlimited" : limit.toLocaleString();
}

export function trialEndsAt(createdAt: string) {
  const start = Date.parse(createdAt);
  const base = Number.isFinite(start) ? start : Date.now();
  return new Date(base + TRIAL_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

export function trialOpen(workspace: Pick<Workspace, "trialEndsAt">, now = Date.now()) {
  return Date.parse(workspace.trialEndsAt) > now;
}

export function paidThrough(
  workspace: Pick<Workspace, "paidUntil" | "subscriptionStatus" | "cancelAtPeriodEnd">,
  now = Date.now(),
) {
  if (!workspace.paidUntil || Date.parse(workspace.paidUntil) <= now) return false;
  if (workspace.subscriptionStatus === "active") return true;
  if (workspace.cancelAtPeriodEnd) return true;
  return workspace.subscriptionStatus === "canceled" || workspace.subscriptionStatus === "cancelled";
}

export function effectiveStatus(
  workspace: Pick<Workspace, "planStatus" | "trialEndsAt" | "paidUntil" | "subscriptionStatus" | "cancelAtPeriodEnd">,
): PlanStatus {
  if (workspace.planStatus === "SUSPENDED") return "SUSPENDED";
  if (paidThrough(workspace)) return "ACTIVE";
  if (trialOpen(workspace)) return "TRIAL";
  return "PAST_DUE";
}

export function billingBlocked(
  workspace: Pick<Workspace, "planStatus" | "trialEndsAt" | "paidUntil" | "subscriptionStatus" | "cancelAtPeriodEnd">,
) {
  return effectiveStatus(workspace) === "PAST_DUE";
}

export function publicPaymentMethod(method: PaymentMethod | null) {
  if (!method) return null;
  return {
    brand: method.brand,
    last4: method.last4,
    expMonth: method.expMonth,
    expYear: method.expYear,
    name: method.name,
  };
}

export function nextPaidTier(tier: PlanTier): PlanTier | null {
  const index = PLAN_TIERS.indexOf(tier);
  return PLAN_TIERS[index + 1] ?? null;
}

export function limitLabel(resource: keyof PlanLimits) {
  if (resource === "seats") return "team seats";
  if (resource === "contacts") return "contacts";
  if (resource === "activeDeals") return "active deals";
  if (resource === "customFields") return "custom fields";
  if (resource === "whatsappTemplates") return "WhatsApp templates";
  if (resource === "aiAgents") return "AI agents";
  if (resource === "knowledgeItems") return "knowledge base items";
  if (resource === "aiMessagesMonthly") return "AI messages this month";
  if (resource === "savedReplies") return "saved replies";
  if (resource === "automations") return "automations";
  return "quotes";
}

export function planAllowsChannel(tier: PlanTier, channel: PlanFeatures["inboxChannels"][number]) {
  return PLANS[tier].features.inboxChannels.includes(channel);
}
