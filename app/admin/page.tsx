"use client";

import { useState } from "react";
import { useLoad } from "@/components/use-load";
import { Button, Card, ErrorNote, Field, Loading, PageHeader, Select, TextInput } from "@/components/ui";
import { api } from "@/lib/client";
import { PLANS } from "@/lib/plans";
import { PLAN_STATUSES, PLAN_TIERS, type PlanStatus, type PlanTier } from "@/lib/types";

type Row = {
  id: string;
  name: string;
  slug: string;
  industryTemplate: string;
  currency: string;
  planTier: PlanTier;
  planStatus: PlanStatus;
  ownerName: string;
  ownerEmail: string;
  contacts: number;
  deals: number;
  members: number;
};

type Payload = {
  stats: { workspaces: number; users: number; contacts: number; deals: number };
  workspaces: Row[];
  pendingResets: { id: string; email: string; expiresAt: string; createdAt: string; createdBy: string }[];
  diagnostics: {
    storage: string;
    firebaseConfigured: boolean;
    sessionSecretConfigured: boolean;
    emailConfigured: boolean;
    emailNotice: string | null;
    safepayWebhookConfigured: boolean;
    safepayWebhookNotice: string | null;
  };
};

export default function AdminPage() {
  const { data, error, loading, reload } = useLoad<Payload>("/api/admin/overview");
  const [notice, setNotice] = useState("");
  const [resetEmail, setResetEmail] = useState("");
  const [resetUrl, setResetUrl] = useState("");

  if (loading) return <Loading label="Loading platform" />;
  if (error || !data) return <ErrorNote message={error || "Could not load"} />;

  async function save(row: Row, planTier: PlanTier, planStatus: PlanStatus) {
    setNotice("");
    try {
      await api(`/api/admin/workspaces/${row.id}`, {
        method: "PATCH",
        body: JSON.stringify({ planTier, planStatus }),
      });
      setNotice(`${row.name} is now ${planTier} / ${planStatus}. No charge was made.`);
      await reload();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not update");
    }
  }

  async function issueReset(event: React.FormEvent) {
    event.preventDefault();
    setNotice("");
    setResetUrl("");
    try {
      const result = await api<{ resetUrl: string }>("/api/admin/password-resets", {
        method: "POST",
        body: JSON.stringify({ email: resetEmail }),
      });
      setResetUrl(result.resetUrl);
      await reload();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Could not issue a reset link");
    }
  }

  const cards = [
    ["Workspaces", data.stats.workspaces],
    ["Users", data.stats.users],
    ["Contacts", data.stats.contacts],
    ["Deals", data.stats.deals],
  ] as const;

  return (
    <div>
      <PageHeader eyebrow="Super admin" title="All workspaces" description="Change a workspace plan or pause it. Client payments are collected by Safepay." />
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        {cards.map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4">
            <p className="text-xs uppercase tracking-wide text-[var(--muted)]">{label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
          </div>
        ))}
      </div>
      <div className="mb-6 grid gap-3 lg:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Launch diagnostics</h2>
          <ul className="mt-3 space-y-1 text-sm text-[var(--muted)]">
            <li>Storage: {data.diagnostics.storage}</li>
            <li>Firebase Admin: {data.diagnostics.firebaseConfigured ? "configured" : "not configured, using fallback store"}</li>
            <li>SESSION_SECRET: {data.diagnostics.sessionSecretConfigured ? "set" : "missing"}</li>
            <li>Outbound email: {data.diagnostics.emailConfigured ? "configured" : "not configured"}</li>
            <li>Safepay webhook secret: {data.diagnostics.safepayWebhookConfigured ? "set" : "missing"}</li>
          </ul>
          {data.diagnostics.safepayWebhookNotice ? (
            <p className="mt-3 rounded-xl border border-[#fecdd3] bg-[#fff1f2] px-3 py-2 text-sm text-[#9f1239]">
              {data.diagnostics.safepayWebhookNotice}
            </p>
          ) : null}
          {data.diagnostics.emailNotice ? <p className="mt-3 text-sm text-[var(--ink)]">{data.diagnostics.emailNotice}</p> : null}
        </Card>
        <Card>
          <h2 className="font-semibold">Admin-assisted password reset</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">Issue a one-time reset link when email delivery is not configured. The link expires in 1 hour and can be used once.</p>
          <form className="mt-3 space-y-3" onSubmit={(event) => void issueReset(event)}>
            <Field label="Account email">
              <TextInput type="email" value={resetEmail} onChange={(event) => setResetEmail(event.target.value)} required />
            </Field>
            <Button type="submit">Create reset link</Button>
          </form>
          {resetUrl ? (
            <p className="mt-3 break-all rounded-xl bg-[var(--raised)] p-3 text-sm">
              {resetUrl}
              <button className="mt-2 block font-semibold" onClick={() => void navigator.clipboard.writeText(resetUrl)}>
                Copy link
              </button>
            </p>
          ) : null}
          {data.pendingResets.length > 0 ? (
            <ul className="mt-3 space-y-1 text-xs text-[var(--muted)]">
              {data.pendingResets.map((item) => (
                <li key={item.id}>
                  {item.email} · expires {new Date(item.expiresAt).toLocaleString()}
                </li>
              ))}
            </ul>
          ) : null}
        </Card>
      </div>
      {notice ? <p className="mb-3 text-sm text-[var(--ink)]">{notice}</p> : null}
      <div className="overflow-x-auto rounded-2xl border border-[var(--line)] bg-[var(--card)]">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-[var(--line)] text-xs uppercase tracking-wide text-[var(--muted)]">
            <tr>
              <th className="px-4 py-3">Workspace</th>
              <th className="px-4 py-3">Owner</th>
              <th className="px-4 py-3">Records</th>
              <th className="px-4 py-3">Plan</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {data.workspaces.length === 0 ? (
              <tr>
                <td className="px-4 py-6 text-[var(--muted)]" colSpan={6}>
                  No workspaces yet.
                </td>
              </tr>
            ) : (
              data.workspaces.map((row) => (
                <WorkspaceRow key={row.id} row={row} onSave={save} />
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function WorkspaceRow({ row, onSave }: { row: Row; onSave: (row: Row, tier: PlanTier, status: PlanStatus) => Promise<void> }) {
  const [tier, setTier] = useState(row.planTier);
  const [status, setStatus] = useState(row.planStatus);
  return (
    <tr className="border-b border-[var(--line)] last:border-0">
      <td className="px-4 py-3">
        <p className="font-semibold">{row.name}</p>
        <p className="text-xs text-[var(--muted)]">
          {row.industryTemplate} · {row.currency}
        </p>
      </td>
      <td className="px-4 py-3">
        <p>{row.ownerName}</p>
        <p className="text-xs text-[var(--muted)]">{row.ownerEmail}</p>
      </td>
      <td className="px-4 py-3 text-xs text-[var(--muted)]">
        {row.members} people · {row.contacts} contacts · {row.deals} deals
      </td>
      <td className="px-4 py-3">
        <Select aria-label={`Plan for ${row.name}`} value={tier} onChange={(event) => setTier(event.target.value as PlanTier)}>
          {PLAN_TIERS.map((item) => (
            <option key={item} value={item}>
              {PLANS[item].name} · ${PLANS[item].priceUsd}
            </option>
          ))}
        </Select>
      </td>
      <td className="px-4 py-3">
        <Select aria-label={`Status for ${row.name}`} value={status} onChange={(event) => setStatus(event.target.value as PlanStatus)}>
          {PLAN_STATUSES.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </Select>
      </td>
      <td className="px-4 py-3">
        <Button variant="ghost" onClick={() => void onSave(row, tier, status)}>
          Save
        </Button>
      </td>
    </tr>
  );
}
