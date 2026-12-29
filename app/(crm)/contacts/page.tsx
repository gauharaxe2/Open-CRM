"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, downloadCsv } from "@/lib/client";
import { CONTACT_STATUSES, type ContactStatus } from "@/lib/types";
import { useSession } from "@/components/session";
import { useLoad } from "@/components/use-load";
import { Badge, Button, ErrorNote, Field, Modal, PageHeader, Select, TextInput } from "@/components/ui";
import { can } from "@/lib/permissions";

type Member = { userId: string; name: string; email: string };
type FieldDef = { key: string; label: string; type: "text" | "number" };
type ContactRow = {
  id: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  status: string;
  source: string;
  tags: string[];
  assigneeName: string;
};
type Payload = { contacts: ContactRow[]; fields: FieldDef[]; members: Member[]; sources: string[]; tags: string[] };

const tone: Record<string, "slate" | "sky" | "green" | "rose"> = {
  LEAD: "slate",
  ACTIVE: "sky",
  CUSTOMER: "green",
  LOST: "rose",
};

export default function ContactsPage() {
  const { role } = useSession();
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [status, setStatus] = useState("");
  const [source, setSource] = useState("");
  const [tag, setTag] = useState("");
  const [assigneeId, setAssigneeId] = useState("");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(q), 250);
    return () => clearTimeout(timer);
  }, [q]);

  const query = useMemo(() => {
    const params = new URLSearchParams();
    if (debounced) params.set("q", debounced);
    if (status) params.set("status", status);
    if (source) params.set("source", source);
    if (tag) params.set("tag", tag);
    if (assigneeId) params.set("assigneeId", assigneeId);
    return params.toString();
  }, [debounced, status, source, tag, assigneeId]);

  const { data, error: loadError, loading, reload } = useLoad<Payload>(`/api/contacts?${query}`);

  async function exportCsv() {
    setError("");
    try {
      await downloadCsv(`/api/contacts/export?${query}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed");
    }
  }

  async function importCsv(file: File) {
    setError("");
    setNotice("");
    const body = new FormData();
    body.append("file", file);
    try {
      const result = await api<{ created: number; skipped: number; errors: { row: number; message: string }[] }>("/api/contacts/import", {
        method: "POST",
        body,
      });
      setNotice(`Created ${result.created}. Skipped ${result.skipped}. ${result.errors.slice(0, 3).map((item) => `Row ${item.row}: ${item.message}`).join(" ")}`);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed");
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="People"
        title="Contacts"
        description="Search and filter stay inside this workspace. Import and export use the same list."
        actions={
          <>
            <Button variant="ghost" onClick={() => void exportCsv()}>
              Export CSV
            </Button>
            <label className="inline-flex cursor-pointer items-center rounded-xl border border-[var(--line-strong)] bg-[var(--card)] px-3.5 py-2.5 text-sm font-semibold">
              Import CSV
              <input
                className="sr-only"
                type="file"
                accept=".csv,text/csv"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void importCsv(file);
                  event.target.value = "";
                }}
              />
            </label>
            <Button onClick={() => setOpen(true)}>New contact</Button>
          </>
        }
      />
      <div className="mb-4 grid gap-2 sm:grid-cols-5">
        <TextInput placeholder="Search name, phone, company" value={q} onChange={(event) => setQ(event.target.value)} aria-label="Search contacts" />
        <Select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="Status">
          <option value="">All statuses</option>
          {CONTACT_STATUSES.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </Select>
        <Select value={source} onChange={(event) => setSource(event.target.value)} aria-label="Source">
          <option value="">All sources</option>
          {data?.sources.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </Select>
        <Select value={tag} onChange={(event) => setTag(event.target.value)} aria-label="Tag">
          <option value="">All tags</option>
          {data?.tags.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </Select>
        <Select value={assigneeId} onChange={(event) => setAssigneeId(event.target.value)} aria-label="Assignee">
          <option value="">All assignees</option>
          {data?.members.map((member) => (
            <option key={member.userId} value={member.userId}>
              {member.name}
            </option>
          ))}
        </Select>
      </div>
      <ErrorNote message={error || loadError} />
      {notice ? <p className="mb-3 text-sm text-[#4ade80]">{notice}</p> : null}
      <p className="mb-3 text-xs text-[var(--muted)]">
        <a className="font-semibold text-[var(--ink)]" href="/api/contacts/sample" download="sample-contacts.csv">
          Download a sample CSV
        </a>
      </p>
      <div className="overflow-x-auto rounded-2xl border border-[var(--line)] bg-[var(--card)]">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-[var(--line)] text-xs uppercase tracking-wide text-[var(--muted)]">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Phone</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Source</th>
              <th className="px-4 py-3">Assignee</th>
              <th className="px-4 py-3"> </th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td className="px-4 py-6 text-[var(--muted)]" colSpan={6}>
                  Loading contacts…
                </td>
              </tr>
            ) : data?.contacts.length ? (
              data.contacts.map((contact) => (
                <tr key={contact.id} className="border-b border-[var(--line)] last:border-0">
                  <td className="px-4 py-3">
                    <Link href={`/contacts/${contact.id}`} className="font-semibold text-[var(--ink)]">
                      {contact.name}
                    </Link>
                    <p className="text-xs text-[var(--muted)]">{contact.company || contact.email}</p>
                  </td>
                  <td className="px-4 py-3 tabular-nums">{contact.phone || "—"}</td>
                  <td className="px-4 py-3">
                    <Badge tone={tone[contact.status] || "slate"}>{contact.status}</Badge>
                  </td>
                  <td className="px-4 py-3">{contact.source || "—"}</td>
                  <td className="px-4 py-3">{contact.assigneeName || "Unassigned"}</td>
                  <td className="px-4 py-3">
                    {can(role, "delete") ? (
                      <button
                        className="text-sm font-semibold text-[#9f1239]"
                        onClick={() => {
                          if (!window.confirm(`Delete ${contact.name}?`)) return;
                          void api(`/api/contacts/${contact.id}`, { method: "DELETE" })
                            .then(() => reload())
                            .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not delete"));
                        }}
                      >
                        Delete
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td className="px-4 py-6 text-[var(--muted)]" colSpan={6}>
                  No contacts match these filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {data ? (
        <ContactModal
          open={open}
          fields={data.fields}
          members={data.members}
          onClose={() => setOpen(false)}
          onSaved={() => {
            setOpen(false);
            void reload();
          }}
        />
      ) : null}
    </div>
  );
}

function ContactModal({
  open,
  fields,
  members,
  onClose,
  onSaved,
}: {
  open: boolean;
  fields: FieldDef[];
  members: Member[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({ name: "", email: "", phone: "", company: "", status: "LEAD" as ContactStatus, source: "WhatsApp", tags: "", assigneeId: "" });
  const [custom, setCustom] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      await api("/api/contacts", {
        method: "POST",
        body: JSON.stringify({ ...form, assigneeId: form.assigneeId || null, custom }),
      });
      setForm({ name: "", email: "", phone: "", company: "", status: "LEAD", source: "WhatsApp", tags: "", assigneeId: "" });
      setCustom({});
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal open={open} title="New contact" onClose={onClose}>
      <form className="space-y-3" onSubmit={(event) => void save(event)}>
        <Field label="Name">
          <TextInput value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Email">
            <TextInput type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
          </Field>
          <Field label="Phone" hint="Include the country code, for example 923001112233">
            <TextInput value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
          </Field>
          <Field label="Company">
            <TextInput value={form.company} onChange={(event) => setForm({ ...form, company: event.target.value })} />
          </Field>
          <Field label="Status">
            <Select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value as ContactStatus })}>
              {CONTACT_STATUSES.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </Select>
          </Field>
          <Field label="Source">
            <TextInput value={form.source} onChange={(event) => setForm({ ...form, source: event.target.value })} list="sources" />
          </Field>
          <Field label="Tags" hint="Comma separated">
            <TextInput value={form.tags} onChange={(event) => setForm({ ...form, tags: event.target.value })} />
          </Field>
        </div>
        <Field label="Assignee">
          <Select value={form.assigneeId} onChange={(event) => setForm({ ...form, assigneeId: event.target.value })}>
            <option value="">Unassigned</option>
            {members.map((member) => (
              <option key={member.userId} value={member.userId}>
                {member.name}
              </option>
            ))}
          </Select>
        </Field>
        {fields.map((field) => (
          <Field key={field.key} label={field.label}>
            <TextInput
              type={field.type === "number" ? "number" : "text"}
              value={custom[field.key] || ""}
              onChange={(event) => setCustom({ ...custom, [field.key]: event.target.value })}
            />
          </Field>
        ))}
        <datalist id="sources">
          {["WhatsApp", "Facebook", "Instagram", "Referral", "Walk-in", "Website", "Cold call", "OLX"].map((item) => (
            <option key={item} value={item} />
          ))}
        </datalist>
        <ErrorNote message={error} />
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save contact"}
        </Button>
      </form>
    </Modal>
  );
}
