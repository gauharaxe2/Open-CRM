"use client";

import { useState } from "react";
import { useLoad } from "@/components/use-load";
import { Button, Card, ErrorNote, Field, Loading, PageHeader, Select, TextInput } from "@/components/ui";
import { api } from "@/lib/client";

type Payload = {
  quotes: { id: string; title: string; status: string; token: string; contactName: string; totals: { total: number }; currency: string }[];
  deals: { id: string; title: string; contactId: string; amount: number }[];
  contacts: { id: string; name: string }[];
  features: { quotes: boolean };
};

export default function QuotesPage() {
  const { data, error, loading, reload } = useLoad<Payload>("/api/quotes");
  const [notice, setNotice] = useState("");

  if (loading) return <Loading label="Loading quotes" />;
  if (error || !data) return <ErrorNote message={error || "Could not load"} />;

  return (
    <div>
      <PageHeader eyebrow="Sales" title="Quotes" description="Create a branded quote from a deal or contact, then share the public link for signature and payment." />
      {notice ? <p className="mb-3 text-sm">{notice}</p> : null}
      {!data.features.quotes ? (
        <Card>
          <p className="text-sm">Quotes start on Personal Pro.</p>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <h2 className="font-semibold">New quote</h2>
            <form
              className="mt-3 space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                void api<{ quote: { token: string } }>("/api/quotes", {
                  method: "POST",
                  body: JSON.stringify({
                    title: form.get("title"),
                    dealId: form.get("dealId") || null,
                    contactId: form.get("contactId") || null,
                    taxPercent: Number(form.get("taxPercent") || 0),
                    discountAmount: Number(form.get("discountAmount") || 0),
                    validityDate: form.get("validityDate"),
                    lineItems: [{ description: form.get("description"), qty: Number(form.get("qty") || 1), unitPrice: Number(form.get("unitPrice") || 0) }],
                  }),
                })
                  .then((result) => {
                    setNotice(`Quote ready: /quote/${result.quote.token}`);
                    return reload();
                  })
                  .catch((err: unknown) => setNotice(err instanceof Error ? err.message : "Could not create quote"));
              }}
            >
              <Field label="Title">
                <TextInput name="title" required defaultValue="Project quote" />
              </Field>
              <Field label="Deal">
                <Select name="dealId" defaultValue={data.deals[0]?.id || ""}>
                  <option value="">No deal</option>
                  {data.deals.map((deal) => (
                    <option key={deal.id} value={deal.id}>
                      {deal.title}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Contact">
                <Select name="contactId" defaultValue={data.contacts[0]?.id || ""}>
                  <option value="">No contact</option>
                  {data.contacts.map((contact) => (
                    <option key={contact.id} value={contact.id}>
                      {contact.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Line item">
                <TextInput name="description" required defaultValue="Discovery and delivery" />
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <TextInput name="qty" type="number" defaultValue={1} />
                <TextInput name="unitPrice" type="number" defaultValue={25000} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <TextInput name="taxPercent" type="number" defaultValue={0} placeholder="Tax %" />
                <TextInput name="discountAmount" type="number" defaultValue={0} placeholder="Discount" />
              </div>
              <TextInput name="validityDate" type="date" />
              <Button type="submit">Create quote</Button>
            </form>
          </Card>
          <Card>
            <h2 className="font-semibold">Saved quotes</h2>
            <ul className="mt-3 space-y-2">
              {data.quotes.map((quote) => (
                <li key={quote.id} className="rounded-xl bg-[var(--raised)] p-3 text-sm">
                  <p className="font-semibold">
                    {quote.title} · {quote.status}
                  </p>
                  <p className="text-[var(--muted)]">
                    {quote.contactName} · {quote.currency} {quote.totals.total.toLocaleString()}
                  </p>
                  <div className="mt-1 flex items-center gap-3">
                    <a className="text-[#ff4d57]" href={`/quote/${quote.token}`} target="_blank" rel="noreferrer">
                      Open public quote
                    </a>
                    <button
                      className="font-semibold text-[#9f1239]"
                      onClick={() => {
                        if (!window.confirm(`Delete ${quote.title}?`)) return;
                        void api(`/api/quotes/${quote.id}`, { method: "DELETE" })
                          .then(() => {
                            setNotice("");
                            return reload();
                          })
                          .catch((err: unknown) => setNotice(err instanceof Error ? err.message : "Could not delete quote"));
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
    </div>
  );
}
