"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { api, go } from "@/lib/client";
import { Button, ErrorNote, Field, TextInput } from "./ui";

const DEMOS = [
  { id: "multan", title: "Multan Prime Properties", detail: "Real estate · PKR", email: "owner@multanprime.pk" },
  { id: "apex", title: "Apex Digital Solutions", detail: "Agency · USD", email: "owner@apexdigital.io" },
  { id: "admin", title: "Platform admin", detail: "All workspaces", email: "admin@opencrm.app" },
] as const;

export function LoginForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending("login");
    setError("");
    try {
      const result = await api<{ redirect: string }>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password, next: params.get("next") }),
      });
      go(result.redirect);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in");
      setPending("");
    }
  }

  async function demo(workspace: string) {
    setPending(workspace);
    setError("");
    try {
      const result = await api<{ redirect: string }>("/api/auth/demo", {
        method: "POST",
        body: JSON.stringify({ workspace }),
      });
      go(result.redirect);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open the demo");
      setPending("");
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <section className="hidden bg-[#0f172a] text-white lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div>
          <p className="text-sm font-semibold text-[#d4af37]">Open-CRM</p>
          <h1 className="mt-6 max-w-md text-4xl font-semibold tracking-tight">One product for a Multan desk and a New York desk.</h1>
          <p className="mt-4 max-w-md text-slate-300">Each workspace keeps its own pipeline, currency, and team. The demos are ready, with no database to configure.</p>
        </div>
        <p className="text-sm text-slate-400">{"Axe's Era Enterprises"}</p>
      </section>
      <section className="flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md">
          <p className="text-sm font-semibold text-[#9a7b22] lg:hidden">Open-CRM</p>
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
            <Button type="submit" className="w-full" disabled={pending !== ""}>
              {pending === "login" ? "Signing in…" : "Sign in"}
            </Button>
          </form>
          <div className="mt-8">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#5c6b7a]">Demo login</p>
            <div className="mt-3 space-y-2">
              {DEMOS.map((demoAccount) => (
                <button
                  key={demoAccount.id}
                  className="flex w-full items-center justify-between rounded-2xl border border-[#e6dfd2] bg-white px-4 py-3 text-left hover:border-[#d4af37]"
                  onClick={() => void demo(demoAccount.id)}
                  disabled={pending !== ""}
                >
                  <span>
                    <span className="block text-sm font-semibold text-[#0f172a]">{demoAccount.title}</span>
                    <span className="block text-xs text-[#5c6b7a]">{demoAccount.detail} · {demoAccount.email}</span>
                  </span>
                  <span className="text-xs font-semibold text-[#9a7b22]">{pending === demoAccount.id ? "Opening…" : "Enter"}</span>
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-[#5c6b7a]">Workspace password Demo123! · Admin password Admin123!</p>
          </div>
        </div>
      </section>
    </div>
  );
}
