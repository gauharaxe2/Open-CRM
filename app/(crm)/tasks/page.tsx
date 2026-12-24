"use client";

import { useMemo, useState } from "react";
import { useSession } from "@/components/session";
import { useLoad } from "@/components/use-load";
import { Badge, Button, ErrorNote, Field, Loading, Modal, PageHeader, Select, TextArea, TextInput } from "@/components/ui";
import { api } from "@/lib/client";
import { dayKey, formatWhen, todayKey } from "@/lib/format";
import { can } from "@/lib/permissions";
import { PRIORITIES, type Priority } from "@/lib/types";

type Task = {
  id: string;
  title: string;
  details: string;
  dueAt: string;
  priority: Priority;
  status: "OPEN" | "DONE";
  contactId: string | null;
  dealId: string | null;
  assigneeId: string | null;
  contactName: string;
  dealTitle: string;
  assigneeName: string;
};
type Payload = {
  tasks: Task[];
  contacts: { id: string; name: string }[];
  deals: { id: string; title: string; contactId: string }[];
  members: { userId: string; name: string }[];
  timezone: string;
};

const FILTERS = ["today", "overdue", "upcoming", "completed"] as const;
type Filter = (typeof FILTERS)[number];

function bucket(task: Task, timeZone: string): Filter {
  if (task.status === "DONE") return "completed";
  const due = dayKey(task.dueAt, timeZone);
  const today = todayKey(timeZone);
  if (due < today) return "overdue";
  if (due === today) return "today";
  return "upcoming";
}

export default function TasksPage() {
  const { role } = useSession();
  const { data, error, loading, reload } = useLoad<Payload>("/api/tasks");
  const [filter, setFilter] = useState<Filter>("today");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);

  const counts = useMemo(() => {
    const base = { today: 0, overdue: 0, upcoming: 0, completed: 0 };
    data?.tasks.forEach((task) => {
      base[bucket(task, data.timezone)] += 1;
    });
    return base;
  }, [data]);

  if (loading) return <Loading label="Loading tasks" />;
  if (error || !data) return <ErrorNote message={error || "Could not load"} />;
  const rows = data.tasks.filter((task) => bucket(task, data.timezone) === filter);

  async function toggle(task: Task) {
    await api(`/api/tasks/${task.id}`, {
      method: "PATCH",
      body: JSON.stringify({ status: task.status === "DONE" ? "OPEN" : "DONE" }),
    });
    await reload();
  }

  return (
    <div>
      <PageHeader eyebrow="Follow-up" title="Tasks" description="Today, overdue, and upcoming use the workspace timezone." actions={<Button onClick={() => setOpen(true)}>New task</Button>} />
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((item) => (
          <button
            key={item}
            onClick={() => setFilter(item)}
            className={`rounded-full px-3 py-1.5 text-sm font-semibold capitalize ${filter === item ? "bg-[#e11d2e] text-white" : "bg-[var(--card)] text-[var(--ink)]"}`}
          >
            {item} · {counts[item]}
          </button>
        ))}
      </div>
      <ul className="space-y-2">
        {rows.map((task) => (
          <li key={task.id} className="flex flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4 sm:flex-row sm:items-center sm:justify-between">
            <label className="flex items-start gap-3">
              <input type="checkbox" className="mt-1" checked={task.status === "DONE"} onChange={() => void toggle(task)} aria-label={`Complete ${task.title}`} />
              <span>
                <span className="block font-semibold">{task.title}</span>
                <span className="text-xs text-[var(--muted)]">
                  {formatWhen(task.dueAt, data.timezone)}
                  {task.contactName ? ` · ${task.contactName}` : ""}
                  {task.dealTitle ? ` · ${task.dealTitle}` : ""}
                  {task.assigneeName ? ` · ${task.assigneeName}` : ""}
                </span>
              </span>
            </label>
            <div className="flex items-center gap-2">
              <Badge tone={task.priority === "HIGH" ? "rose" : task.priority === "MEDIUM" ? "gold" : "slate"}>{task.priority}</Badge>
              <button className="text-sm font-semibold text-[#ff4d57]" onClick={() => setEditing(task)}>
                Edit
              </button>
              {can(role, "delete") ? (
                <button
                  className="text-sm text-[#9f1239]"
                  onClick={() => {
                    if (!window.confirm(`Delete ${task.title}?`)) return;
                    void api(`/api/tasks/${task.id}`, { method: "DELETE" }).then(() => reload());
                  }}
                >
                  Delete
                </button>
              ) : null}
            </div>
          </li>
        ))}
        {rows.length === 0 ? <li className="text-sm text-[var(--muted)]">Nothing in {filter}.</li> : null}
      </ul>
      <TaskModal
        open={open || Boolean(editing)}
        task={editing}
        data={data}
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

function localInput(iso: string, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const hour = map.hour === "24" ? "00" : map.hour;
  return `${map.year}-${map.month}-${map.day}T${hour}:${map.minute}`;
}

function TaskModal({
  open,
  task,
  data,
  onClose,
  onSaved,
}: {
  open: boolean;
  task: Task | null;
  data: Payload;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [error, setError] = useState("");
  const fallback = `${todayKey(data.timezone)}T09:00`;

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = {
      title: form.get("title"),
      details: form.get("details"),
      dueAt: form.get("dueAt"),
      priority: form.get("priority"),
      contactId: form.get("contactId") || null,
      dealId: form.get("dealId") || null,
      assigneeId: form.get("assigneeId") || null,
    };
    setError("");
    try {
      if (task) await api(`/api/tasks/${task.id}`, { method: "PATCH", body: JSON.stringify(payload) });
      else await api("/api/tasks", { method: "POST", body: JSON.stringify(payload) });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    }
  }

  return (
    <Modal open={open} title={task ? "Edit task" : "New task"} onClose={onClose}>
      <form key={task?.id || "new"} className="space-y-3" onSubmit={(event) => void save(event)}>
        <Field label="Title">
          <TextInput name="title" defaultValue={task?.title || ""} required />
        </Field>
        <Field label="Details">
          <TextArea name="details" defaultValue={task?.details || ""} />
        </Field>
        <Field label="Due">
          <TextInput name="dueAt" type="datetime-local" defaultValue={task ? localInput(task.dueAt, data.timezone) : fallback} required />
        </Field>
        <Field label="Priority">
          <Select name="priority" defaultValue={task?.priority || "MEDIUM"}>
            {PRIORITIES.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </Select>
        </Field>
        <Field label="Contact">
          <Select name="contactId" defaultValue={task?.contactId || ""}>
            <option value="">None</option>
            {data.contacts.map((contact) => (
              <option key={contact.id} value={contact.id}>
                {contact.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Deal">
          <Select name="dealId" defaultValue={task?.dealId || ""}>
            <option value="">None</option>
            {data.deals.map((deal) => (
              <option key={deal.id} value={deal.id}>
                {deal.title}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Assignee">
          <Select name="assigneeId" defaultValue={task?.assigneeId || ""}>
            <option value="">Unassigned</option>
            {data.members.map((member) => (
              <option key={member.userId} value={member.userId}>
                {member.name}
              </option>
            ))}
          </Select>
        </Field>
        <ErrorNote message={error} />
        <Button type="submit">Save task</Button>
      </form>
    </Modal>
  );
}
