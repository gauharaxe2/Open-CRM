"use client";

import Link from "next/link";
import { useState } from "react";
import { useSession } from "@/components/session";
import { useLoad } from "@/components/use-load";
import { Button, ErrorNote, Field, Loading, Modal, PageHeader, Select, TextInput } from "@/components/ui";
import { api } from "@/lib/client";
import { money } from "@/lib/format";
import { can } from "@/lib/permissions";
import type { Currency } from "@/lib/types";

type Stage = { id: string; name: string; color: string; kind: string };
type Deal = {
  id: string;
  title: string;
  amount: number;
  stageId: string;
  contactId: string;
  contactName: string;
  assigneeId: string | null;
  assigneeName: string;
};
type Payload = {
  stages: Stage[];
  deals: Deal[];
  contacts: { id: string; name: string }[];
  members: { userId: string; name: string }[];
  currency: Currency;
};

type CoachDesk = {
  enabled: boolean;
  radar: { dealId: string; title: string; score: number; contactName: string }[];
};

export default function PipelinePage() {
  const { role } = useSession();
  const { data, error, loading, reload, setData } = useLoad<Payload>("/api/deals");
  const coach = useLoad<CoachDesk>("/api/coach");
  const [dragging, setDragging] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Deal | null>(null);
  const [notice, setNotice] = useState("");

  async function move(id: string, stageId: string) {
    if (!data) return;
    const previous = data.deals;
    setData({ ...data, deals: data.deals.map((deal) => (deal.id === id ? { ...deal, stageId } : deal)) });
    try {
      await api(`/api/deals/${id}`, { method: "PATCH", body: JSON.stringify({ stageId }) });
    } catch (err) {
      setData({ ...data, deals: previous });
      setNotice(err instanceof Error ? err.message : "Could not move the deal");
    }
  }

  if (loading) return <Loading label="Loading pipeline" />;
  if (error || !data) return <ErrorNote message={error || "Could not load"} />;

  return (
    <div>
      <PageHeader
        eyebrow="Board"
        title="Pipeline"
        description="Drag a card, or use the stage menu on each deal. Totals use this workspace currency."
        actions={<Button onClick={() => setOpen(true)}>New deal</Button>}
      />
      <ErrorNote message={notice} />
      {coach.data?.enabled ? (
        <div className="mb-4 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4">
          <h2 className="font-semibold">Stale-lead radar</h2>
          {coach.data.radar.length === 0 ? (
            <p className="mt-2 text-sm text-[var(--muted)]">No quiet deals right now.</p>
          ) : (
            <ul className="mt-2 space-y-1 text-sm">
              {coach.data.radar.map((item) => (
                <li key={item.dealId}>
                  <Link href={`/deals/${item.dealId}`} className="font-semibold text-[#ff4d57]">
                    {item.title}
                  </Link>{" "}
                  · {item.contactName} · {item.score}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
      <div className="flex gap-3 overflow-x-auto pb-4">
        {data.stages.map((stage) => {
          const cards = data.deals.filter((deal) => deal.stageId === stage.id);
          const total = cards.reduce((sum, deal) => sum + deal.amount, 0);
          return (
            <section
              key={stage.id}
              className="w-[280px] shrink-0 rounded-2xl border border-[var(--line)] bg-[var(--raised)]"
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                const id = event.dataTransfer.getData("text/plain") || dragging;
                if (id) void move(id, stage.id);
                setDragging(null);
              }}
            >
              <header className="border-b border-[var(--line)] px-3 py-3" style={{ borderTop: `3px solid ${stage.color}` }}>
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold">{stage.name}</h2>
                  <span className="text-xs text-[var(--muted)]">{cards.length}</span>
                </div>
                <p className="mt-1 text-sm font-semibold tabular-nums text-[var(--ink)]">{money(total, data.currency)}</p>
              </header>
              <div className="space-y-2 p-2">
                {cards.map((deal) => (
                  <article key={deal.id} className="rounded-xl border border-[var(--line)] bg-[var(--card)] p-3 shadow-sm">
                    <div
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.setData("text/plain", deal.id);
                        event.dataTransfer.effectAllowed = "move";
                        setDragging(deal.id);
                      }}
                      className="cursor-grab"
                    >
                      <h3 className="text-sm font-semibold">
                        <Link href={`/deals/${deal.id}`}>{deal.title}</Link>
                      </h3>
                      <p className="text-xs text-[var(--muted)]">{deal.contactName}</p>
                      <p className="mt-1 text-sm tabular-nums">{money(deal.amount, data.currency)}</p>
                      <p className="text-xs text-[var(--muted)]">{deal.assigneeName || "Unassigned"}</p>
                    </div>
                    <label className="mt-2 block text-xs text-[var(--muted)]">
                      Move to
                      <select
                        className="mt-1 w-full rounded-lg border border-[var(--line-strong)] bg-[var(--card)] px-2 py-1.5 text-sm"
                        aria-label={`Move ${deal.title} to another stage`}
                        value={deal.stageId}
                        onChange={(event) => void move(deal.id, event.target.value)}
                      >
                        {data.stages.map((option) => (
                          <option key={option.id} value={option.id}>
                            {option.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button className="mt-2 text-xs font-semibold text-[#ff4d57]" onClick={() => setEditing(deal)}>
                      Edit
                    </button>
                  </article>
                ))}
                {cards.length === 0 ? <p className="px-1 py-4 text-center text-xs text-[var(--muted)]">No deals</p> : null}
              </div>
            </section>
          );
        })}
      </div>
      <DealModal
        open={open || Boolean(editing)}
        title={editing ? "Edit deal" : "New deal"}
        deal={editing}
        data={data}
        canDelete={can(role, "delete")}
        onClose={() => {
          setOpen(false);
          setEditing(null);
        }}
        onSaved={() => {
          setOpen(false);
          setEditing(null);
          void reload();
        }}
      />
    </div>
  );
}

function DealModal({
  open,
  title,
  deal,
  data,
  canDelete,
  onClose,
  onSaved,
}: {
  open: boolean;
  title: string;
  deal: Deal | null;
  data: Payload;
  canDelete: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {
      title: form.get("title"),
      contactId: form.get("contactId"),
      stageId: form.get("stageId"),
      amount: form.get("amount"),
      assigneeId: form.get("assigneeId") || null,
    };
    setPending(true);
    setError("");
    try {
      if (deal) await api(`/api/deals/${deal.id}`, { method: "PATCH", body: JSON.stringify(payload) });
      else await api("/api/deals", { method: "POST", body: JSON.stringify(payload) });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setPending(false);
    }
  }

  async function remove() {
    if (!deal) return;
    await api(`/api/deals/${deal.id}`, { method: "DELETE" });
    onSaved();
  }

  return (
    <Modal open={open} title={title} onClose={onClose}>
      <form key={deal?.id || "new"} className="space-y-3" onSubmit={(event) => void save(event)}>
        <Field label="Title">
          <TextInput name="title" defaultValue={deal?.title || ""} required />
        </Field>
        <Field label="Contact">
          <Select name="contactId" defaultValue={deal?.contactId || data.contacts[0]?.id || ""} required>
            {data.contacts.map((contact) => (
              <option key={contact.id} value={contact.id}>
                {contact.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Stage">
          <Select name="stageId" defaultValue={deal?.stageId || data.stages[0]?.id}>
            {data.stages.map((stage) => (
              <option key={stage.id} value={stage.id}>
                {stage.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={`Amount (${data.currency})`}>
          <TextInput name="amount" type="number" min="0" step="1" defaultValue={deal?.amount ?? 0} required />
        </Field>
        <Field label="Assignee">
          <Select name="assigneeId" defaultValue={deal?.assigneeId || ""}>
            <option value="">Unassigned</option>
            {data.members.map((member) => (
              <option key={member.userId} value={member.userId}>
                {member.name}
              </option>
            ))}
          </Select>
        </Field>
        <ErrorNote message={error} />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : "Save deal"}
          </Button>
          {deal && canDelete ? (
            <Button variant="danger" onClick={() => void remove()}>
              Delete
            </Button>
          ) : null}
        </div>
      </form>
    </Modal>
  );
}
