"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, go } from "@/lib/client";
import { BrandLogo } from "@/components/brand-logo";
import { Button, ErrorNote, Field, TextInput } from "@/components/ui";

export function InviteForm() {
  const params = useParams<{ token: string }>();
  const token = params.token;
  const [preview, setPreview] = useState<{ email: string; role: string; workspaceName: string; expired: boolean } | null>(null);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    void api<{ email: string; role: string; workspaceName: string; expired: boolean }>(`/api/invites/${token}`)
      .then(setPreview)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Invite not found"));
  }, [token]);

  async function accept(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      const result = await api<{ redirect: string }>(`/api/invites/${token}/accept`, {
        method: "POST",
        body: JSON.stringify({ name, password }),
      });
      go(result.redirect);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not accept");
      setPending(false);
    }
  }

  return (
    <div className="mx-auto max-w-md px-4 py-16">
      <div className="mb-3 flex items-center gap-3">
        <BrandLogo size={56} />
        <p className="text-sm font-semibold text-[#ff4d57]">Open-CRM invite</p>
      </div>
      <h1 className="mt-2 text-3xl font-semibold text-[#f5f5f5]">{preview ? preview.workspaceName : "Join a workspace"}</h1>
      {preview ? (
        <p className="mt-2 text-sm text-[#a3a3a3]">
          {preview.email} is invited as {preview.role.toLowerCase()}.
          {preview.expired ? " This invite is no longer valid." : " If this email already has a password, enter that password."}
        </p>
      ) : null}
      <form className="mt-6 space-y-4" onSubmit={(event) => void accept(event)}>
        <Field label="Your name">
          <TextInput value={name} onChange={(event) => setName(event.target.value)} required />
        </Field>
        <Field label="Password">
          <TextInput type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={8} />
        </Field>
        <ErrorNote message={error} />
        <Button type="submit" disabled={pending || preview?.expired}>
          {pending ? "Joining…" : "Accept invite"}
        </Button>
      </form>
    </div>
  );
}
