import { createHmac, timingSafeEqual } from "crypto";
import { PLANS } from "./plans";
import type { PlanTier } from "./types";

export type SafepayEvent = {
  token?: string;
  type?: string;
  data?: {
    id?: string;
    plan_id?: string;
    reference?: string;
    status?: string;
    transaction_id?: string;
    amount?: number | string;
    currency?: string;
    cancel_at_period_end?: boolean;
    current_period_end_date?: { seconds?: number };
  };
};

function envName() {
  return process.env.SAFEPAY_ENV === "production" ? "production" : "sandbox";
}

export function safepayConfigured() {
  return Boolean(process.env.SAFEPAY_SECRET_KEY && process.env.SAFEPAY_WEBHOOK_SECRET);
}

export function safepayWebhookConfigured() {
  return Boolean(process.env.SAFEPAY_WEBHOOK_SECRET);
}

export function safepaySetupError() {
  if (!process.env.SAFEPAY_SECRET_KEY) return "Safepay is not configured yet. Add the Safepay secret key before clients can pay.";
  if (!process.env.SAFEPAY_WEBHOOK_SECRET) {
    return "Safepay checkout needs the webhook secret from Developers → Endpoints → View shared secret.";
  }
  return null;
}

function apiHost() {
  return envName() === "production" ? "https://api.getsafepay.com" : "https://sandbox.api.getsafepay.com";
}

function checkoutHost() {
  return envName() === "production" ? "https://getsafepay.com" : "https://sandbox.api.getsafepay.com";
}

async function safepayFetch(path: string, init?: RequestInit) {
  const secret = process.env.SAFEPAY_SECRET_KEY;
  if (!secret) throw new Error("Safepay is not configured");
  const response = await fetch(`${apiHost()}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "User-Agent": "AI-CRM-SPACE/1.0",
      "X-SFPY-MERCHANT-SECRET": secret,
      ...(init?.headers ?? {}),
    },
  });
  const body = (await response.json().catch(() => null)) as { data?: unknown; status?: { message?: string; errors?: unknown } } | null;
  if (!response.ok) {
    const errors = Array.isArray(body?.status?.errors) ? body.status.errors.map(String).join(" ") : "";
    if (errors.includes("client not permitted")) {
      throw new Error("Safepay recognized the merchant account but has not permitted live API access yet. Finish Safepay onboarding, then try again.");
    }
    const message = errors || body?.status?.message || `Safepay request failed (${response.status})`;
    throw new Error(message);
  }
  return body;
}

export async function createSafepayPlan(tier: PlanTier) {
  const plan = PLANS[tier];
  const body = await safepayFetch("/client/plans/v1/", {
    method: "POST",
    body: JSON.stringify({
      amount: String(plan.priceUsd * 100),
      currency: "USD",
      interval: "MONTH",
      interval_count: 1,
      billing_cycles: 0,
      type: "RECURRING",
      product: `open-crm-${tier.toLowerCase()}`,
      active: true,
    }),
  });
  const data = body?.data as { token?: string; plan_id?: string } | undefined;
  const planId = data?.token || data?.plan_id;
  if (!planId) throw new Error("Safepay did not return a plan id");
  return planId;
}

export async function createPassportToken() {
  const body = await safepayFetch("/client/passport/v1/token", { method: "POST", body: "{}" });
  if (typeof body?.data !== "string" || !body.data) throw new Error("Safepay did not return a checkout token");
  return body.data;
}

export function subscriptionCheckoutUrl(input: {
  planId: string;
  authToken: string;
  reference: string;
  redirectUrl: string;
  cancelUrl: string;
}) {
  const params = new URLSearchParams({
    plan_id: input.planId,
    auth_token: input.authToken,
    env: envName(),
    redirect_url: input.redirectUrl,
    cancel_url: input.cancelUrl,
    reference: input.reference,
  });
  return `${checkoutHost()}/checkout/auth/login?${params.toString()}`;
}

export function verifySafepaySignature(rawBody: string, signature: string | null) {
  const secret = process.env.SAFEPAY_WEBHOOK_SECRET;
  if (!secret || !signature) return false;
  const computed = createHmac("sha512", secret).update(rawBody).digest("hex");
  if (!/^[0-9a-f]+$/i.test(signature) || signature.length !== computed.length) return false;
  try {
    return timingSafeEqual(Buffer.from(computed, "hex"), Buffer.from(signature, "hex"));
  } catch {
    return false;
  }
}

export async function updateSafepaySubscription(subscriptionId: string, patch: { cancel_at_period_end?: boolean }) {
  return safepayFetch(`/client/subscriptions/v1/${subscriptionId}`, {
    method: "PUT",
    body: JSON.stringify(patch),
  });
}

export async function cancelSafepaySubscription(subscriptionId: string) {
  return safepayFetch(`/client/subscriptions/v1/${subscriptionId}/cancel`, {
    method: "POST",
    body: "{}",
  });
}

export function periodEndIso(seconds: number | undefined) {
  if (!seconds || !Number.isFinite(seconds)) {
    const next = new Date();
    next.setUTCMonth(next.getUTCMonth() + 1);
    return next.toISOString();
  }
  return new Date(seconds * 1000).toISOString();
}
