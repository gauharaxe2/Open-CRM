"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useSession } from "@/components/session";
import { useLoad } from "@/components/use-load";
import { Badge, Button, Card, ErrorNote, Field, Loading, PageHeader, TextInput } from "@/components/ui";
import { api } from "@/lib/client";
import { can } from "@/lib/permissions";
import { PLANS } from "@/lib/plans";
import { PLAN_TIERS, type PaymentMethod, type PlanStatus, type PlanTier } from "@/lib/types";

type Billing = {
  planTier: PlanTier;
  planStatus: PlanStatus;
  trialEndsAt: string;
  paymentMethod: PaymentMethod | null;
};

function trialLabel(trialEndsAt: string) {
  const end = new Date(trialEndsAt);
  if (Number.isNaN(end.getTime())) return "Trial end date unavailable";
  return end.toLocaleString();
}

export default function PlansPage() {
  const { role } = useSession();
  const router = useRouter();
  const { data, error, loading, reload } = useLoad<Billing>("/api/billing");
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [pending, setPending] = useState(false);
  const admin = can(role, "workspace");

  if (loading) return <Loading label="Loading plans" />;
  if (error || !data) return <ErrorNote message={error || "Could not load"} />;

  const billing = data;

  async function choose(planTier: PlanTier) {
    setPending(true);
    setMessage("");
    setFailed(false);
    try {
      await api("/api/billing", { method: "PATCH", body: JSON.stringify({ planTier }) });
      setMessage(`${PLANS[planTier].name} is now selected. No charge was made.`);
      await reload();
      router.refresh();
    } catch (err) {
      setFailed(true);
      setMessage(err instanceof Error ? err.message : "Could not change the plan");
    } finally {
      setPending(false);
    }
  }

  async function saveCard(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setPending(true);
    setMessage("");
    setFailed(false);
    try {
      await api("/api/billing/payment-method", {
        method: "POST",
        body: JSON.stringify({
          name: form.get("name"),
          number: form.get("number"),
          expMonth: form.get("expMonth"),
          expYear: form.get("expYear"),
          cvc: form.get("cvc"),
        }),
      });
      formElement.reset();
      setMessage("Payment method saved. Only the card brand and last four digits are kept. No charge was made.");
      await reload();
      router.refresh();
    } catch (err) {
      setFailed(true);
      setMessage(err instanceof Error ? err.message : "Could not save the payment method");
    } finally {
      setPending(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Billing"
        title="Plans"
        description="Every workspace starts with 7 days free. After the trial, a payment method is required to keep making changes."
        actions={
          <Link href="/settings" className="text-sm font-semibold text-[#ff4d57]">
            Back to settings
          </Link>
        }
      />
      <p className="mb-4 text-sm text-[var(--muted)]">
        This workspace is on {PLANS[billing.planTier].name} at ${PLANS[billing.planTier].priceUsd}/month. Status: {billing.planStatus.toLowerCase().replace("_", " ")}. Trial ends {trialLabel(billing.trialEndsAt)}.
      </p>
      {billing.planStatus === "PAST_DUE" ? (
        <p className="mb-4 rounded-2xl border border-[#fecdd3] bg-[#fff1f2] px-4 py-3 text-sm text-[#9f1239]">
          The free trial has ended. Add a payment method to keep using the workspace.
        </p>
      ) : null}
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
        <h2 className="text-lg font-semibold text-[var(--ink)]">Payment method</h2>
        <p className="mt-2 text-sm text-[var(--muted)]">
          The first 7 days are free. Save a card now or before the trial ends. Open-CRM stores the name, brand, expiry, and last four digits. The full card number and security code are not kept, and no charge is taken until a payment processor is connected.
        </p>
        {billing.paymentMethod ? (
          <p className="mt-3 text-sm text-[var(--ink)]">
            Saved: {billing.paymentMethod.brand} ending in {billing.paymentMethod.last4}, expires {String(billing.paymentMethod.expMonth).padStart(2, "0")}/{billing.paymentMethod.expYear}, {billing.paymentMethod.name}.
          </p>
        ) : (
          <p className="mt-3 text-sm text-[var(--ink)]">No payment method is saved yet.</p>
        )}
        {admin ? (
          <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={(event) => void saveCard(event)}>
            <Field label="Name on card">
              <TextInput name="name" autoComplete="cc-name" required />
            </Field>
            <Field label="Card number">
              <TextInput name="number" inputMode="numeric" autoComplete="cc-number" required />
            </Field>
            <Field label="Expiry month">
              <TextInput name="expMonth" inputMode="numeric" autoComplete="cc-exp-month" placeholder="MM" required />
            </Field>
            <Field label="Expiry year">
              <TextInput name="expYear" inputMode="numeric" autoComplete="cc-exp-year" placeholder="YYYY" required />
            </Field>
            <Field label="Security code">
              <TextInput name="cvc" inputMode="numeric" autoComplete="cc-csc" required />
            </Field>
            <div className="flex items-end">
              <Button type="submit" disabled={pending}>
                {pending ? "Saving…" : "Save payment method"}
              </Button>
            </div>
          </form>
        ) : (
          <p className="mt-3 text-sm text-[var(--muted)]">An admin can add or replace the payment method.</p>
        )}
      </Card>
    </div>
  );
}
