"use client";

import Link from "next/link";
import { useState } from "react";
import { useSession } from "@/components/session";
import { useLoad } from "@/components/use-load";
import { Button, Card, ErrorNote, Field, Loading, PageHeader, Select, TextInput } from "@/components/ui";
import { api } from "@/lib/client";
import { TIMEZONES } from "@/lib/format";
import { can } from "@/lib/permissions";
import { CURRENCIES, type Currency, type StageKind } from "@/lib/types";

type Stage = { id: string; name: string; kind: StageKind; color: string };
type FieldDef = { id: string; label: string; type: "text" | "number"; key: string };
type Payload = {
  workspace: { name: string; currency: Currency; timezone: string; industryTemplate: string };
  stages: Stage[];
  fields: FieldDef[];
};

export default function SettingsPage() {
  const { role } = useSession();
  const { data, error, loading, reload, setData } = useLoad<Payload>("/api/workspace");
  const [message, setMessage] = useState("");
  const pipeline = can(role, "pipeline");
  const profile = can(role, "workspace");

  if (loading) return <Loading label="Loading settings" />;
  if (error || !data) return <ErrorNote message={error || "Could not load"} />;

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await api("/api/workspace", {
        method: "PATCH",
        body: JSON.stringify({ name: form.get("name"), currency: form.get("currency"), timezone: form.get("timezone") }),
      });
      setMessage("Workspace profile saved. Refresh if the sidebar name should update.");
      await reload();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not save");
    }
  }

  function shift<T extends { id: string }>(list: T[], index: number, direction: -1 | 1) {
    const next = [...list];
    const target = index + direction;
    if (target < 0 || target >= next.length) return null;
    const [row] = next.splice(index, 1);
    next.splice(target, 0, row);
    return next;
  }

  async function reorderStages(index: number, direction: -1 | 1) {
    if (!data) return;
    const next = shift(data.stages, index, direction);
    if (!next) return;
    setData({ ...data, stages: next });
    await api("/api/stages/reorder", { method: "POST", body: JSON.stringify({ ids: next.map((item) => item.id) }) });
  }

  async function reorderFields(index: number, direction: -1 | 1) {
    if (!data) return;
    const next = shift(data.fields, index, direction);
    if (!next) return;
    setData({ ...data, fields: next });
    await api("/api/fields/reorder", { method: "POST", body: JSON.stringify({ ids: next.map((item) => item.id) }) });
  }

  return (
    <div>
      <PageHeader
        eyebrow="Workspace"
        title="Settings"
        description="Rename stages and fields any time. The industry you started with stays as the origin of the defaults."
        actions={
          <Link href="/settings/plans" className="rounded-xl border border-[var(--line-strong)] bg-[var(--card)] px-3.5 py-2.5 text-sm font-semibold">
            Plans and billing
          </Link>
        }
      />
      <ErrorNote message={message} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Profile</h2>
          <form className="mt-3 space-y-3" onSubmit={(event) => void saveProfile(event)}>
            <Field label="Name">
              <TextInput name="name" defaultValue={data.workspace.name} disabled={!profile} />
            </Field>
            <Field label="Currency">
              <Select name="currency" defaultValue={data.workspace.currency} disabled={!profile}>
                {CURRENCIES.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </Select>
            </Field>
            <Field label="Timezone">
              <Select name="timezone" defaultValue={data.workspace.timezone} disabled={!profile}>
                {TIMEZONES.map((zone) => (
                  <option key={zone}>{zone}</option>
                ))}
              </Select>
            </Field>
            {profile ? <Button type="submit">Save profile</Button> : <p className="text-xs text-[var(--muted)]">Admins can edit the profile.</p>}
          </form>
        </Card>
        <Card>
          <h2 className="font-semibold">Pipeline stages</h2>
          <ul className="mt-3 space-y-2">
            {data.stages.map((stage, index) => (
              <li key={stage.id} className="flex flex-wrap items-center gap-2">
                <span className="h-3 w-3 rounded-full" style={{ background: stage.color }} />
                <TextInput
                  aria-label={`Stage ${stage.name}`}
                  defaultValue={stage.name}
                  disabled={!pipeline}
                  onBlur={(event) => {
                    if (event.target.value !== stage.name) {
                      void api(`/api/stages/${stage.id}`, { method: "PATCH", body: JSON.stringify({ name: event.target.value }) }).then(() => reload());
                    }
                  }}
                />
                <Select
                  aria-label={`Kind for ${stage.name}`}
                  defaultValue={stage.kind}
                  disabled={!pipeline}
                  onChange={(event) => void api(`/api/stages/${stage.id}`, { method: "PATCH", body: JSON.stringify({ kind: event.target.value }) }).then(() => reload())}
                >
                  <option value="OPEN">OPEN</option>
                  <option value="WON">WON</option>
                  <option value="LOST">LOST</option>
                </Select>
                {pipeline ? (
                  <>
                    <Button variant="ghost" onClick={() => void reorderStages(index, -1)}>
                      Up
                    </Button>
                    <Button variant="ghost" onClick={() => void reorderStages(index, 1)}>
                      Down
                    </Button>
                    <Button variant="danger" onClick={() => void api(`/api/stages/${stage.id}`, { method: "DELETE" }).then(() => reload())}>
                      Delete
                    </Button>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
          {pipeline ? (
            <form
              className="mt-3 flex flex-wrap gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                const formEl = event.currentTarget;
                const form = new FormData(formEl);
                void api("/api/stages", { method: "POST", body: JSON.stringify({ name: form.get("name"), kind: form.get("kind") }) }).then(() => {
                  formEl.reset();
                  return reload();
                });
              }}
            >
              <TextInput name="name" placeholder="New stage" required />
              <Select name="kind" defaultValue="OPEN">
                <option value="OPEN">OPEN</option>
                <option value="WON">WON</option>
                <option value="LOST">LOST</option>
              </Select>
              <Button type="submit">Add stage</Button>
            </form>
          ) : null}
        </Card>
      </div>
      <Card className="mt-4">
        <h2 className="font-semibold">Custom contact fields</h2>
        <ul className="mt-3 space-y-2">
          {data.fields.map((field, index) => (
            <li key={field.id} className="flex flex-wrap items-center gap-2">
              <TextInput
                aria-label={`Field ${field.label}`}
                defaultValue={field.label}
                disabled={!pipeline}
                onBlur={(event) => {
                  if (event.target.value !== field.label) {
                    void api(`/api/fields/${field.id}`, { method: "PATCH", body: JSON.stringify({ label: event.target.value }) }).then(() => reload());
                  }
                }}
              />
              <Select
                aria-label={`Type for ${field.label}`}
                defaultValue={field.type}
                disabled={!pipeline}
                onChange={(event) => void api(`/api/fields/${field.id}`, { method: "PATCH", body: JSON.stringify({ type: event.target.value }) }).then(() => reload())}
              >
                <option value="text">text</option>
                <option value="number">number</option>
              </Select>
              <span className="text-xs text-[var(--muted)]">{field.key}</span>
              {pipeline ? (
                <>
                  <Button variant="ghost" onClick={() => void reorderFields(index, -1)}>
                    Up
                  </Button>
                  <Button variant="ghost" onClick={() => void reorderFields(index, 1)}>
                    Down
                  </Button>
                  <Button variant="danger" onClick={() => void api(`/api/fields/${field.id}`, { method: "DELETE" }).then(() => reload())}>
                    Delete
                  </Button>
                </>
              ) : null}
            </li>
          ))}
        </ul>
        {pipeline ? (
          <form
            className="mt-3 flex flex-wrap gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const formEl = event.currentTarget;
              const form = new FormData(formEl);
              void api("/api/fields", { method: "POST", body: JSON.stringify({ label: form.get("label"), type: form.get("type") }) }).then(() => {
                formEl.reset();
                return reload();
              });
            }}
          >
            <TextInput name="label" placeholder="Field label" required />
            <Select name="type" defaultValue="text">
              <option value="text">text</option>
              <option value="number">number</option>
            </Select>
            <Button type="submit">Add field</Button>
          </form>
        ) : null}
      </Card>
    </div>
  );
}
