"use client";

import Link from "next/link";
import { useState } from "react";
import { useSession } from "@/components/session";
import { useLoad } from "@/components/use-load";
import { Badge, Button, Card, ErrorNote, Field, Loading, PageHeader, Select, TextArea, TextInput } from "@/components/ui";
import { api } from "@/lib/client";
import { can } from "@/lib/permissions";
import type { AgentLanguageMode, KnowledgeKind, PlanTier } from "@/lib/types";

type Agent = {
  id: string;
  name: string;
  tone: string;
  languageMode: AgentLanguageMode;
  qualificationNeed: string;
  qualificationBudget: string;
  qualificationTimeline: string;
  handoffKeywords: string[];
  confidenceThreshold: number;
  enabled: boolean;
  autoUpdateCrm: boolean;
};

type Payload = {
  agents: Agent[];
  knowledge: { id: string; kind: KnowledgeKind; title: string; body: string; sourceUrl: string }[];
  settings: { bookingUrl: string; paymentUrl: string };
  planTier: PlanTier;
  features: { aiAgent: boolean; voiceNotes: boolean };
  limits: { aiAgents: number; knowledgeItems: number; aiMessagesMonthly: number };
  usage: { aiAgents: number; knowledgeItems: number; aiMessagesMonthly: number };
  openaiConfigured: boolean;
};

export default function AiAgentPage() {
  const { role } = useSession();
  const admin = can(role, "workspace");
  const { data, error, loading, reload } = useLoad<Payload>("/api/ai-agent");
  const [message, setMessage] = useState("");
  const [selectedId, setSelectedId] = useState("");

  if (loading) return <Loading label="Loading AI agent" />;
  if (error || !data) return <ErrorNote message={error || "Could not load"} />;

  const agent = data.agents.find((item) => item.id === selectedId) ?? data.agents[0];

  return (
    <div>
      <PageHeader
        eyebrow="Automation"
        title="AI Agent"
        description="A 24/7 sales and support agent grounded in this workspace knowledge base. It can qualify leads, share booking or payment links, and hand off to a person."
      />
      {message ? <p className="mb-3 text-sm">{message}</p> : null}
      {!data.features.aiAgent ? (
        <Card>
          <p className="text-sm">
            The 24/7 AI sales agent is included from Personal Pro upward. Personal Plus still gets AI reply suggestions in the inbox.{" "}
            <Link href="/settings/plans" className="font-semibold text-[#ff4d57]">
              See plans
            </Link>
          </p>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold">Agent configuration</h2>
              <Badge tone={data.openaiConfigured ? "green" : "gold"}>{data.openaiConfigured ? "OpenAI connected" : "Knowledge matcher fallback"}</Badge>
            </div>
            <p className="mt-2 text-sm text-[var(--muted)]">
              {data.usage.aiMessagesMonthly} / {data.limits.aiMessagesMonthly} AI messages this month. Voice notes: {data.features.voiceNotes ? "included" : "Industrial plan"}.
            </p>
            {!agent && admin ? (
              <Button className="mt-4" onClick={() => void api("/api/ai-agent", { method: "POST", body: JSON.stringify({ name: "Sales assistant" }) }).then(() => reload())}>
                Create AI agent
              </Button>
            ) : null}
            {data.agents.length > 0 ? (
              <ul className="mt-4 space-y-2">
                {data.agents.map((item) => (
                  <li key={item.id} className="flex items-center justify-between gap-2 rounded-xl bg-[var(--raised)] px-3 py-2 text-sm">
                    <button className="text-left font-semibold" onClick={() => setSelectedId(item.id)}>
                      {item.name}
                      <span className="ml-2 text-xs font-normal text-[var(--muted)]">{item.enabled ? "Live" : "Paused"}</span>
                    </button>
                    {admin ? (
                      <button
                        className="text-xs font-semibold text-[#9f1239]"
                        onClick={() => {
                          if (!window.confirm(`Delete ${item.name}?`)) return;
                          void api(`/api/ai-agent/agents/${item.id}`, { method: "DELETE" })
                            .then(() => {
                              setSelectedId("");
                              setMessage("AI agent deleted.");
                              return reload();
                            })
                            .catch((err: unknown) => setMessage(err instanceof Error ? err.message : "Could not delete the agent"));
                        }}
                      >
                        Delete
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-[var(--muted)]">No AI agent has been created yet.</p>
            )}
            {agent ? (
              <form
                key={agent.id}
                className="mt-4 space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = new FormData(event.currentTarget);
                  void api(`/api/ai-agent/agents/${agent.id}`, {
                    method: "PATCH",
                    body: JSON.stringify({
                      name: form.get("name"),
                      tone: form.get("tone"),
                      languageMode: form.get("languageMode"),
                      qualificationNeed: form.get("qualificationNeed"),
                      qualificationBudget: form.get("qualificationBudget"),
                      qualificationTimeline: form.get("qualificationTimeline"),
                      handoffKeywords: String(form.get("handoffKeywords") || "")
                        .split(",")
                        .map((item) => item.trim())
                        .filter(Boolean),
                      confidenceThreshold: Number(form.get("confidenceThreshold")),
                      enabled: form.get("enabled") === "on",
                      autoUpdateCrm: form.get("autoUpdateCrm") === "on",
                    }),
                  }).then(() => {
                    setMessage("AI agent saved.");
                    return reload();
                  });
                }}
              >
                <Field label="Persona name">
                  <TextInput name="name" defaultValue={agent.name} disabled={!admin} />
                </Field>
                <Field label="Tone">
                  <TextInput name="tone" defaultValue={agent.tone} disabled={!admin} />
                </Field>
                <Field label="Language">
                  <Select name="languageMode" defaultValue={agent.languageMode} disabled={!admin}>
                    <option value="auto">Match the customer</option>
                    <option value="en">English</option>
                    <option value="ur">Urdu</option>
                    <option value="roman">Roman Urdu</option>
                  </Select>
                </Field>
                <Field label="Need question">
                  <TextInput name="qualificationNeed" defaultValue={agent.qualificationNeed} disabled={!admin} />
                </Field>
                <Field label="Budget question">
                  <TextInput name="qualificationBudget" defaultValue={agent.qualificationBudget} disabled={!admin} />
                </Field>
                <Field label="Timeline question">
                  <TextInput name="qualificationTimeline" defaultValue={agent.qualificationTimeline} disabled={!admin} />
                </Field>
                <Field label="Handoff keywords" hint="Comma separated. Asking for a human also pauses the AI.">
                  <TextInput name="handoffKeywords" defaultValue={agent.handoffKeywords.join(", ")} disabled={!admin} />
                </Field>
                <Field label="Confidence threshold">
                  <TextInput name="confidenceThreshold" type="number" step="0.05" defaultValue={agent.confidenceThreshold} disabled={!admin} />
                </Field>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="enabled" defaultChecked={agent.enabled} disabled={!admin} /> Agent is live
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" name="autoUpdateCrm" defaultChecked={agent.autoUpdateCrm} disabled={!admin} /> Update contact fields and deal stage when qualified
                </label>
                {admin ? <Button type="submit">Save agent</Button> : null}
              </form>
            ) : null}
            {admin && data.agents.length < data.limits.aiAgents ? (
              <Button
                className="mt-3"
                variant="ghost"
                onClick={() => void api("/api/ai-agent", { method: "POST", body: JSON.stringify({ name: `Agent ${data.agents.length + 1}` }) }).then(() => reload())}
              >
                Add another agent
              </Button>
            ) : null}
          </Card>
          <Card>
            <h2 className="font-semibold">Booking and payment links</h2>
            <form
              className="mt-3 space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                void api("/api/inbox/settings", {
                  method: "PATCH",
                  body: JSON.stringify({ bookingUrl: form.get("bookingUrl"), paymentUrl: form.get("paymentUrl") }),
                }).then(() => {
                  setMessage("Booking and payment links saved.");
                  return reload();
                });
              }}
            >
              <Field label="Booking URL" hint="Google Calendar, Outlook, or Calendly">
                <TextInput name="bookingUrl" defaultValue={data.settings.bookingUrl} disabled={!admin} />
              </Field>
              <Field label="Payment URL" hint="Safepay or another checkout link">
                <TextInput name="paymentUrl" defaultValue={data.settings.paymentUrl} disabled={!admin} />
              </Field>
              {admin ? <Button type="submit">Save links</Button> : null}
            </form>
          </Card>
          <Card className="lg:col-span-2">
            <h2 className="font-semibold">Knowledge base</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              {data.usage.knowledgeItems} / {data.limits.knowledgeItems} items. The agent answers from these approved facts.
            </p>
            <ul className="mt-3 space-y-2">
              {data.knowledge.map((item) => (
                <li key={item.id} className="rounded-xl bg-[var(--raised)] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold">
                      {item.title} · {item.kind}
                    </p>
                    {admin ? (
                      <button className="text-xs text-[#9f1239]" onClick={() => void api(`/api/ai-agent/knowledge/${item.id}`, { method: "DELETE" }).then(() => reload())}>
                        Delete
                      </button>
                    ) : null}
                  </div>
                  <p className="mt-1 line-clamp-3 text-sm text-[var(--muted)]">{item.body}</p>
                </li>
              ))}
            </ul>
            {admin ? (
              <form
                className="mt-4 grid gap-3 md:grid-cols-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const formEl = event.currentTarget;
                  const form = new FormData(formEl);
                  void api("/api/ai-agent/knowledge", {
                    method: "POST",
                    body: JSON.stringify({
                      kind: form.get("kind"),
                      title: form.get("title"),
                      body: form.get("body"),
                      sourceUrl: form.get("sourceUrl"),
                    }),
                  })
                    .then(() => {
                      formEl.reset();
                      setMessage("Knowledge item saved.");
                      return reload();
                    })
                    .catch((err: unknown) => setMessage(err instanceof Error ? err.message : "Could not save"));
                }}
              >
                <Field label="Type">
                  <Select name="kind" defaultValue="faq">
                    <option value="faq">FAQ</option>
                    <option value="catalog">Product or service</option>
                    <option value="pricing">Pricing rule</option>
                    <option value="document">Pasted document</option>
                    <option value="url">Website URL</option>
                  </Select>
                </Field>
                <Field label="Title">
                  <TextInput name="title" required />
                </Field>
                <Field label="Website URL">
                  <TextInput name="sourceUrl" placeholder="https://" />
                </Field>
                <div className="md:col-span-2">
                  <Field label="Text">
                    <TextArea name="body" placeholder="Paste FAQs, catalog details, or pricing rules. URL items fetch the page on the server." />
                  </Field>
                </div>
                <Button type="submit">Add to knowledge base</Button>
              </form>
            ) : null}
          </Card>
        </div>
      )}
    </div>
  );
}
