"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useSession } from "@/components/session";
import { Badge, Button, Card, ErrorNote, Field, Loading, PageHeader, Select, TextArea, TextInput } from "@/components/ui";
import { api } from "@/lib/client";
import { can } from "@/lib/permissions";
import { INBOX_CHANNELS, type ConversationStatus, type InboxChannel } from "@/lib/types";

type ConversationRow = {
  id: string;
  channel: InboxChannel;
  status: ConversationStatus;
  contactName: string;
  lastPreview: string;
  unread: boolean;
  assigneeName: string;
  slaBreached: boolean;
  slaMinutes: number;
  slaWaiting: boolean;
  aiPaused: boolean;
};

type InboxPayload = {
  conversations: ConversationRow[];
  members: { userId: string; name: string }[];
  settings: {
    autoAssign: boolean;
    assignMode: "round_robin" | "least_busy";
    slaMinutes: number;
    bookingUrl: string;
    paymentUrl: string;
    widgetGreeting: string;
  };
  savedReplies: { id: string; title: string; body: string }[];
  allowedChannels: InboxChannel[];
  features: { omnichannel: boolean; aiCopilot: boolean; aiAgent: boolean };
  widget: { script: string; iframe: string; page: string };
  diagnostics: { openaiConfigured: boolean; whatsappConfigured: boolean };
};

type ThreadPayload = {
  conversation: ConversationRow & { contactId: string; dealId: string | null; dealTitle: string; contactPhone: string; contactEmail: string; assigneeId: string | null };
  messages: { id: string; direction: string; kind: string; body: string; authorName: string; createdAt: string; transcript: string | null }[];
  members: { userId: string; name: string }[];
  savedReplies: { id: string; title: string; body: string }[];
};

const CHANNEL_LABEL: Record<InboxChannel, string> = {
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  messenger: "Messenger",
  email: "Email",
  webchat: "Web chat",
};

export default function InboxPage() {
  const { role } = useSession();
  const admin = can(role, "workspace");
  const [filters, setFilters] = useState({ q: "", channel: "", status: "", unread: "", assigneeId: "" });
  const [data, setData] = useState<InboxPayload | null>(null);
  const [thread, setThread] = useState<ThreadPayload | null>(null);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [reply, setReply] = useState("");
  const [note, setNote] = useState("");
  const [notice, setNotice] = useState("");
  const query = useMemo(() => {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([key, value]) => {
      if (value) params.set(key, value);
    });
    return `/api/inbox?${params.toString()}`;
  }, [filters]);

  async function reload() {
    const payload = await api<InboxPayload>(query);
    setData(payload);
    if (selected) setThread(await api<ThreadPayload>(`/api/inbox/conversations/${selected}`));
  }

  useEffect(() => {
    let active = true;
    api<InboxPayload>(query)
      .then((payload) => {
        if (!active) return;
        setData(payload);
        setError("");
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Could not load inbox");
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [query]);

  async function openThread(id: string) {
    setSelected(id);
    setThread(await api<ThreadPayload>(`/api/inbox/conversations/${id}`));
    await reload();
  }

  if (loading && !data) return <Loading label="Loading inbox" />;
  if (error && !data) return <ErrorNote message={error} />;
  if (!data) return <ErrorNote message="Could not load inbox" />;

  return (
    <div>
      <PageHeader
        eyebrow="Conversations"
        title="Inbox"
        description="WhatsApp, Instagram, Messenger, email, and website chat in one team inbox. Internal notes stay off the customer thread."
      />
      {notice ? <p className="mb-3 text-sm">{notice}</p> : null}
      <ErrorNote message={error} />
      <div className="mb-4 flex flex-wrap gap-2">
        <button className={`rounded-full px-3 py-1 text-sm ${filters.channel === "" ? "bg-[#e11d2e] text-white" : "bg-[var(--raised)]"}`} onClick={() => setFilters({ ...filters, channel: "" })}>
          All channels
        </button>
        {INBOX_CHANNELS.map((channel) => (
          <button
            key={channel}
            className={`rounded-full px-3 py-1 text-sm ${filters.channel === channel ? "bg-[#e11d2e] text-white" : "bg-[var(--raised)]"}`}
            onClick={() => setFilters({ ...filters, channel })}
          >
            {CHANNEL_LABEL[channel]}
            {!data.allowedChannels.includes(channel) ? " · upgrade" : ""}
          </button>
        ))}
      </div>
      <div className="mb-4 grid gap-2 md:grid-cols-4">
        <TextInput placeholder="Search conversations" value={filters.q} onChange={(event) => setFilters({ ...filters, q: event.target.value })} />
        <Select value={filters.status} onChange={(event) => setFilters({ ...filters, status: event.target.value })}>
          <option value="">All statuses</option>
          <option value="open">Open</option>
          <option value="pending">Pending</option>
          <option value="resolved">Resolved</option>
        </Select>
        <Select value={filters.unread} onChange={(event) => setFilters({ ...filters, unread: event.target.value })}>
          <option value="">Read and unread</option>
          <option value="1">Unread</option>
        </Select>
        <Select value={filters.assigneeId} onChange={(event) => setFilters({ ...filters, assigneeId: event.target.value })}>
          <option value="">Anyone assigned</option>
          <option value="unassigned">Unassigned</option>
          {data.members.map((member) => (
            <option key={member.userId} value={member.userId}>
              {member.name}
            </option>
          ))}
        </Select>
      </div>
      <div className="grid gap-4 lg:grid-cols-[280px_1fr_280px]">
        <Card className="max-h-[70vh] overflow-auto p-0">
          {data.conversations.length === 0 ? <p className="p-4 text-sm text-[var(--muted)]">No conversations yet. Send a test inbound message or wait for the website widget.</p> : null}
          {data.conversations.map((item) => (
            <button
              key={item.id}
              className={`block w-full border-b border-[var(--line)] px-4 py-3 text-left ${selected === item.id ? "bg-[var(--accent-soft)]" : ""}`}
              onClick={() => void openThread(item.id)}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="truncate text-sm font-semibold">{item.contactName}</p>
                {item.unread ? <Badge tone="rose">Unread</Badge> : null}
              </div>
              <p className="mt-1 truncate text-xs text-[var(--muted)]">{item.lastPreview}</p>
              <div className="mt-2 flex flex-wrap gap-1">
                <Badge>{CHANNEL_LABEL[item.channel]}</Badge>
                <Badge tone="sky">{item.status}</Badge>
                {item.slaBreached ? <Badge tone="rose">SLA {item.slaMinutes}m</Badge> : item.slaWaiting ? <Badge tone="gold">{item.slaMinutes}m waiting</Badge> : null}
              </div>
            </button>
          ))}
        </Card>
        <Card className="flex min-h-[70vh] flex-col">
          {!thread ? (
            <p className="text-sm text-[var(--muted)]">Choose a conversation.</p>
          ) : (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-semibold">{thread.conversation.contactName}</h2>
                  <p className="text-xs text-[var(--muted)]">
                    {CHANNEL_LABEL[thread.conversation.channel]} · {thread.conversation.status}
                    {thread.conversation.dealTitle ? ` · ${thread.conversation.dealTitle}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Select
                    value={thread.conversation.status}
                    onChange={(event) =>
                      void api(`/api/inbox/conversations/${thread.conversation.id}`, { method: "PATCH", body: JSON.stringify({ status: event.target.value }) }).then(() => openThread(thread.conversation.id))
                    }
                  >
                    <option value="open">Open</option>
                    <option value="pending">Pending</option>
                    <option value="resolved">Resolved</option>
                  </Select>
                  <Select
                    value={thread.conversation.assigneeId || ""}
                    onChange={(event) =>
                      void api(`/api/inbox/conversations/${thread.conversation.id}`, {
                        method: "PATCH",
                        body: JSON.stringify({ assigneeId: event.target.value || null }),
                      }).then(() => openThread(thread.conversation.id))
                    }
                  >
                    <option value="">Unassigned</option>
                    {thread.members.map((member) => (
                      <option key={member.userId} value={member.userId}>
                        {member.name}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
              <div className="flex-1 space-y-2 overflow-auto">
                {thread.messages.map((message) => (
                  <div
                    key={message.id}
                    className={`max-w-[90%] rounded-2xl px-3 py-2 text-sm ${
                      message.direction === "internal"
                        ? "border border-dashed border-[var(--line-strong)] bg-[var(--raised)]"
                        : message.direction === "outbound"
                          ? "ml-auto bg-[#e11d2e] text-white"
                          : "bg-[var(--raised)]"
                    }`}
                  >
                    <p className="text-[11px] opacity-70">
                      {message.direction === "internal" ? "Internal note · " : ""}
                      {message.authorName}
                    </p>
                    <p className="whitespace-pre-wrap">{message.body}</p>
                    {message.transcript ? <p className="mt-1 text-xs opacity-80">Transcript: {message.transcript}</p> : null}
                  </div>
                ))}
              </div>
              <div className="mt-3 space-y-2">
                <div className="flex flex-wrap gap-2">
                  {thread.savedReplies.map((item) => (
                    <button key={item.id} className="rounded-full bg-[var(--raised)] px-3 py-1 text-xs" onClick={() => setReply(item.body)}>
                      {item.title}
                    </button>
                  ))}
                  {data.features.aiCopilot ? (
                    <Button
                      variant="ghost"
                      onClick={() =>
                        void api<{ message: string }>(`/api/inbox/conversations/${thread.conversation.id}/suggest`, { method: "POST", body: "{}" }).then((result) => setReply(result.message))
                      }
                    >
                      AI suggestion
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    onClick={() =>
                      void api<{ link: { url: string } }>("/api/inbox/payment-link", {
                        method: "POST",
                        body: JSON.stringify({ conversationId: thread.conversation.id, amount: 0, note: "Payment link" }),
                      }).then((result) => setReply(`Here is a payment link: ${result.link.url}`))
                    }
                  >
                    Payment link
                  </Button>
                  {data.settings.bookingUrl ? (
                    <Button variant="ghost" onClick={() => setReply(`You can book a time here: ${data.settings.bookingUrl}`)}>
                      Booking link
                    </Button>
                  ) : null}
                  {thread.conversation.dealId ? (
                    <Button
                      variant="ghost"
                      onClick={() =>
                        void api<{ quote: { token: string } }>("/api/quotes", {
                          method: "POST",
                          body: JSON.stringify({
                            title: `${thread.conversation.dealTitle || thread.conversation.contactName} quote`,
                            dealId: thread.conversation.dealId,
                            contactId: thread.conversation.contactId,
                            lineItems: [{ description: thread.conversation.dealTitle || "Services", qty: 1, unitPrice: 0 }],
                          }),
                        }).then((result) => {
                          const url = `${window.location.origin}/quote/${result.quote.token}`;
                          setReply(`Here is your quote: ${url}`);
                        })
                      }
                    >
                      Send quote
                    </Button>
                  ) : null}
                </div>
                <TextArea value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Reply to the customer" />
                <Button
                  onClick={() =>
                    void api(`/api/inbox/conversations/${thread.conversation.id}/reply`, { method: "POST", body: JSON.stringify({ body: reply }) }).then(() => {
                      setReply("");
                      return openThread(thread.conversation.id);
                    })
                  }
                >
                  Send reply
                </Button>
                <TextArea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Private note. Use @name to mention a teammate." />
                <Button
                  variant="ghost"
                  onClick={() =>
                    void api(`/api/inbox/conversations/${thread.conversation.id}/note`, { method: "POST", body: JSON.stringify({ body: note }) }).then(() => {
                      setNote("");
                      return openThread(thread.conversation.id);
                    })
                  }
                >
                  Save internal note
                </Button>
              </div>
            </>
          )}
        </Card>
        <div className="space-y-4">
          <Card>
            <h2 className="font-semibold">Contact and deal</h2>
            {thread ? (
              <div className="mt-2 space-y-1 text-sm">
                <p>{thread.conversation.contactName}</p>
                <p className="text-[var(--muted)]">{thread.conversation.contactPhone || thread.conversation.contactEmail || "No phone or email yet"}</p>
                <Link className="text-[#ff4d57]" href={`/contacts/${thread.conversation.contactId}`}>
                  Open contact
                </Link>
                {thread.conversation.dealId ? (
                  <p>
                    Deal: <Link href="/pipeline">{thread.conversation.dealTitle}</Link>
                  </p>
                ) : (
                  <p className="text-[var(--muted)]">No deal linked yet.</p>
                )}
                <p className="text-xs text-[var(--muted)]">{thread.conversation.aiPaused ? "AI is paused on this thread." : "AI can reply on this thread."}</p>
              </div>
            ) : (
              <p className="mt-2 text-sm text-[var(--muted)]">Select a thread to see the linked contact.</p>
            )}
          </Card>
          {admin ? (
            <Card>
              <h2 className="font-semibold">Test inbound message</h2>
              <p className="mt-1 text-xs text-[var(--muted)]">Use this before WhatsApp or Meta tokens are connected.</p>
              <form
                className="mt-3 space-y-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = new FormData(event.currentTarget);
                  void api("/api/inbox/simulate", {
                    method: "POST",
                    body: JSON.stringify({
                      channel: form.get("channel"),
                      name: form.get("name"),
                      phone: form.get("phone"),
                      email: form.get("email"),
                      body: form.get("body"),
                      kind: form.get("kind"),
                    }),
                  })
                    .then(() => {
                      setNotice("Test message landed in the inbox.");
                      return reload();
                    })
                    .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not simulate"));
                }}
              >
                <Select name="channel" defaultValue={data.allowedChannels[0] || "webchat"}>
                  {data.allowedChannels.map((channel) => (
                    <option key={channel} value={channel}>
                      {CHANNEL_LABEL[channel]}
                    </option>
                  ))}
                </Select>
                <TextInput name="name" placeholder="Customer name" defaultValue="Amina Yusuf" />
                <TextInput name="phone" placeholder="Phone" defaultValue="923001234567" />
                <TextInput name="email" placeholder="Email" />
                <Select name="kind" defaultValue="text">
                  <option value="text">Text</option>
                  <option value="audio">Voice note</option>
                </Select>
                <TextArea name="body" required defaultValue="Hi, I want pricing for a website chat setup." />
                <Button type="submit">Send test message</Button>
              </form>
            </Card>
          ) : null}
        </div>
      </div>
      {admin ? (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Card>
            <h2 className="font-semibold">Assignment, SLA, and widget</h2>
            <form
              className="mt-3 space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                void api("/api/inbox/settings", {
                  method: "PATCH",
                  body: JSON.stringify({
                    autoAssign: form.get("autoAssign") === "on",
                    assignMode: form.get("assignMode"),
                    slaMinutes: Number(form.get("slaMinutes")),
                    bookingUrl: form.get("bookingUrl"),
                    paymentUrl: form.get("paymentUrl"),
                    widgetGreeting: form.get("widgetGreeting"),
                  }),
                }).then(() => {
                  setNotice("Inbox settings saved.");
                  return reload();
                });
              }}
            >
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="autoAssign" defaultChecked={data.settings.autoAssign} /> Auto-assign new conversations
              </label>
              <Field label="Assignment mode">
                <Select name="assignMode" defaultValue={data.settings.assignMode}>
                  <option value="least_busy">Least busy</option>
                  <option value="round_robin">Round robin</option>
                </Select>
              </Field>
              <Field label="SLA minutes">
                <TextInput name="slaMinutes" type="number" defaultValue={data.settings.slaMinutes} />
              </Field>
              <Field label="Booking URL">
                <TextInput name="bookingUrl" defaultValue={data.settings.bookingUrl} placeholder="https://calendly.com/your-team" />
              </Field>
              <Field label="Payment URL">
                <TextInput name="paymentUrl" defaultValue={data.settings.paymentUrl} placeholder="https://getsafepay.com/..." />
              </Field>
              <Field label="Widget greeting">
                <TextInput name="widgetGreeting" defaultValue={data.settings.widgetGreeting} />
              </Field>
              <Button type="submit">Save inbox settings</Button>
            </form>
            <div className="mt-4 space-y-2 text-xs">
              <p className="font-semibold">Website chat snippet</p>
              <TextArea readOnly value={data.widget.script} />
              <TextArea readOnly value={data.widget.iframe} />
              <a className="text-[#ff4d57]" href={data.widget.page} target="_blank" rel="noreferrer">
                Open public chat page
              </a>
            </div>
          </Card>
          <Card>
            <h2 className="font-semibold">Saved replies</h2>
            <ul className="mt-3 space-y-2">
              {data.savedReplies.map((item) => (
                <li key={item.id} className="rounded-xl bg-[var(--raised)] p-3 text-sm">
                  <div className="flex justify-between gap-2">
                    <p className="font-semibold">{item.title}</p>
                    <button className="text-xs text-[#9f1239]" onClick={() => void api(`/api/inbox/replies/${item.id}`, { method: "DELETE" }).then(() => reload())}>
                      Delete
                    </button>
                  </div>
                  <p className="text-[var(--muted)]">{item.body}</p>
                </li>
              ))}
            </ul>
            <form
              className="mt-3 space-y-2"
              onSubmit={(event) => {
                event.preventDefault();
                const formEl = event.currentTarget;
                const form = new FormData(formEl);
                void api("/api/inbox/replies", { method: "POST", body: JSON.stringify({ title: form.get("title"), body: form.get("body") }) }).then(() => {
                  formEl.reset();
                  return reload();
                });
              }}
            >
              <TextInput name="title" placeholder="Title" required />
              <TextArea name="body" placeholder="Reply" required />
              <Button type="submit">Save reply</Button>
            </form>
            {!data.features.omnichannel ? (
              <p className="mt-3 text-sm text-[var(--muted)]">
                Personal includes email and website chat.{" "}
                <Link href="/settings/plans" className="text-[#ff4d57]">
                  Upgrade for WhatsApp, Instagram, and Messenger.
                </Link>
              </p>
            ) : null}
          </Card>
        </div>
      ) : null}
    </div>
  );
}
