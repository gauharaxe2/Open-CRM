import type { PaymentMethod, PlanStatus, PlanTier, Workspace } from "./types";

export const TRIAL_DAYS = 7;

export type PlanLimits = {
  seats: number;
  contacts: number;
  activeDeals: number;
  customFields: number;
  whatsappTemplates: number;
};

export const PLANS: Record<
  PlanTier,
  { name: string; priceUsd: number; fit: string; limits: PlanLimits }
> = {
  PERSONAL: {
    name: "Personal Workspace",
    priceUsd: 25,
    fit: "One person running their own pipeline, contacts, and follow-up.",
    limits: { seats: 1, contacts: 500, activeDeals: 50, customFields: 5, whatsappTemplates: 8 },
  },
  BUSINESS: {
    name: "Business Workspace",
    priceUsd: 50,
    fit: "A team sharing contacts, deals, tasks, and WhatsApp follow-up.",
    limits: { seats: 8, contacts: 5000, activeDeals: 500, customFields: 20, whatsappTemplates: 30 },
  },
  INDUSTRIAL: {
    name: "Industrial Workspace",
    priceUsd: 100,
    fit: "A larger operation that needs the full workspace for every desk.",
    limits: { seats: 25, contacts: 25000, activeDeals: 2500, customFields: 50, whatsappTemplates: 100 },
  },
};

const LEGACY_TIERS: Record<string, PlanTier> = {
  STARTER: "PERSONAL",
  GROWTH: "BUSINESS",
  ENTERPRISE: "INDUSTRIAL",
};

export function normalizeTier(value: string): PlanTier {
  if (value === "PERSONAL" || value === "BUSINESS" || value === "INDUSTRIAL") return value;
  return LEGACY_TIERS[value] ?? "PERSONAL";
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
  if (tier === "PERSONAL") return "BUSINESS";
  if (tier === "BUSINESS") return "INDUSTRIAL";
  return null;
}

export function limitLabel(resource: keyof PlanLimits) {
  if (resource === "seats") return "team seats";
  if (resource === "contacts") return "contacts";
  if (resource === "activeDeals") return "active deals";
  if (resource === "customFields") return "custom fields";
  return "WhatsApp templates";
}
