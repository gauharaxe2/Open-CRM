"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { BrandLogo } from "./brand-logo";
import { GoogleButton } from "./google-button";
import { ThemeToggle } from "./theme-toggle";
import { api, go } from "@/lib/client";
import { Button, ErrorNote, Field, TextInput } from "./ui";

const GOOGLE_ERRORS: Record<string, string> = {
  "google-unconfigured": "Google sign-in is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.",
  "google-state": "Google sign-in expired. Try Continue with Google again.",
  "google-failed": "Google could not finish sign-in. Try again.",
};

export function LoginForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(GOOGLE_ERRORS[params.get("error") || ""] || "");
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const result = await api<{ redirect: string }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password, next: params.get("next") }),
      });
      go(result.redirect);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in");
      setPending(false);
    }
  }

  return (
    <div className="min-h-screen">
    <header className="flex items-center justify-between gap-3 bg-black px-4 py-4 text-white lg:hidden">
      <div className="flex items-center gap-3">
        <BrandLogo size={120} />
        <div>
          <p className="text-sm font-semibold text-white">AI CRM SPACE</p>
          <p className="text-xs text-slate-400">by Axe&apos;s Era Enterprises</p>
        </div>
      </div>
      <ThemeToggle tone="header" />
    </header>
    <div className="grid lg:min-h-screen lg:grid-cols-2">
      <section className="relative h-64 overflow-hidden bg-black text-white lg:flex lg:h-auto lg:min-h-screen lg:flex-col lg:justify-between lg:p-12">
        {/* The panel art is a local file, so a plain image avoids the image optimizer. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/signin-panel.jpg" alt="" className="absolute inset-0 h-full w-full object-cover object-right-bottom" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-black/40 lg:bg-gradient-to-r lg:from-black lg:via-black/75 lg:to-black/20" />
        <div className="relative z-10 hidden lg:block">
          <BrandLogo size={260} />
          <p className="mt-3 text-sm font-semibold text-[#e11d2e]">AI CRM SPACE</p>
          <p className="mt-1 text-xs text-slate-400">by Axe&apos;s Era Enterprises</p>
          <h1 className="mt-6 max-w-md text-4xl font-semibold tracking-tight">One product for a Multan desk and a New York desk.</h1>
          <p className="mt-4 max-w-md text-slate-300">Each workspace keeps its own pipeline, currency, and team.</p>
        </div>
      </section>
      <section className="flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md">
          <div className="mb-4 hidden justify-end lg:flex">
            <ThemeToggle />
          </div>
          <h2 className="mt-2 text-3xl font-semibold text-[var(--ink)]">Sign in</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            New business? <Link href="/signup" className="font-semibold text-[var(--ink)]">Create a workspace</Link>
          </p>
          <div className="mt-6">
            <GoogleButton />
          </div>
          <p className="mt-4 text-center text-xs uppercase tracking-wide text-[var(--muted)]">or use email</p>
          <form className="mt-4 space-y-4" onSubmit={(event) => void submit(event)}>
            <Field label="Email">
              <TextInput type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
            </Field>
            <Field label="Password">
              <TextInput type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
            </Field>
            <ErrorNote message={error} />
            <Button type="submit" className="w-full" disabled={pending}>
              {pending ? "Signing in…" : "Sign in"}
            </Button>
          </form>
          <p className="mt-4 text-sm">
            <Link href="/forgot-password" className="font-semibold text-[var(--ink)]">
              Forgot password?
            </Link>
          </p>
        </div>
      </section>
    </div>
    </div>
  );
}
