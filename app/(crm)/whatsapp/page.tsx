"use client";

import { useState } from "react";
import { MessageStudio } from "@/components/message-studio";
import { useSession } from "@/components/session";
import { useLoad } from "@/components/use-load";
import { Button, Card, ErrorNote, Field, Loading, PageHeader, Select, TextArea, TextInput } from "@/components/ui";
import { api } from "@/lib/client";
import { can } from "@/lib/permissions";
import type { Currency, WhatsTemplate } from "@/lib/types";

type Desk = {
  connected: boolean;
  allowed: boolean;
  broadcastsAllowed: boolean;
  planName: string;
  channel: { enabled: boolean; phoneNumberId: string; wabaId: string; businessPhone: string; verifyToken: string; accessTokenSet: boolean } | null;
  webhookUrl: string;
  clickToChat: string;
  widgetSnippet: string;
  templates: WhatsTemplate[];
  contacts: { id: string; name: string; phone: string; tags: string[]; whatsappOptIn: boolean }[];
  tags: string[];
  broadcasts: { id: string; name: string; status: string; sent: number; skipped: number; failed: number }[];
  quotes: { id: string; title: string; token: string; contactId: string }[];
  guide: string[];
};

type Studio = {
  templates: WhatsTemplate[];
  contacts: { id: string; name: string; phone: string; company: string }[];
  deals: { id: string; title: string; amount: number; contactId: string }[];
  currency: Currency;
};

export default function WhatsAppPage() {
  const { role } = useSession();
  const desk = useLoad<Desk>("/api/whatsapp");
  const studio = useLoad<Studio>("/api/templates");
  const [contactId, setContactId] = useState("");
  const [notice, setNotice] = useState("");
  const [formError, setFormError] = useState("");

  if (desk.loading || studio.loading) return <Loading label="Loading WhatsApp" />;
  if (desk.error || !desk.data) return <ErrorNote message={desk.error || "Could not load WhatsApp"} />;
  if (studio.error || !studio.data) return <ErrorNote message={studio.error || "Could not load templates"} />;
  const data = desk.data;
  const selected = contactId || studio.data.contacts[0]?.id || "";

  async function run(label: string, work: () => Promise<unknown>) {
    setFormError("");
    setNotice("");
    try {
      await work();
      setNotice(label);
      await desk.reload();
      await studio.reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save");
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Messages"
        title="WhatsApp"
        description="Connect this workspace to the official WhatsApp Business Cloud API, then chat, broadcast, and send quotes."
      />
      {notice ? <p className="mb-3 text-sm">{notice}</p> : null}
      <ErrorNote message={formError} />
      {!data.allowed ? (
        <Card>
          <p className="text-sm">WhatsApp Cloud API sending starts on Business Core. {data.planName} can save the connection and draft messages now. Incoming chats and broadcasts stay off until the plan includes WhatsApp.</p>
        </Card>
      ) : null}
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="font-semibold">{data.connected ? "Connected" : "Not connected"}</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {data.connected
              ? "This workspace can send and receive on its own WhatsApp Business number."
              : "No WhatsApp credentials are saved for this workspace. Follow the setup guide, then paste the IDs here. Nothing is sent until the connection is saved."}
          </p>
          <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-[var(--muted)]">
            {data.guide.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <p className="mt-3 break-all text-xs">Webhook URL: {data.webhookUrl}</p>
          {can(role, "workspace") ? (
            <form
              className="mt-4 space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                void run("WhatsApp settings saved.", () =>
                  api("/api/inbox/channels/whatsapp", {
                    method: "PATCH",
                    body: JSON.stringify({
                      enabled: true,
                      phoneNumberId: form.get("phoneNumberId"),
                      wabaId: form.get("wabaId"),
                      businessPhone: form.get("businessPhone"),
                      verifyToken: form.get("verifyToken"),
                      accessToken: form.get("accessToken"),
                    }),
                  }),
                );
              }}
            >
              <Field label="Phone number ID">
                <TextInput name="phoneNumberId" defaultValue={data.channel?.phoneNumberId || ""} />
              </Field>
              <Field label="WhatsApp Business Account ID">
                <TextInput name="wabaId" defaultValue={data.channel?.wabaId || ""} />
              </Field>
              <Field label="Business phone" hint="Used for click-to-WhatsApp links">
                <TextInput name="businessPhone" defaultValue={data.channel?.businessPhone || ""} placeholder="923001234567" />
              </Field>
              <Field label="Webhook verify token">
                <TextInput name="verifyToken" defaultValue={data.channel?.verifyToken || ""} />
              </Field>
              <Field label="Access token" hint={data.channel?.accessTokenSet ? "A token is saved. Leave blank to keep it." : "Stored encrypted for this workspace."}>
                <TextInput name="accessToken" type="password" autoComplete="off" />
              </Field>
              <Button type="submit">Save WhatsApp connection</Button>
            </form>
          ) : null}
        </Card>
        <Card>
          <h2 className="font-semibold">Click to WhatsApp</h2>
          {data.clickToChat ? (
            <div className="mt-3 space-y-2 text-sm">
              <a className="text-[#ff4d57]" href={data.clickToChat} target="_blank" rel="noreferrer">
                {data.clickToChat}
              </a>
              <TextArea readOnly value={data.widgetSnippet} />
            </div>
          ) : (
            <p className="mt-2 text-sm text-[var(--muted)]">Add the business phone to generate a chat link and website button.</p>
          )}
          <h2 className="mt-5 font-semibold">Approved templates</h2>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button variant="ghost" onClick={() => void run("Templates synced from Meta.", () => api("/api/whatsapp/templates/sync", { method: "POST" }))}>
              Sync status
            </Button>
          </div>
          <ul className="mt-3 space-y-2">
            {data.templates.length === 0 ? <li className="text-sm text-[var(--muted)]">No templates yet.</li> : null}
            {data.templates.map((template) => (
              <li key={template.id} className="rounded-xl bg-[var(--raised)] p-3 text-sm">
                <p className="font-semibold">
                  {template.name} · {template.metaStatus || "LOCAL"}
                </p>
                <p className="text-[var(--muted)]">{template.body}</p>
              </li>
            ))}
          </ul>
          {can(role, "templates") ? (
            <form
              className="mt-3 space-y-2"
              onSubmit={(event) => {
                event.preventDefault();
                const formEl = event.currentTarget;
                const form = new FormData(formEl);
                void run("Template submitted to Meta.", () =>
                  api("/api/whatsapp/templates", {
                    method: "POST",
                    body: JSON.stringify({ name: form.get("name"), body: form.get("body"), language: form.get("language"), category: form.get("category") }),
                  }),
                ).then(() => formEl.reset());
              }}
            >
              <TextInput name="name" placeholder="template_name" required />
              <Select name="language" defaultValue="en">
                <option value="en">English</option>
                <option value="ur">Urdu</option>
              </Select>
              <Select name="category" defaultValue="UTILITY">
                <option value="UTILITY">Utility</option>
                <option value="MARKETING">Marketing</option>
              </Select>
              <TextArea name="body" required placeholder="Template body" />
              <Button type="submit">Create template</Button>
            </form>
          ) : null}
        </Card>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Broadcast</h2>
          {!data.broadcastsAllowed ? <p className="mt-2 text-sm text-[var(--muted)]">Broadcasts start on Business Core.</p> : null}
          <form
            className="mt-3 space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              void run("Broadcast finished.", () =>
                api("/api/whatsapp/broadcast", {
                  method: "POST",
                  body: JSON.stringify({ name: form.get("name"), tag: form.get("tag"), templateId: form.get("templateId"), body: form.get("body") }),
                }),
              );
            }}
          >
            <TextInput name="name" placeholder="Broadcast name" required />
            <Select name="tag" defaultValue="">
              <option value="">All opted-in contacts</option>
              {data.tags.map((tag) => (
                <option key={tag}>{tag}</option>
              ))}
            </Select>
            <Select name="templateId" defaultValue="">
              <option value="">Session message</option>
              {data.templates.map((template) => (
                <option key={template.id} value={template.id}>
                  {template.name}
                </option>
              ))}
            </Select>
            <TextArea name="body" placeholder="Message if no approved template is selected" />
            <Button type="submit" disabled={!data.connected || !data.broadcastsAllowed}>
              Send broadcast
            </Button>
          </form>
          <ul className="mt-3 space-y-1 text-sm">
            {data.broadcasts.length === 0 ? <li className="text-[var(--muted)]">No broadcasts yet.</li> : null}
            {data.broadcasts.map((item) => (
              <li key={item.id}>
                {item.name}: {item.status} · sent {item.sent}, skipped {item.skipped}, failed {item.failed}
              </li>
            ))}
          </ul>
          <h3 className="mt-4 text-sm font-semibold">Opt-in</h3>
          <ul className="mt-2 max-h-48 space-y-1 overflow-auto text-sm">
            {data.contacts.map((contact) => (
              <li key={contact.id} className="flex items-center justify-between gap-2">
                <span>
                  {contact.name} · {contact.whatsappOptIn ? "opted in" : "opted out"}
                </span>
                <button
                  className="text-xs text-[#ff4d57]"
                  onClick={() =>
                    void run("Opt-in updated.", () =>
                      api("/api/whatsapp/opt-in", { method: "POST", body: JSON.stringify({ contactId: contact.id, optIn: !contact.whatsappOptIn }) }),
                    )
                  }
                >
                  {contact.whatsappOptIn ? "Opt out" : "Opt in"}
                </button>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <h2 className="font-semibold">Send a quote or media</h2>
          <form
            className="mt-3 space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              void run("Quote sent on WhatsApp.", () => api("/api/whatsapp/quote", { method: "POST", body: JSON.stringify({ quoteId: form.get("quoteId") }) }));
            }}
          >
            <Select name="quoteId" required defaultValue="">
              <option value="">Choose a quote</option>
              {data.quotes.map((quote) => (
                <option key={quote.id} value={quote.id}>
                  {quote.title}
                </option>
              ))}
            </Select>
            <Button type="submit" disabled={!data.connected}>
              Send quote link
            </Button>
          </form>
          <form
            className="mt-4 space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              void run("Media sent.", () =>
                api("/api/whatsapp/media", {
                  method: "POST",
                  body: JSON.stringify({ contactId: form.get("contactId"), link: form.get("link"), kind: form.get("kind"), caption: form.get("caption") }),
                }),
              );
            }}
          >
            <Select name="contactId" required defaultValue={selected}>
              {data.contacts.map((contact) => (
                <option key={contact.id} value={contact.id}>
                  {contact.name}
                </option>
              ))}
            </Select>
            <Select name="kind" defaultValue="image">
              <option value="image">Image</option>
              <option value="document">Document</option>
              <option value="video">Video</option>
            </Select>
            <TextInput name="link" placeholder="https://..." required />
            <TextInput name="caption" placeholder="Caption" />
            <Button type="submit" disabled={!data.connected}>
              Send media
            </Button>
          </form>
          <div className="mt-5">
            <h2 className="font-semibold">Follow-up drafter</h2>
            {studio.data.contacts.length === 0 ? (
              <p className="mt-2 text-sm text-[var(--muted)]">Add a contact before drafting a message.</p>
            ) : (
              <MessageStudio
                contacts={studio.data.contacts}
                contactId={selected}
                deals={studio.data.deals}
                templates={studio.data.templates}
                currency={studio.data.currency}
                onContactChange={setContactId}
              />
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}
