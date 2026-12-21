import type { PaymentMethod, PlanStatus, PlanTier, Workspace } from "./types";

export const TRIAL_DAYS = 7;

export const PLANS: Record<
  PlanTier,
  { name: string; priceUsd: number; fit: string }
> = {
  PERSONAL: {
    name: "Personal Workspace",
    priceUsd: 25,
    fit: "One person running their own pipeline, contacts, and follow-up.",
  },
  BUSINESS: {
    name: "Business Workspace",
    priceUsd: 50,
    fit: "A team sharing contacts, deals, tasks, and WhatsApp follow-up.",
  },
  INDUSTRIAL: {
    name: "Industrial Workspace",
    priceUsd: 100,
    fit: "A larger operation that needs the full workspace for every desk.",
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

export function paidThrough(workspace: Pick<Workspace, "paidUntil" | "subscriptionStatus">, now = Date.now()) {
  if (workspace.subscriptionStatus !== "active" || !workspace.paidUntil) return false;
  return Date.parse(workspace.paidUntil) > now;
}

export function effectiveStatus(
  workspace: Pick<Workspace, "planStatus" | "trialEndsAt" | "paidUntil" | "subscriptionStatus">,
): PlanStatus {
  if (workspace.planStatus === "SUSPENDED") return "SUSPENDED";
  if (paidThrough(workspace)) return "ACTIVE";
  if (trialOpen(workspace)) return "TRIAL";
  return "PAST_DUE";
}

export function billingBlocked(
  workspace: Pick<Workspace, "planStatus" | "trialEndsAt" | "paidUntil" | "subscriptionStatus">,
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
