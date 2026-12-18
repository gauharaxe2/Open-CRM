"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { api, go } from "@/lib/client";
import { Button, ErrorNote, Field, TextInput } from "./ui";

export function LoginForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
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
    <div className="grid min-h-screen lg:grid-cols-2">
      <section className="hidden bg-[#0f172a] text-white lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div>
          <p className="text-sm font-semibold text-[#d4af37]">Open-CRM</p>
          <p className="mt-1 text-xs text-slate-400">by Axe&apos;s Era Enterprises</p>
          <h1 className="mt-6 max-w-md text-4xl font-semibold tracking-tight">One product for a Multan desk and a New York desk.</h1>
          <p className="mt-4 max-w-md text-slate-300">Each workspace keeps its own pipeline, currency, and team. No database to configure.</p>
        </div>
      </section>
      <section className="flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md">
          <p className="text-sm font-semibold text-[#9a7b22] lg:hidden">Open-CRM</p>
          <p className="text-xs text-[#5c6b7a] lg:hidden">by Axe&apos;s Era Enterprises</p>
          <h2 className="mt-2 text-3xl font-semibold text-[#0f172a]">Sign in</h2>
          <p className="mt-1 text-sm text-[#5c6b7a]">
            New business? <Link href="/signup" className="font-semibold text-[#0f172a]">Create a workspace</Link>
          </p>
          <form className="mt-6 space-y-4" onSubmit={(event) => void submit(event)}>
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
        </div>
      </section>
    </div>
  );
}
