"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { MessageStudio } from "@/components/message-studio";
import { useSession } from "@/components/session";
import { Badge, Button, Card, ErrorNote, Field, Loading, Select, TextArea, TextInput } from "@/components/ui";
import { api } from "@/lib/client";
import { formatWhen, money } from "@/lib/format";
import { can } from "@/lib/permissions";
import { CONTACT_STATUSES, type ContactStatus, type Currency, type WhatsTemplate } from "@/lib/types";

type FieldDef = { key: string; label: string; type: "text" | "number" };
type Member = { userId: string; name: string };
type Bundle = {
  contact: {
    id: string;
    name: string;
    email: string;
    phone: string;
    company: string;
    status: ContactStatus;
    source: string;
    tags: string[];
    assigneeId: string | null;
    custom: Record<string, string>;
  };
  notes: { id: string; body: string; createdAt: string; authorName: string; authorId: string }[];
  deals: { id: string; title: string; amount: number; contactId: string; stageId: string }[];
  tasks: { id: string; title: string; status: string; dueAt: string }[];
  fields: FieldDef[];
  templates: WhatsTemplate[];
  members: Member[];
  stages: { id: string; name: string }[];
  currency: Currency;
};

export default function ContactDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { role, workspace, user } = useSession();
  const [bundle, setBundle] = useState<Bundle | null>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);

  async function load() {
    try {
      setBundle(await api<Bundle>(`/api/contacts/${params.id}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Contact not found");
    }
  }

  useEffect(() => {
    let active = true;
    api<Bundle>(`/api/contacts/${params.id}`)
      .then((value) => {
        if (active) setBundle(value);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Contact not found");
      });
    return () => {
      active = false;
    };
  }, [params.id]);

  if (error && !bundle) return <ErrorNote message={error} />;
  if (!bundle || !workspace) return <Loading label="Opening contact" />;
  const record = bundle;
  const contact = record.contact;
  const stageName = (id: string) => record.stages.find((stage) => stage.id === id)?.name || "";

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const custom: Record<string, string> = {};
    record.fields.forEach((field) => {
      custom[field.key] = String(form.get(`custom_${field.key}`) || "");
    });
    setPending(true);
    setError("");
    try {
      await api(`/api/contacts/${contact.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: form.get("name"),
          email: form.get("email"),
          phone: form.get("phone"),
          company: form.get("company"),
          status: form.get("status"),
          source: form.get("source"),
          tags: form.get("tags"),
          assigneeId: form.get("assigneeId") || null,
          custom,
        }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setPending(false);
    }
  }

  async function addNote(event: React.FormEvent) {
    event.preventDefault();
    if (!note.trim()) return;
    await api("/api/notes", { method: "POST", body: JSON.stringify({ contactId: contact.id, body: note }) });
    setNote("");
    await load();
  }

  async function remove() {
    if (!window.confirm(`Remove ${contact.name} and linked deals?`)) return;
    await api(`/api/contacts/${contact.id}`, { method: "DELETE" });
    router.push("/contacts");
  }

  return (
    <div>
      <Link href="/contacts" className="text-sm font-semibold text-[#ff4d57]">
        Back to contacts
      </Link>
      <div className="mt-3 grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <form className="space-y-3" onSubmit={(event) => void save(event)}>
            <Field label="Name">
              <TextInput name="name" defaultValue={contact.name} required />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Email">
                <TextInput name="email" type="email" defaultValue={contact.email} />
              </Field>
              <Field label="Phone">
                <TextInput name="phone" defaultValue={contact.phone} />
              </Field>
              <Field label="Company">
                <TextInput name="company" defaultValue={contact.company} />
              </Field>
              <Field label="Status">
                <Select name="status" defaultValue={contact.status}>
                  {CONTACT_STATUSES.map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </Select>
              </Field>
              <Field label="Source">
                <TextInput name="source" defaultValue={contact.source} />
              </Field>
              <Field label="Tags">
                <TextInput name="tags" defaultValue={contact.tags.join(", ")} />
              </Field>
            </div>
            <Field label="Assignee">
              <Select name="assigneeId" defaultValue={contact.assigneeId || ""}>
                <option value="">Unassigned</option>
                {bundle.members.map((member) => (
                  <option key={member.userId} value={member.userId}>
                    {member.name}
                  </option>
                ))}
              </Select>
            </Field>
            {bundle.fields.map((field) => (
              <Field key={field.key} label={field.label}>
                <TextInput name={`custom_${field.key}`} type={field.type === "number" ? "number" : "text"} defaultValue={contact.custom[field.key] || ""} />
              </Field>
            ))}
            <ErrorNote message={error} />
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={pending}>
                {pending ? "Saving…" : "Save changes"}
              </Button>
              {can(role, "delete") ? (
                <Button variant="danger" onClick={() => void remove()}>
                  Delete contact
                </Button>
              ) : null}
            </div>
          </form>
        </Card>
        <div className="space-y-4">
          <Card>
            <h2 className="font-semibold text-[var(--ink)]">WhatsApp</h2>
            <div className="mt-3">
              <MessageStudio
                contacts={[{ id: contact.id, name: contact.name, phone: contact.phone, company: contact.company }]}
                contactId={contact.id}
                deals={bundle.deals}
                templates={bundle.templates}
                currency={bundle.currency}
              />
            </div>
          </Card>
          <Card>
            <h2 className="font-semibold text-[var(--ink)]">Deals</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {bundle.deals.map((deal) => (
                <li key={deal.id} className="flex items-center justify-between gap-3">
                  <span>
                    <Link href={`/deals/${deal.id}`}>{deal.title}</Link>
                    <span className="block text-xs text-[var(--muted)]">{stageName(deal.stageId)}</span>
                  </span>
                  <span className="tabular-nums">{money(deal.amount, bundle.currency)}</span>
                </li>
              ))}
              {bundle.deals.length === 0 ? <li className="text-[var(--muted)]">No deals yet.</li> : null}
            </ul>
            {bundle.tasks.length > 0 ? (
              <div className="mt-4 border-t border-[var(--line)] pt-3">
                <h3 className="text-sm font-semibold">Tasks</h3>
                <ul className="mt-2 space-y-1 text-sm">
                  {bundle.tasks.map((task) => (
                    <li key={task.id} className="flex justify-between gap-2">
                      <span>{task.title}</span>
                      <Badge tone={task.status === "DONE" ? "green" : "slate"}>{formatWhen(task.dueAt, workspace.timezone)}</Badge>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </Card>
        </div>
      </div>
      <Card className="mt-4">
        <h2 className="font-semibold text-[var(--ink)]">Notes</h2>
        <form className="mt-3 flex flex-col gap-2 sm:flex-row" onSubmit={(event) => void addNote(event)}>
          <TextArea value={note} onChange={(event) => setNote(event.target.value)} placeholder="What happened?" />
          <Button type="submit">Add note</Button>
        </form>
        <ul className="mt-4 space-y-3">
          {bundle.notes.map((item) => (
            <li key={item.id} className="rounded-xl bg-[var(--raised)] px-3 py-2">
              <p className="text-sm">{item.body}</p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                {item.authorName} · {formatWhen(item.createdAt, workspace.timezone)}
                {item.authorId === user.id || can(role, "delete") ? (
                  <button
                    className="ml-2 font-semibold"
                    onClick={() => void api(`/api/notes/${item.id}`, { method: "DELETE" }).then(load)}
                  >
                    Delete
                  </button>
                ) : null}
              </p>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
