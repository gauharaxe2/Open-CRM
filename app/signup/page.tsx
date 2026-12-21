"use client";

import Link from "next/link";
import { useState } from "react";
import { api, go } from "@/lib/client";
import { TIMEZONES } from "@/lib/format";
import { INDUSTRY_ORDER, INDUSTRIES } from "@/lib/templates";
import { PLANS } from "@/lib/plans";
import { CURRENCIES, PLAN_TIERS, type Currency, type IndustryTemplate, type PlanTier } from "@/lib/types";
import { BrandLogo } from "@/components/brand-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button, ErrorNote, Field, Select, TextInput } from "@/components/ui";

export default function SignupPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [industry, setIndustry] = useState<IndustryTemplate>("GENERAL");
  const [currency, setCurrency] = useState<Currency>("PKR");
  const [timezone, setTimezone] = useState("Asia/Karachi");
  const [planTier, setPlanTier] = useState<PlanTier>("PERSONAL");
  const [cardName, setCardName] = useState("");
  const [cardNumber, setCardNumber] = useState("");
  const [expMonth, setExpMonth] = useState("");
  const [expYear, setExpYear] = useState("");
  const [cvc, setCvc] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const cardFilled = [cardName, cardNumber, expMonth, expYear, cvc].some((value) => value.trim());
      const result = await api<{ redirect: string }>("/api/auth/signup", {
        method: "POST",
        body: JSON.stringify({
          name,
          email,
          password,
          workspaceName,
          industry,
          currency,
          timezone,
          planTier,
          card: cardFilled ? { name: cardName, number: cardNumber, expMonth, expYear, cvc } : undefined,
        }),
      });
      go(result.redirect);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the workspace");
      setPending(false);
    }
  }

  return (
    <div>
      <header className="bg-black text-white">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-5">
          <Link href="/" className="inline-flex items-center gap-3 text-white">
            <BrandLogo size={96} />
            <span>
              <span className="block text-sm font-semibold leading-tight">Open-CRM</span>
              <span className="block text-xs text-slate-400">by Axe&apos;s Era Enterprises</span>
            </span>
          </Link>
          <ThemeToggle tone="header" />
        </div>
      </header>
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="text-3xl font-semibold text-[var(--ink)]">Create a workspace</h1>
      <p className="mt-2 text-sm text-[var(--muted)]">
        Every workspace gets 7 days free. The industry you pick sets the first pipeline, contact fields, and WhatsApp templates. You can edit all of them afterwards. Already have an account?{" "}
        <Link href="/login" className="font-semibold text-[var(--ink)]">Sign in</Link>
      </p>
      <form className="mt-6 space-y-5" onSubmit={(event) => void submit(event)}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Your name">
            <TextInput value={name} onChange={(event) => setName(event.target.value)} required />
          </Field>
          <Field label="Work email">
            <TextInput type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </Field>
          <Field label="Password" hint="At least 8 characters">
            <TextInput type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={8} />
          </Field>
          <Field label="Workspace name">
            <TextInput value={workspaceName} onChange={(event) => setWorkspaceName(event.target.value)} required />
          </Field>
          <Field label="Currency">
            <Select value={currency} onChange={(event) => setCurrency(event.target.value as Currency)}>
              {CURRENCIES.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </Select>
          </Field>
          <Field label="Timezone">
            <Select value={timezone} onChange={(event) => setTimezone(event.target.value)}>
              {TIMEZONES.map((zone) => (
                <option key={zone}>{zone}</option>
              ))}
            </Select>
          </Field>
        </div>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Industry template</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {INDUSTRY_ORDER.map((id) => (
              <button
                type="button"
                key={id}
                aria-pressed={industry === id}
                onClick={() => setIndustry(id)}
                className={`rounded-2xl border p-3 text-left ${industry === id ? "border-[#e11d2e] bg-[var(--accent-soft)]" : "border-[var(--line)] bg-[var(--card)]"}`}
              >
                <span className="block text-sm font-semibold">{INDUSTRIES[id].label}</span>
                <span className="mt-1 block text-xs text-[var(--muted)]">{INDUSTRIES[id].blurb}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Workspace plan</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {PLAN_TIERS.map((tier) => (
              <button
                type="button"
                key={tier}
                aria-pressed={planTier === tier}
                onClick={() => setPlanTier(tier)}
                className={`rounded-2xl border p-3 text-left ${planTier === tier ? "border-[#e11d2e] bg-[var(--accent-soft)]" : "border-[var(--line)] bg-[var(--card)]"}`}
              >
                <span className="block text-sm font-semibold">{PLANS[tier].name}</span>
                <span className="mt-1 block text-sm text-[var(--ink)]">${PLANS[tier].priceUsd}/month</span>
                <span className="mt-1 block text-xs text-[var(--muted)]">{PLANS[tier].fit}</span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-[var(--muted)]">The first 7 days are free on every plan.</p>
        </fieldset>
        <fieldset className="space-y-3">
          <legend className="text-sm font-medium">Payment method</legend>
          <p className="text-xs text-[var(--muted)]">
            Optional during the trial. Only the brand and last four digits are kept. The full card number and security code are not stored.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name on card">
              <TextInput value={cardName} onChange={(event) => setCardName(event.target.value)} autoComplete="cc-name" />
            </Field>
            <Field label="Card number">
              <TextInput value={cardNumber} onChange={(event) => setCardNumber(event.target.value)} inputMode="numeric" autoComplete="cc-number" />
            </Field>
            <Field label="Expiry month">
              <TextInput value={expMonth} onChange={(event) => setExpMonth(event.target.value)} inputMode="numeric" autoComplete="cc-exp-month" placeholder="MM" />
            </Field>
            <Field label="Expiry year">
              <TextInput value={expYear} onChange={(event) => setExpYear(event.target.value)} inputMode="numeric" autoComplete="cc-exp-year" placeholder="YYYY" />
            </Field>
            <Field label="Security code">
              <TextInput value={cvc} onChange={(event) => setCvc(event.target.value)} inputMode="numeric" autoComplete="cc-csc" />
            </Field>
          </div>
        </fieldset>
        <ErrorNote message={error} />
        <Button type="submit" disabled={pending}>
          {pending ? "Creating…" : "Create workspace"}
        </Button>
      </form>
    </div>
    </div>
  );
}
