"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

type Payload = {
  workspaceName: string;
  paymentUrl: string;
  link: { amount: number; currency: string; note: string; url: string };
};

export function PayClient() {
  const params = useParams<{ id: string }>();
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch(`/api/public/pay/${params.id}`)
      .then(async (response) => {
        const body = (await response.json()) as Payload & { error?: string };
        if (!response.ok) throw new Error(body.error || "Payment link not found");
        setData(body);
      })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "Payment link not found"));
  }, [params.id]);

  if (error) return <p className="p-6 text-sm text-[#9f1239]">{error}</p>;
  if (!data) return <p className="p-6 text-sm text-[var(--muted)]">Loading payment link…</p>;

  return (
    <div className="mx-auto max-w-lg px-4 py-16">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#ff4d57]">Payment</p>
      <h1 className="mt-2 text-3xl font-semibold">{data.workspaceName}</h1>
      <p className="mt-3 text-lg">
        {data.link.currency} {data.link.amount.toLocaleString()}
      </p>
      {data.link.note ? <p className="mt-2 text-sm text-[var(--muted)]">{data.link.note}</p> : null}
      {data.paymentUrl ? (
        <a className="mt-6 inline-flex rounded-xl bg-[#e11d2e] px-4 py-3 text-sm font-semibold text-white" href={data.paymentUrl}>
          Continue to payment
        </a>
      ) : (
        <p className="mt-6 text-sm text-[var(--muted)]">The business will confirm payment details. This link records the amount on the conversation.</p>
      )}
    </div>
  );
}
