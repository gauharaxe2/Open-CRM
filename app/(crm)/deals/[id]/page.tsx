"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Badge, Button, Card, ErrorNote, Loading, PageHeader, Select } from "@/components/ui";
import { api } from "@/lib/client";
import { money } from "@/lib/format";
import type { Currency } from "@/lib/types";

type Payload = {
  deal: { id: string; title: string; amount: number; contactName: string; contactPhone: string; stageName: string; contactId: string };
  quotes: { id: string; title: string; status: string; token: string }[];
  coachEnabled: boolean;
  quotesEnabled: boolean;
  score: { score: number; nextAction: string; stale: boolean } | null;
  currency: Currency;
};

type Coach = { draft: string; nextAction: string; score: number };

export default function DealDetailPage() {
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<Payload | null>(null);
  const [coach, setCoach] = useState<Coach | null>(null);
  const [language, setLanguage] = useState("en");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function reload() {
    setData(await api<Payload>(`/api/deals/${params.id}`));
  }

  useEffect(() => {
    let active = true;
    api<Payload>(`/api/deals/${params.id}`)
      .then((value) => {
        if (active) setData(value);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Deal not found");
      });
    return () => {
      active = false;
    };
  }, [params.id]);

  if (error) return <ErrorNote message={error} />;
  if (!data) return <Loading label="Loading deal" />;

  return (
    <div>
      <PageHeader
        eyebrow="Deal"
        title={data.deal.title}
        description={`${data.deal.contactName} · ${data.deal.stageName} · ${money(data.deal.amount, data.currency)}`}
        actions={
          <Link href="/pipeline" className="text-sm font-semibold text-[#ff4d57]">
            Back to pipeline
          </Link>
        }
      />
      {notice ? <p className="mb-3 text-sm">{notice}</p> : null}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="font-semibold">Deal coach</h2>
          {data.coachEnabled && data.score ? (
            <>
              <p className="mt-2 text-3xl font-semibold">{data.score.score}</p>
              <p className="text-sm text-[var(--muted)]">{data.score.nextAction}</p>
              {data.score.stale ? <Badge tone="rose">Stale</Badge> : <Badge tone="green">Active</Badge>}
              <div className="mt-3 flex gap-2">
                <Select value={language} onChange={(event) => setLanguage(event.target.value)}>
                  <option value="en">English</option>
                  <option value="ur">Urdu</option>
                  <option value="roman">Roman Urdu</option>
                </Select>
                <Button onClick={() => void api<Coach>(`/api/deals/${data.deal.id}/coach?language=${language}`).then(setCoach)}>Draft follow-up</Button>
              </div>
              {coach ? <p className="mt-3 whitespace-pre-wrap text-sm">{coach.draft}</p> : null}
            </>
          ) : (
            <p className="mt-2 text-sm text-[var(--muted)]">Deal Coach starts on Business Growth.</p>
          )}
        </Card>
        <Card>
          <h2 className="font-semibold">Quotes</h2>
          {data.quotesEnabled ? (
            <Button
              className="mt-3"
              onClick={() =>
                void api<{ quote: { token: string } }>("/api/quotes", {
                  method: "POST",
                  body: JSON.stringify({
                    title: `${data.deal.title} quote`,
                    dealId: data.deal.id,
                    contactId: data.deal.contactId,
                    lineItems: [{ description: data.deal.title, qty: 1, unitPrice: data.deal.amount || 0 }],
                  }),
                }).then(async (result) => {
                  setNotice(`Quote ready: /quote/${result.quote.token}`);
                  await reload();
                  window.open(`/quote/${result.quote.token}`, "_blank");
                })
              }
            >
              Send quote
            </Button>
          ) : (
            <p className="mt-2 text-sm text-[var(--muted)]">Quotes start on Personal Pro.</p>
          )}
          <ul className="mt-3 space-y-2 text-sm">
            {data.quotes.map((quote) => (
              <li key={quote.id}>
                <a href={`/quote/${quote.token}`} className="text-[#ff4d57]">
                  {quote.title} · {quote.status}
                </a>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
