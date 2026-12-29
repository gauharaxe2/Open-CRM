"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, go } from "@/lib/client";
import { TIMEZONES } from "@/lib/format";
import { INDUSTRY_ORDER, INDUSTRIES } from "@/lib/templates";
import { PlanPicker } from "@/components/plan-picker";
import { CURRENCIES, type Currency, type IndustryTemplate, type PlanTier } from "@/lib/types";
import { BrandLogo } from "@/components/brand-logo";
import { GoogleButton } from "@/components/google-button";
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
  const [planTier, setPlanTier] = useState<PlanTier>("PERSONAL_STARTER");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [googleSignup, setGoogleSignup] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !new URLSearchParams(window.location.search).has("google")) return;
    let active = true;
    void api<{ email: string; name: string }>("/api/auth/google/pending")
      .then((profile) => {
        if (!active) return;
        setGoogleSignup(true);
        setEmail(profile.email);
        setName(profile.name);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Google sign-in expired");
      });
    return () => {
      active = false;
    };
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const result = await api<{ redirect: string }>(googleSignup ? "/api/auth/google/complete" : "/api/auth/signup", {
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
            <BrandLogo size={140} />
            <span>
              <span className="block text-sm font-semibold leading-tight">AI CRM SPACE</span>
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
      {!googleSignup ? (
        <div className="mt-6 max-w-md">
          <GoogleButton label="Sign up with Google" />
          <p className="mt-4 text-center text-xs uppercase tracking-wide text-[var(--muted)]">or create with email</p>
        </div>
      ) : (
        <p className="mt-4 text-sm text-[var(--muted)]">Signed in with Google as {email}. Finish the workspace details below.</p>
      )}
      <form className="mt-6 space-y-5" onSubmit={(event) => void submit(event)}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Your name">
            <TextInput value={name} onChange={(event) => setName(event.target.value)} required />
          </Field>
          <Field label="Work email">
            <TextInput type="email" value={email} onChange={(event) => setEmail(event.target.value)} required readOnly={googleSignup} />
          </Field>
          {!googleSignup ? (
            <Field label="Password" hint="At least 8 characters">
              <TextInput type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={8} />
            </Field>
          ) : null}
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
          <legend className="mb-2 text-sm font-medium">Workspace package</legend>
          <PlanPicker value={planTier} onChange={setPlanTier} />
          <p className="mt-2 text-xs text-[var(--muted)]">The first 7 days are free on every plan.</p>
        </fieldset>
        <p className="text-sm text-[var(--muted)]">After the 7-day trial, the workspace admin pays the monthly plan on Safepay checkout.</p>
        <ErrorNote message={error} />
        <Button type="submit" disabled={pending}>
          {pending ? "Creating…" : "Create workspace"}
        </Button>
      </form>
    </div>
    </div>
  );
}
