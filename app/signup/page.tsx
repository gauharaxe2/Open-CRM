"use client";

import Link from "next/link";
import { useState } from "react";
import { api, go } from "@/lib/client";
import { TIMEZONES } from "@/lib/format";
import { INDUSTRY_ORDER, INDUSTRIES } from "@/lib/templates";
import { CURRENCIES, type Currency, type IndustryTemplate } from "@/lib/types";
import { Button, ErrorNote, Field, Select, TextInput } from "@/components/ui";

export default function SignupPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [workspaceName, setWorkspaceName] = useState("");
  const [industry, setIndustry] = useState<IndustryTemplate>("GENERAL");
  const [currency, setCurrency] = useState<Currency>("PKR");
  const [timezone, setTimezone] = useState("Asia/Karachi");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const result = await api<{ redirect: string }>("/api/auth/signup", {
        method: "POST",
        body: JSON.stringify({ name, email, password, workspaceName, industry, currency, timezone }),
      });
      go(result.redirect);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the workspace");
      setPending(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <Link href="/" className="inline-block text-[#0f172a]">
        <span className="block text-sm font-semibold leading-tight">Open-CRM</span>
        <span className="block text-xs text-[#5c6b7a]">by Axe&apos;s Era Enterprises</span>
      </Link>
      <h1 className="mt-4 text-3xl font-semibold text-[#0f172a]">Create a workspace</h1>
      <p className="mt-2 text-sm text-[#5c6b7a]">
        The industry you pick sets the first pipeline, contact fields, and WhatsApp templates. You can edit all of them afterwards. Already have an account?{" "}
        <Link href="/login" className="font-semibold text-[#0f172a]">Sign in</Link>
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
                className={`rounded-2xl border p-3 text-left ${industry === id ? "border-[#d4af37] bg-[#fbf6e6]" : "border-[#e6dfd2] bg-white"}`}
              >
                <span className="block text-sm font-semibold">{INDUSTRIES[id].label}</span>
                <span className="mt-1 block text-xs text-[#5c6b7a]">{INDUSTRIES[id].blurb}</span>
              </button>
            ))}
          </div>
        </fieldset>
        <ErrorNote message={error} />
        <Button type="submit" disabled={pending}>
          {pending ? "Creating…" : "Create workspace"}
        </Button>
      </form>
    </div>
  );
}
