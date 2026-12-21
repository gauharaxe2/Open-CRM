"use client";

import { useState } from "react";
import { useSession } from "@/components/session";
import { useLoad } from "@/components/use-load";
import { Badge, Button, Card, ErrorNote, Field, Loading, PageHeader, Select, TextArea, TextInput } from "@/components/ui";
import { api } from "@/lib/client";
import { can } from "@/lib/permissions";
import { AUTOMATION_ACTIONS, AUTOMATION_TRIGGERS } from "@/lib/types";

type Payload = {
  automations: { id: string; name: string; enabled: boolean; trigger: string; templateKey: string; actions: { type: string }[] }[];
  runs: { id: string; automationId: string; trigger: string; status: string; log: string[]; createdAt: string }[];
  templates: { key: string; name: string; blurb: string }[];
  apiKeys: { id: string; name: string; prefix: string }[];
  webhooks: { id: string; url: string }[];
  deliveries: { id: string; event: string; status: string; responseCode: number; createdAt: string }[];
  inboundUrl: string;
  features: { automations: boolean; followUpRules: boolean; apiKeys: boolean; outboundWebhooks: boolean };
};

export default function AutomationsPage() {
  const { role } = useSession();
  const admin = can(role, "workspace");
  const { data, error, loading, reload } = useLoad<Payload>("/api/automations");
  const [notice, setNotice] = useState("");
  const [freshKey, setFreshKey] = useState("");

  if (loading) return <Loading label="Loading automations" />;
  if (error || !data) return <ErrorNote message={error || "Could not load"} />;

  return (
    <div>
      <PageHeader
        eyebrow="Workflows"
        title="Automations"
        description="Trigger, condition, and action flows for this workspace. Test-run a flow and inspect the execution log."
      />
      {notice ? <p className="mb-3 text-sm">{notice}</p> : null}
      {!data.features.followUpRules && !data.features.automations ? (
        <Card>
          <p className="text-sm">Basic follow-up rules start on Personal Plus. Visual automations start on Business Growth.</p>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <h2 className="font-semibold">Industry starter templates</h2>
            <ul className="mt-3 space-y-2">
              {data.templates.map((item) => {
                const installed = data.automations.some((automation) => automation.templateKey === item.key);
                return (
                <li key={item.key} className="rounded-xl bg-[var(--raised)] p-3">
                  <p className="text-sm font-semibold">{item.name}</p>
                  <p className="text-xs text-[var(--muted)]">{item.blurb}</p>
                  {admin && !installed ? (
                    <Button className="mt-2" variant="ghost" onClick={() => void api("/api/automations/starters", { method: "POST", body: JSON.stringify({ key: item.key }) }).then(() => reload())}>
                      Install
                    </Button>
                  ) : installed ? <p className="mt-2 text-xs text-[var(--muted)]">Installed</p> : null}
                </li>
                );
              })}
            </ul>
          </Card>
          <Card>
            <h2 className="font-semibold">Visual builder</h2>
            {admin ? (
              <form
                className="mt-3 space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = new FormData(event.currentTarget);
                  void api("/api/automations", {
                    method: "POST",
                    body: JSON.stringify({
                      name: form.get("name"),
                      trigger: form.get("trigger"),
                      staleHours: Number(form.get("staleHours") || 24),
                      conditions: form.get("conditionField")
                        ? [{ field: form.get("conditionField"), op: form.get("conditionOp"), value: form.get("conditionValue") }]
                        : [],
                      actions: [{ type: form.get("action"), config: { body: form.get("actionBody"), title: form.get("actionBody"), tag: form.get("actionBody") } }],
                    }),
                  })
                    .then(() => {
                      setNotice("Automation saved.");
                      return reload();
                    })
                    .catch((err: unknown) => setNotice(err instanceof Error ? err.message : "Could not save"));
                }}
              >
                <Field label="Name">
                  <TextInput name="name" required />
                </Field>
                <div className="grid gap-3 md:grid-cols-3">
                  <Field label="Trigger">
                    <Select name="trigger" defaultValue="inbox.message_received">
                      {AUTOMATION_TRIGGERS.map((item) => (
                        <option key={item}>{item}</option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Condition field">
                    <TextInput name="conditionField" placeholder="contact.source" />
                  </Field>
                  <Field label="Condition">
                    <Select name="conditionOp" defaultValue="contains">
                      <option value="eq">eq</option>
                      <option value="contains">contains</option>
                      <option value="neq">neq</option>
                    </Select>
                  </Field>
                </div>
                <TextInput name="conditionValue" placeholder="Condition value" />
                <Field label="Stale hours">
                  <TextInput name="staleHours" type="number" defaultValue={24} />
                </Field>
                <Field label="Action">
                  <Select name="action" defaultValue="send_message">
                    {AUTOMATION_ACTIONS.map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </Select>
                </Field>
                <TextArea name="actionBody" placeholder="Message, task title, or tag. Use {{name}} and {{deal}}." />
                <Button type="submit">Save automation</Button>
              </form>
            ) : (
              <p className="mt-2 text-sm text-[var(--muted)]">Admins can edit automations.</p>
            )}
          </Card>
          <Card className="lg:col-span-2">
            <h2 className="font-semibold">Saved automations</h2>
            <ul className="mt-3 space-y-2">
              {data.automations.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--raised)] p-3">
                  <div>
                    <p className="text-sm font-semibold">{item.name}</p>
                    <p className="text-xs text-[var(--muted)]">
                      {item.trigger} → {item.actions.map((action) => action.type).join(", ")}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Badge tone={item.enabled ? "green" : "slate"}>{item.enabled ? "On" : "Off"}</Badge>
                    {admin ? (
                      <>
                        <Button variant="ghost" onClick={() => void api(`/api/automations/${item.id}`, { method: "PATCH", body: JSON.stringify({ enabled: !item.enabled }) }).then(() => reload())}>
                          Toggle
                        </Button>
                        <Button variant="ghost" onClick={() => void api(`/api/automations/${item.id}/test`, { method: "POST", body: "{}" }).then(() => reload())}>
                          Test run
                        </Button>
                        <Button variant="danger" onClick={() => void api(`/api/automations/${item.id}`, { method: "DELETE" }).then(() => reload())}>
                          Delete
                        </Button>
                      </>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <h2 className="font-semibold">Execution log</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {data.runs.map((run) => (
                <li key={run.id} className="rounded-xl bg-[var(--raised)] p-3">
                  <p className="font-semibold">
                    {run.trigger} · {run.status}
                  </p>
                  <p className="text-xs text-[var(--muted)]">{run.log.join(" · ")}</p>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <h2 className="font-semibold">API keys and webhooks</h2>
            <p className="mt-2 break-all text-xs text-[var(--muted)]">Inbound URL: {data.inboundUrl}</p>
            {freshKey ? <p className="mt-2 break-all text-sm">New key: {freshKey}</p> : null}
            {admin && data.features.apiKeys ? (
              <Button
                className="mt-3"
                onClick={() =>
                  void api<{ key: string }>("/api/automations/keys", { method: "POST", body: JSON.stringify({ name: "Zapier" }) }).then((result) => {
                    setFreshKey(result.key);
                    return reload();
                  })
                }
              >
                Generate API key
              </Button>
            ) : null}
            <ul className="mt-3 space-y-1 text-sm">
              {data.apiKeys.map((key) => (
                <li key={key.id}>
                  {key.name} · {key.prefix}…
                </li>
              ))}
            </ul>
            {admin && data.features.outboundWebhooks ? (
              <form
                className="mt-3 flex gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const form = new FormData(event.currentTarget);
                  void api("/api/automations/webhooks", { method: "POST", body: JSON.stringify({ url: form.get("url") }) }).then(() => reload());
                }}
              >
                <TextInput name="url" placeholder="https://hooks.example.com/opencrm" />
                <Button type="submit">Add webhook</Button>
              </form>
            ) : (
              <p className="mt-3 text-xs text-[var(--muted)]">Outbound webhooks start on Business Scale.</p>
            )}
            <ul className="mt-3 space-y-1 text-xs text-[var(--muted)]">
              {data.deliveries.map((item) => (
                <li key={item.id}>
                  {item.event} · {item.status} · {item.responseCode}
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
    </div>
  );
}
