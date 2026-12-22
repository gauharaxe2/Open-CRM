"use client";

import Link from "next/link";
import { useState } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button, ErrorNote, Field, TextInput } from "@/components/ui";
import { api } from "@/lib/client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    setMessage("");
    try {
      const result = await api<{ message: string }>("/api/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      setMessage(result.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start a password reset");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--paper)]">
      <header className="bg-black text-white">
        <div className="mx-auto flex max-w-md items-center justify-between gap-3 px-4 py-5">
          <Link href="/" className="flex items-center gap-3 text-white">
            <BrandLogo size={120} />
            <span className="text-sm font-semibold">AI CRM SPACE</span>
          </Link>
          <ThemeToggle tone="header" />
        </div>
      </header>
      <div className="mx-auto max-w-md px-4 py-10">
        <h1 className="text-3xl font-semibold text-[var(--ink)]">Reset password</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Enter the email on the account. If outbound email is configured, a one-time link is sent. Otherwise a platform admin can issue the link.
        </p>
        <form className="mt-6 space-y-4" onSubmit={(event) => void submit(event)}>
          <Field label="Email">
            <TextInput type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </Field>
          <ErrorNote message={error} />
          {message ? <p className="text-sm text-[var(--ink)]">{message}</p> : null}
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? "Sending…" : "Send reset link"}
          </Button>
        </form>
        <p className="mt-4 text-sm">
          <Link href="/login" className="font-semibold text-[var(--ink)]">
            Back to sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
