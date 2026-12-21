"use client";

import { useState } from "react";
import { MessageStudio } from "@/components/message-studio";
import { useSession } from "@/components/session";
import { useLoad } from "@/components/use-load";
import { Button, Card, ErrorNote, Field, Loading, PageHeader, Select, TextArea, TextInput } from "@/components/ui";
import { api } from "@/lib/client";
import { can } from "@/lib/permissions";
import type { Currency, WhatsTemplate } from "@/lib/types";

type Payload = {
  templates: WhatsTemplate[];
  contacts: { id: string; name: string; phone: string; company: string }[];
  deals: { id: string; title: string; amount: number; contactId: string }[];
  currency: Currency;
};

export default function WhatsAppPage() {
  const { role } = useSession();
  const { data, error, loading, reload } = useLoad<Payload>("/api/templates");
  const [contactId, setContactId] = useState("");
  const [formError, setFormError] = useState("");

  if (loading) return <Loading label="Loading WhatsApp" />;
  if (error || !data) return <ErrorNote message={error || "Could not load"} />;
  const selected = contactId || data.contacts[0]?.id || "";

  async function createTemplate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formEl = event.currentTarget;
    const form = new FormData(formEl);
    setFormError("");
    try {
      await api("/api/templates", {
        method: "POST",
        body: JSON.stringify({ name: form.get("name"), body: form.get("body"), language: form.get("language") }),
      });
      formEl.reset();
      await reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save");
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Messages"
        title="WhatsApp"
        description="Reusable templates with placeholders, plus a follow-up drafter in English, Urdu, or Roman Urdu."
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Templates</h2>
          <ul className="mt-3 space-y-3">
            {data.templates.map((template) => (
              <li key={template.id} className="rounded-xl bg-[var(--raised)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold">
                    {template.name} · {template.language}
                  </p>
                  {can(role, "templates") ? (
                    <button className="text-xs text-[#9f1239]" onClick={() => void api(`/api/templates/${template.id}`, { method: "DELETE" }).then(() => reload())}>
                      Delete
                    </button>
                  ) : null}
                </div>
                <p className={`mt-1 text-sm text-[var(--muted)] ${template.language === "ur" ? "urdu" : ""}`}>{template.body}</p>
              </li>
            ))}
          </ul>
          {can(role, "templates") ? (
            <form className="mt-4 space-y-3 border-t border-[var(--line)] pt-4" onSubmit={(event) => void createTemplate(event)}>
              <Field label="Name">
                <TextInput name="name" required />
              </Field>
              <Field label="Language">
                <Select name="language" defaultValue="en">
                  <option value="en">English</option>
                  <option value="ur">Urdu</option>
                  <option value="roman">Roman Urdu</option>
                </Select>
              </Field>
              <Field label="Message" hint="Use {{name}}, {{company}}, {{deal}}, and {{amount}}">
                <TextArea name="body" required />
              </Field>
              <ErrorNote message={formError} />
              <Button type="submit">Save template</Button>
            </form>
          ) : null}
        </Card>
        <Card>
          <h2 className="font-semibold">Preview and send</h2>
          <div className="mt-3">
            {data.contacts.length === 0 ? (
              <p className="text-sm text-[var(--muted)]">Add a contact before drafting a message.</p>
            ) : (
              <MessageStudio
                contacts={data.contacts}
                contactId={selected}
                deals={data.deals}
                templates={data.templates}
                currency={data.currency}
                onContactChange={setContactId}
              />
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
