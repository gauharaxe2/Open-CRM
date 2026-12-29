"use client";

import { useState } from "react";
import { useLoad } from "@/components/use-load";
import { Button, Card, ErrorNote, Field, Loading, PageHeader, Select, TextArea, TextInput } from "@/components/ui";
import { api } from "@/lib/client";

type Desk = {
  planName: string;
  features: { adsAttribution: boolean; reviews: boolean; notetaker: boolean; voiceReceptionist: boolean; whiteLabel: boolean };
  settings: {
    metaPixelId: string;
    googleCustomerId: string;
    googleConversionAction: string;
    reviewUrl: string;
    reviewMessage: string;
    missedCallText: string;
    voiceNumber: string;
    whiteLabelName: string;
    whiteLabelHidePoweredBy: boolean;
    metaAccessTokenSet: boolean;
    googleAccessTokenSet: boolean;
  };
  adEvents: { id: string; provider: string; status: string; detail: string }[];
  callLogs: { id: string; fromNumber: string; status: string; note: string }[];
  meetingNotes: { id: string; title: string; summary: string; actionItems: string }[];
  reviewRequests: { id: string; status: string; body: string }[];
  contacts: { id: string; name: string }[];
};

export default function GrowthPage() {
  const { data, error, loading, reload } = useLoad<Desk>("/api/growth");
  const deals = useLoad<{ deals: { id: string; title: string }[] }>("/api/deals");
  const [notice, setNotice] = useState("");
  const [formError, setFormError] = useState("");

  if (loading) return <Loading label="Loading growth tools" />;
  if (error || !data) return <ErrorNote message={error || "Could not load"} />;

  async function run(label: string, work: () => Promise<unknown>) {
    setFormError("");
    setNotice("");
    try {
      await work();
      setNotice(label);
      await reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save");
    }
  }

  return (
    <div>
      <PageHeader eyebrow="Growth" title="Growth tools" description="Ads attribution, missed-call text-back, Google reviews, meeting notes, and white-label branding. Each tool follows the workspace plan." />
      {notice ? <p className="mb-3 text-sm">{notice}</p> : null}
      <ErrorNote message={formError} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Ads attribution</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {data.features.adsAttribution ? "Meta Conversions API and Google offline conversions." : `Included from Industrial Pro. This workspace is on ${data.planName}.`}
          </p>
          <form
            className="mt-3 space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              void run("Ads settings saved.", () =>
                api("/api/growth", {
                  method: "PATCH",
                  body: JSON.stringify({
                    metaPixelId: form.get("metaPixelId"),
                    metaAccessToken: form.get("metaAccessToken"),
                    googleCustomerId: form.get("googleCustomerId"),
                    googleConversionAction: form.get("googleConversionAction"),
                    googleAccessToken: form.get("googleAccessToken"),
                  }),
                }),
              );
            }}
          >
            <Field label="Meta pixel ID">
              <TextInput name="metaPixelId" defaultValue={data.settings.metaPixelId} />
            </Field>
            <Field label="Meta access token" hint={data.settings.metaAccessTokenSet ? "Saved. Leave blank to keep it." : "Not connected"}>
              <TextInput name="metaAccessToken" type="password" />
            </Field>
            <Field label="Google Ads customer ID">
              <TextInput name="googleCustomerId" defaultValue={data.settings.googleCustomerId} />
            </Field>
            <Field label="Google conversion action">
              <TextInput name="googleConversionAction" defaultValue={data.settings.googleConversionAction} />
            </Field>
            <Field label="Google access token" hint={data.settings.googleAccessTokenSet ? "Saved. Leave blank to keep it." : "Not connected"}>
              <TextInput name="googleAccessToken" type="password" />
            </Field>
            <Button type="submit" disabled={!data.features.adsAttribution}>
              Save ads settings
            </Button>
          </form>
          <form
            className="mt-3 space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              void run("Conversion recorded.", () => api("/api/growth/conversion", { method: "POST", body: JSON.stringify({ dealId: form.get("dealId"), eventName: "Purchase" }) }));
            }}
          >
            <Select name="dealId" required defaultValue="">
              <option value="">Choose a deal</option>
              {(deals.data?.deals || []).map((deal) => (
                <option key={deal.id} value={deal.id}>
                  {deal.title}
                </option>
              ))}
            </Select>
            <Button type="submit" disabled={!data.features.adsAttribution}>
              Record conversion
            </Button>
          </form>
          <ul className="mt-3 space-y-1 text-sm">
            {data.adEvents.length === 0 ? <li className="text-[var(--muted)]">No conversion events yet.</li> : null}
            {data.adEvents.map((item) => (
              <li key={item.id}>
                {item.provider}: {item.status}. {item.detail}
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <h2 className="font-semibold">Voice receptionist</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {data.features.voiceReceptionist ? "Log a missed call and keep the text-back message." : `Included from Industrial Enterprise. This workspace is on ${data.planName}.`}
          </p>
          <form
            className="mt-3 space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              void run("Voice settings saved.", () =>
                api("/api/growth", { method: "PATCH", body: JSON.stringify({ voiceNumber: form.get("voiceNumber"), missedCallText: form.get("missedCallText") }) }),
              );
            }}
          >
            <TextInput name="voiceNumber" defaultValue={data.settings.voiceNumber} placeholder="Reception number" />
            <TextArea name="missedCallText" defaultValue={data.settings.missedCallText} />
            <Button type="submit" disabled={!data.features.voiceReceptionist}>
              Save text-back
            </Button>
          </form>
          <form
            className="mt-3 space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              void run("Missed call logged and text-back prepared.", () => api("/api/growth/call", { method: "POST", body: JSON.stringify({ fromNumber: form.get("fromNumber") }) }));
            }}
          >
            <TextInput name="fromNumber" placeholder="Caller number" required />
            <Button type="submit" disabled={!data.features.voiceReceptionist}>
              Log missed call
            </Button>
          </form>
          <ul className="mt-3 space-y-1 text-sm">
            {data.callLogs.length === 0 ? <li className="text-[var(--muted)]">No calls logged.</li> : null}
            {data.callLogs.map((item) => (
              <li key={item.id}>
                {item.fromNumber} · {item.status}
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <h2 className="font-semibold">Google reviews</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {data.features.reviews ? "Queue a review request after a happy customer." : `Included from Business Scale. This workspace is on ${data.planName}.`}
          </p>
          <form
            className="mt-3 space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              void run("Review settings saved.", () => api("/api/growth", { method: "PATCH", body: JSON.stringify({ reviewUrl: form.get("reviewUrl"), reviewMessage: form.get("reviewMessage") }) }));
            }}
          >
            <TextInput name="reviewUrl" defaultValue={data.settings.reviewUrl} placeholder="https://g.page/..." />
            <TextArea name="reviewMessage" defaultValue={data.settings.reviewMessage} />
            <Button type="submit" disabled={!data.features.reviews}>
              Save review message
            </Button>
          </form>
          <form
            className="mt-3 space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              void run("Review request queued.", () => api("/api/growth/review", { method: "POST", body: JSON.stringify({ contactId: form.get("contactId") }) }));
            }}
          >
            <Select name="contactId" required defaultValue="">
              <option value="">Choose a contact</option>
              {data.contacts.map((contact) => (
                <option key={contact.id} value={contact.id}>
                  {contact.name}
                </option>
              ))}
            </Select>
            <Button type="submit" disabled={!data.features.reviews}>
              Request review
            </Button>
          </form>
          <ul className="mt-3 space-y-1 text-sm">
            {data.reviewRequests.length === 0 ? <li className="text-[var(--muted)]">No review requests yet.</li> : null}
            {data.reviewRequests.map((item) => (
              <li key={item.id}>
                {item.status}: {item.body}
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <h2 className="font-semibold">Call and meeting notetaker</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {data.features.notetaker ? "Paste a transcript to get a summary and action items." : `Included from Industrial Pro. This workspace is on ${data.planName}.`}
          </p>
          <form
            className="mt-3 space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              void run("Meeting note saved.", () =>
                api("/api/growth/note", { method: "POST", body: JSON.stringify({ title: form.get("title"), transcript: form.get("transcript"), contactId: form.get("contactId") }) }),
              );
            }}
          >
            <TextInput name="title" placeholder="Call title" />
            <Select name="contactId" defaultValue="">
              <option value="">No contact</option>
              {data.contacts.map((contact) => (
                <option key={contact.id} value={contact.id}>
                  {contact.name}
                </option>
              ))}
            </Select>
            <TextArea name="transcript" required placeholder="Paste the transcript" />
            <Button type="submit" disabled={!data.features.notetaker}>
              Summarize
            </Button>
          </form>
          <ul className="mt-3 space-y-2 text-sm">
            {data.meetingNotes.length === 0 ? <li className="text-[var(--muted)]">No notes yet.</li> : null}
            {data.meetingNotes.map((item) => (
              <li key={item.id} className="rounded-xl bg-[var(--raised)] p-3">
                <p className="font-semibold">{item.title}</p>
                <p>{item.summary}</p>
                <p className="text-[var(--muted)]">{item.actionItems}</p>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <h2 className="font-semibold">White-label</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {data.features.whiteLabel ? "Show your own product name in this workspace." : `Included on Industrial Ultimate. This workspace is on ${data.planName}.`}
          </p>
          <form
            className="mt-3 space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              void run("White-label settings saved.", () =>
                api("/api/growth", {
                  method: "PATCH",
                  body: JSON.stringify({ whiteLabelName: form.get("whiteLabelName"), whiteLabelHidePoweredBy: form.get("hide") === "on" }),
                }),
              );
            }}
          >
            <TextInput name="whiteLabelName" defaultValue={data.settings.whiteLabelName} placeholder="Your product name" disabled={!data.features.whiteLabel} />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="hide" defaultChecked={data.settings.whiteLabelHidePoweredBy} disabled={!data.features.whiteLabel} /> Hide the powered-by badge
            </label>
            <Button type="submit" disabled={!data.features.whiteLabel}>
              Save white-label
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
