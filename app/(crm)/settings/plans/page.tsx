"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useSession } from "@/components/session";
import { useLoad } from "@/components/use-load";
import { Badge, Button, Card, ErrorNote, Loading, PageHeader } from "@/components/ui";
import { api } from "@/lib/client";
import { can } from "@/lib/permissions";
import { PLANS } from "@/lib/plans";
import { PLAN_TIERS, type PlanStatus, type PlanTier } from "@/lib/types";

type Billing = {
  planTier: PlanTier;
  planStatus: PlanStatus;
  trialEndsAt: string;
  paidUntil: string | null;
  subscriptionStatus: string | null;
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

  async function choose(planTier: PlanTier) {
    setPending(true);
    setMessage("");
    setFailed(false);
    try {
      await api("/api/billing", { method: "PATCH", body: JSON.stringify({ planTier }) });
      setMessage(`${PLANS[planTier].name} is now selected. Pay with Safepay to start that monthly charge.`);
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
      </p>
      {billing.planStatus === "PAST_DUE" ? (
        <p className="mb-4 rounded-2xl border border-[#fecdd3] bg-[#fff1f2] px-4 py-3 text-sm text-[#9f1239]">
          The free trial has ended. Pay with Safepay to keep using the workspace.
        </p>
      ) : null}
      {returned === "return" ? <p className="mb-3 text-sm text-[var(--ink)]">Safepay is confirming the payment. This page updates when the payment webhook arrives.</p> : null}
      {returned === "cancel" ? <p className="mb-3 text-sm text-[var(--ink)]">Safepay checkout was cancelled. No charge was made.</p> : null}
      {failed ? <ErrorNote message={message} /> : message ? <p className="mb-3 text-sm text-[var(--ink)]">{message}</p> : null}
      <div className="mt-4 grid gap-3 md:grid-cols-3">
        {PLAN_TIERS.map((tier) => {
          const plan = PLANS[tier];
          const current = billing.planTier === tier;
          return (
            <Card key={tier}>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-[var(--ink)]">{plan.name}</h2>
                {current ? <Badge tone="gold">Current</Badge> : null}
              </div>
              <p className="mt-2 text-2xl font-semibold text-[var(--ink)]">
                ${plan.priceUsd}
                <span className="text-sm font-medium text-[var(--muted)]">/month</span>
              </p>
              <p className="mt-3 text-sm text-[var(--muted)]">{plan.fit}</p>
              {admin && !current ? (
                <Button className="mt-4" disabled={pending} onClick={() => void choose(tier)}>
                  Choose this plan
                </Button>
              ) : null}
            </Card>
          );
        })}
      </div>
      <Card className="mt-4">
        <h2 className="text-lg font-semibold text-[var(--ink)]">Pay with Safepay</h2>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Clients pay the monthly plan on Safepay checkout. The charge settles to the Safepay merchant account. Card details are entered on Safepay, not in Open-CRM. Safepay then charges the same plan each month.
        </p>
        {billing.subscriptionStatus === "active" ? (
          <p className="mt-3 text-sm text-[var(--ink)]">Safepay subscription is active.</p>
        ) : (
          <p className="mt-3 text-sm text-[var(--ink)]">No successful Safepay payment is recorded yet.</p>
        )}
        {admin ? (
          <Button className="mt-4" disabled={pending} onClick={() => void pay()}>
            {pending ? "Opening Safepay…" : `Pay $${PLANS[billing.planTier].priceUsd} with Safepay`}
          </Button>
        ) : (
          <p className="mt-3 text-sm text-[var(--muted)]">An admin can pay the monthly plan.</p>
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
