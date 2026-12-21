"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useSession } from "@/components/session";
import { useLoad } from "@/components/use-load";
import { PlanPicker } from "@/components/plan-picker";
import { UsageMeters, type UsageMeter } from "@/components/usage-meters";
import { Button, Card, ErrorNote, Loading, PageHeader } from "@/components/ui";
import { api } from "@/lib/client";
import { can } from "@/lib/permissions";
import { PLANS } from "@/lib/plans";
import { type PlanStatus, type PlanTier } from "@/lib/types";

type Invoice = {
  id: string;
  type: string;
  status: string;
  amountUsd: number | null;
  currency: string;
  createdAt: string;
  transactionId: string | null;
};

type Billing = {
  planTier: PlanTier;
  pendingPlanTier: PlanTier | null;
  planStatus: PlanStatus;
  trialEndsAt: string;
  paidUntil: string | null;
  subscriptionStatus: string | null;
  cancelAtPeriodEnd: boolean;
  meters: UsageMeter[];
  invoices: Invoice[];
  diagnostics: {
    safepayWebhookConfigured: boolean;
    safepayWebhookNotice: string | null;
  };
};

function when(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "unavailable";
  return date.toLocaleString();
}

function PlansInner() {
  const { role } = useSession();
  const router = useRouter();
  const params = useSearchParams();
  const { data, error, loading, reload } = useLoad<Billing>("/api/billing");
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(false);
  const admin = can(role, "workspace");
  const returned = params.get("safepay");

  useEffect(() => {
    if (returned !== "return") return;
    const timer = window.setInterval(() => {
      void reload();
      router.refresh();
    }, 3000);
    const stop = window.setTimeout(() => window.clearInterval(timer), 30000);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(stop);
    };
  }, [returned, reload, router]);

  if (loading) return <Loading label="Loading plans" />;
  if (error || !data) return <ErrorNote message={error || "Could not load"} />;

  const billing = data;
  const checkoutTier = billing.pendingPlanTier ?? billing.planTier;

  async function choose(planTier: PlanTier) {
    setPending(true);
    setMessage("");
    setFailed(false);
    try {
      const result = await api<Billing>("/api/billing", { method: "PATCH", body: JSON.stringify({ planTier }) });
      setMessage(
        result.pendingPlanTier
          ? `${PLANS[planTier].name} is selected. Pay with Safepay to switch the monthly charge.`
          : `${PLANS[planTier].name} is now selected. Pay with Safepay to start that monthly charge.`,
      );
      await reload();
      router.refresh();
    } catch (err) {
      setFailed(true);
      setMessage(err instanceof Error ? err.message : "Could not change the plan");
    } finally {
      setPending(false);
    }
  }

  async function pay() {
    setPending(true);
    setMessage("");
    setFailed(false);
    try {
      const result = await api<{ url: string }>("/api/billing/checkout", { method: "POST", body: "{}" });
      window.location.href = result.url;
    } catch (err) {
      setFailed(true);
      setMessage(err instanceof Error ? err.message : "Could not start Safepay checkout");
      setPending(false);
    }
  }

  async function cancel(immediate: boolean) {
    setPending(true);
    setMessage("");
    setFailed(false);
    try {
      await api("/api/billing/cancel", { method: "POST", body: JSON.stringify({ immediate }) });
      setMessage(
        immediate
          ? "The Safepay subscription was cancelled. Access stays open through any remaining paid period."
          : "Cancellation is scheduled for the end of the current paid period.",
      );
      await reload();
      router.refresh();
    } catch (err) {
      setFailed(true);
      setMessage(err instanceof Error ? err.message : "Could not cancel the subscription");
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Billing"
        title="Plans"
        description="Every workspace starts with 7 days free. After that, the monthly fee is paid through Safepay."
        actions={
          <Link href="/settings" className="text-sm font-semibold text-[#ff4d57]">
            Back to settings
          </Link>
        }
      />
      <p className="mb-4 text-sm text-[var(--muted)]">
        This workspace is on {PLANS[billing.planTier].name} at ${PLANS[billing.planTier].priceUsd}/month. Status: {billing.planStatus.toLowerCase().replace("_", " ")}. Trial ends {when(billing.trialEndsAt)}.
        {billing.paidUntil ? ` Paid through ${when(billing.paidUntil)}.` : ""}
        {billing.pendingPlanTier ? ` Pending switch to ${PLANS[billing.pendingPlanTier].name}.` : ""}
        {billing.cancelAtPeriodEnd ? " Cancellation is scheduled at period end." : ""}
      </p>
      {billing.diagnostics.safepayWebhookNotice ? (
        <p className="mb-4 rounded-2xl border border-[#fecdd3] bg-[#fff1f2] px-4 py-3 text-sm text-[#9f1239]">
          Safepay webhook confirmation is not configured yet. Payments may not activate this workspace until the webhook secret is added.
        </p>
      ) : null}
      {billing.planStatus === "PAST_DUE" ? (
        <p className="mb-4 rounded-2xl border border-[#fecdd3] bg-[#fff1f2] px-4 py-3 text-sm text-[#9f1239]">
          The free trial has ended. Pay with Safepay to keep using the workspace.
        </p>
      ) : null}
      {returned === "return" ? <p className="mb-3 text-sm text-[var(--ink)]">Safepay is confirming the payment. This page updates when the payment webhook arrives.</p> : null}
      {returned === "cancel" ? <p className="mb-3 text-sm text-[var(--ink)]">Safepay checkout was cancelled. No charge was made.</p> : null}
      {failed ? <ErrorNote message={message} /> : message ? <p className="mb-3 text-sm text-[var(--ink)]">{message}</p> : null}
      <Card className="mb-4">
        <h2 className="text-lg font-semibold text-[var(--ink)]">Plan usage</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">Current usage against the {PLANS[checkoutTier].name} limits.</p>
        <div className="mt-4">
          <UsageMeters meters={billing.meters} />
        </div>
      </Card>
      <div className="mt-4">
        <PlanPicker
          currentTier={billing.planTier}
          pendingTier={billing.pendingPlanTier}
          onChoose={admin ? (tier) => void choose(tier) : undefined}
          chooseDisabled={pending}
        />
      </div>
      <Card className="mt-4">
        <h2 className="text-lg font-semibold text-[var(--ink)]">Pay with Safepay</h2>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Clients pay the monthly plan on Safepay hosted checkout. Card details are entered on Safepay, not in AI CRM SPACE. Apple Pay and Google Pay appear on that checkout page when Safepay has enabled them for the merchant account. Safepay then charges the same plan each month.
        </p>
        {billing.subscriptionStatus === "active" ? (
          <p className="mt-3 text-sm text-[var(--ink)]">Safepay subscription is active.</p>
        ) : (
          <p className="mt-3 text-sm text-[var(--ink)]">No successful Safepay payment is recorded yet.</p>
        )}
        {admin ? (
          <div className="mt-4 flex flex-wrap gap-2">
            <Button disabled={pending} onClick={() => void pay()}>
              {pending ? "Opening Safepay…" : `Pay $${PLANS[checkoutTier].priceUsd} with Safepay`}
            </Button>
            {billing.subscriptionStatus === "active" && !billing.cancelAtPeriodEnd ? (
              <Button variant="ghost" disabled={pending} onClick={() => void cancel(false)}>
                Cancel at period end
              </Button>
            ) : null}
            {billing.subscriptionStatus === "active" || billing.subscriptionStatus === "pending" ? (
              <Button variant="danger" disabled={pending} onClick={() => void cancel(true)}>
                Cancel now
              </Button>
            ) : null}
          </div>
        ) : (
          <p className="mt-3 text-sm text-[var(--muted)]">An admin can pay or cancel the monthly plan.</p>
        )}
      </Card>
      <Card className="mt-4">
        <h2 className="text-lg font-semibold text-[var(--ink)]">Billing and invoice history</h2>
        {billing.invoices.length === 0 ? (
          <p className="mt-2 text-sm text-[var(--muted)]">Safepay webhook events will appear here after the first checkout.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-[var(--muted)]">
                <tr>
                  <th className="py-2 pr-4">When</th>
                  <th className="py-2 pr-4">Event</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Amount</th>
                </tr>
              </thead>
              <tbody>
                {billing.invoices.map((invoice) => (
                  <tr key={invoice.id} className="border-t border-[var(--line)]">
                    <td className="py-2 pr-4">{when(invoice.createdAt)}</td>
                    <td className="py-2 pr-4">{invoice.type}</td>
                    <td className="py-2 pr-4">{invoice.status}</td>
                    <td className="py-2 pr-4">
                      {invoice.amountUsd != null ? `$${invoice.amountUsd}` : "—"} {invoice.currency}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

export default function PlansPage() {
  return (
    <Suspense fallback={<Loading label="Loading plans" />}>
      <PlansInner />
    </Suspense>
  );
}
