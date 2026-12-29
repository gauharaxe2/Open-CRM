"use client";

import Link from "next/link";
import { useSession } from "@/components/session";
import { useLoad } from "@/components/use-load";
import { Badge, Card, ErrorNote, Loading, PageHeader } from "@/components/ui";
import { api } from "@/lib/client";
import { can } from "@/lib/permissions";
import { useState } from "react";

type Lead = {
  id: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  source: string;
  assigneeName: string;
};

export default function LeadsPage() {
  const { role } = useSession();
  const { data, error, loading, reload } = useLoad<{ contacts: Lead[] }>("/api/contacts?status=LEAD");
  const [notice, setNotice] = useState("");

  if (loading) return <Loading label="Loading leads" />;
  if (error || !data) return <ErrorNote message={error || "Could not load leads"} />;

  return (
    <div>
      <PageHeader eyebrow="Sales" title="Leads" description="Contacts marked as leads. Open a lead to follow up, or remove one that should not stay on the desk." />
      {notice ? <p className="mb-3 text-sm text-[#9f1239]">{notice}</p> : null}
      <Card>
        {data.contacts.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">No leads right now. New contacts saved as leads show up here.</p>
        ) : (
          <ul className="divide-y divide-[var(--line)]">
            {data.contacts.map((lead) => (
              <li key={lead.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <Link href={`/contacts/${lead.id}`} className="font-semibold text-[var(--ink)]">
                    {lead.name}
                  </Link>
                  <p className="text-xs text-[var(--muted)]">
                    {lead.company || lead.email || lead.phone || "No contact details"}
                    {lead.source ? ` · ${lead.source}` : ""}
                    {lead.assigneeName ? ` · ${lead.assigneeName}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge tone="slate">LEAD</Badge>
                  {can(role, "delete") ? (
                    <button
                      className="text-sm font-semibold text-[#9f1239]"
                      onClick={() => {
                        if (!window.confirm(`Delete ${lead.name}?`)) return;
                        void api(`/api/contacts/${lead.id}`, { method: "DELETE" })
                          .then(() => reload())
                          .catch((err: unknown) => setNotice(err instanceof Error ? err.message : "Could not delete"));
                      }}
                    >
                      Delete
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
