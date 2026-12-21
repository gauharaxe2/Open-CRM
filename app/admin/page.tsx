"use client";

import { useState } from "react";
import { useLoad } from "@/components/use-load";
import { Button, ErrorNote, Loading, PageHeader, Select } from "@/components/ui";
import { api } from "@/lib/client";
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

type Payload = { stats: { workspaces: number; users: number; contacts: number; deals: number }; workspaces: Row[] };

export default function AdminPage() {
  const { data, error, loading, reload } = useLoad<Payload>("/api/admin/overview");
  const [notice, setNotice] = useState("");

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

  const cards = [
    ["Workspaces", data.stats.workspaces],
    ["Users", data.stats.users],
    ["Contacts", data.stats.contacts],
    ["Deals", data.stats.deals],
  ] as const;

  return (
    <div>
      <PageHeader eyebrow="Super admin" title="All workspaces" description="Change a plan label or pause a workspace. This screen does not bill anyone." />
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        {cards.map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-[#2c2c2c] bg-[#141414] p-4">
            <p className="text-xs uppercase tracking-wide text-[#a3a3a3]">{label}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
          </div>
        ))}
      </div>
      {notice ? <p className="mb-3 text-sm text-[#f5f5f5]">{notice}</p> : null}
      <div className="overflow-x-auto rounded-2xl border border-[#2c2c2c] bg-[#141414]">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-[#2c2c2c] text-xs uppercase tracking-wide text-[#a3a3a3]">
            <tr>
              <th className="px-4 py-3">Workspace</th>
              <th className="px-4 py-3">Owner</th>
              <th className="px-4 py-3">Records</th>
              <th className="px-4 py-3">Plan label</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {data.workspaces.map((row) => (
              <WorkspaceRow key={row.id} row={row} onSave={save} />
            ))}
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
    <tr className="border-b border-[#242424] last:border-0">
      <td className="px-4 py-3">
        <p className="font-semibold">{row.name}</p>
        <p className="text-xs text-[#a3a3a3]">
          {row.industryTemplate} · {row.currency}
        </p>
      </td>
      <td className="px-4 py-3">
        <p>{row.ownerName}</p>
        <p className="text-xs text-[#a3a3a3]">{row.ownerEmail}</p>
      </td>
      <td className="px-4 py-3 text-xs text-[#a3a3a3]">
        {row.members} people · {row.contacts} contacts · {row.deals} deals
      </td>
      <td className="px-4 py-3">
        <Select aria-label={`Plan for ${row.name}`} value={tier} onChange={(event) => setTier(event.target.value as PlanTier)}>
          {PLAN_TIERS.map((item) => (
            <option key={item}>{item}</option>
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
