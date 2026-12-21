"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button, ErrorNote, Field, TextInput } from "@/components/ui";
import { api, go } from "@/lib/client";

function ResetInner() {
  const params = useSearchParams();
  const token = params.get("token") || "";
  const [email, setEmail] = useState("");
  const [expired, setExpired] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!token) {
      setError("This reset link is missing a token.");
      return;
    }
    void api<{ email: string; expired: boolean }>(`/api/auth/reset-password/${token}`)
      .then((preview) => {
        setEmail(preview.email);
        setExpired(preview.expired);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "This reset link is not valid"));
  }, [token]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      await api("/api/auth/reset-password", { method: "POST", body: JSON.stringify({ token, password }) });
      go("/login");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset the password");
      setPending(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--paper)]">
      <header className="bg-black text-white">
        <div className="mx-auto flex max-w-md items-center justify-between gap-3 px-4 py-5">
          <Link href="/" className="flex items-center gap-3 text-white">
            <BrandLogo size={72} />
            <span className="text-sm font-semibold">Open-CRM</span>
          </Link>
          <ThemeToggle tone="header" />
        </div>
      </header>
      <div className="mx-auto max-w-md px-4 py-10">
        <h1 className="text-3xl font-semibold text-[var(--ink)]">Choose a new password</h1>
        {email ? <p className="mt-2 text-sm text-[var(--muted)]">Resetting the password for {email}.</p> : null}
        {expired ? <ErrorNote message="This reset link has expired or was already used." /> : null}
        <form className="mt-6 space-y-4" onSubmit={(event) => void submit(event)}>
          <Field label="New password" hint="At least 8 characters">
            <TextInput type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={8} />
          </Field>
          <ErrorNote message={error} />
          <Button type="submit" className="w-full" disabled={pending || expired || !token}>
            {pending ? "Saving…" : "Save password"}
          </Button>
        </form>
      </div>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--paper)]" />}>
      <ResetInner />
    </Suspense>
  );
}
