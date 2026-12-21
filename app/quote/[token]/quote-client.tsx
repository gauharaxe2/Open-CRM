"use client";

import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type Payload = {
  workspaceName: string;
  contactName: string;
  paymentUrl: string;
  features: { eSign: boolean; instantPay: boolean };
  quote: {
    title: string;
    currency: string;
    status: string;
    scopeSummary: string;
    validityDate: string;
    signerName: string;
    lineItems: { description: string; qty: number; unitPrice: number }[];
    totals: { subtotal: number; discount: number; tax: number; total: number };
  };
};

export function QuoteClient() {
  const params = useParams<{ token: string }>();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");
  const [signerName, setSignerName] = useState("");
  const [typed, setTyped] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    const response = await fetch(`/api/public/quote/${params.token}`);
    const body = (await response.json()) as Payload & { error?: string };
    if (!response.ok) throw new Error(body.error || "Quote not found");
    setData(body);
  }

  useEffect(() => {
    let active = true;
    fetch(`/api/public/quote/${params.token}`)
      .then(async (response) => {
        const body = (await response.json()) as Payload & { error?: string };
        if (!active) return;
        if (!response.ok) throw new Error(body.error || "Quote not found");
        setData(body);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Quote not found");
      });
    return () => {
      active = false;
    };
  }, [params.token]);

  function startDraw(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.strokeStyle = "#e11d2e";
    ctx.lineWidth = 2;
    const rect = canvas.getBoundingClientRect();
    ctx.beginPath();
    ctx.moveTo(event.clientX - rect.left, event.clientY - rect.top);
    canvas.setPointerCapture(event.pointerId);
    canvas.onpointermove = (move) => {
      ctx.lineTo(move.clientX - rect.left, move.clientY - rect.top);
      ctx.stroke();
    };
  }

  async function sign() {
    const drawn = canvasRef.current?.toDataURL() || "";
    const signatureData = typed.trim() || drawn;
    const response = await fetch(`/api/public/quote/${params.token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "sign", signerName, signatureData }),
    });
    const body = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(body.error || "Could not sign");
      return;
    }
    setNotice("Quote signed.");
    await load();
  }

  async function pay() {
    if (data?.paymentUrl) {
      window.location.href = data.paymentUrl;
      return;
    }
    const response = await fetch(`/api/public/quote/${params.token}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "pay", source: "test" }),
    });
    const body = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(body.error || "Could not mark paid");
      return;
    }
    setNotice("Payment recorded. The deal is marked won.");
    await load();
  }

  if (error && !data) return <p className="p-6 text-sm text-[#9f1239]">{error}</p>;
  if (!data) return <p className="p-6 text-sm text-[var(--muted)]">Loading quote…</p>;
  const quote = data.quote;

  return (
    <div className="mx-auto max-w-2xl px-4 py-10">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#ff4d57]">{data.workspaceName}</p>
      <h1 className="mt-2 text-3xl font-semibold">{quote.title}</h1>
      <p className="mt-1 text-sm text-[var(--muted)]">
        Prepared for {data.contactName || "the client"} · {quote.status} · valid until {new Date(quote.validityDate).toLocaleDateString()}
      </p>
      {quote.scopeSummary ? <p className="mt-4 text-sm">{quote.scopeSummary}</p> : null}
      <table className="mt-6 w-full text-left text-sm">
        <thead className="text-xs uppercase text-[var(--muted)]">
          <tr>
            <th className="py-2">Item</th>
            <th>Qty</th>
            <th>Price</th>
          </tr>
        </thead>
        <tbody>
          {quote.lineItems.map((line) => (
            <tr key={line.description} className="border-t border-[var(--line)]">
              <td className="py-2">{line.description}</td>
              <td>{line.qty}</td>
              <td>
                {quote.currency} {line.unitPrice.toLocaleString()}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-4 text-lg font-semibold">
        Total {quote.currency} {quote.totals.total.toLocaleString()}
      </p>
      {error ? <p className="mt-3 text-sm text-[#9f1239]">{error}</p> : null}
      {notice ? <p className="mt-3 text-sm">{notice}</p> : null}
      {data.features.eSign && quote.status !== "paid" && quote.status !== "signed" ? (
        <div className="mt-6 space-y-3 rounded-2xl border border-[var(--line)] p-4">
          <h2 className="font-semibold">Sign this quote</h2>
          <input className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--card)] px-3 py-2" placeholder="Signer name" value={signerName} onChange={(event) => setSignerName(event.target.value)} />
          <input className="w-full rounded-xl border border-[var(--line-strong)] bg-[var(--card)] px-3 py-2" placeholder="Or type your signature" value={typed} onChange={(event) => setTyped(event.target.value)} />
          <canvas ref={canvasRef} width={480} height={120} className="w-full rounded-xl border border-[var(--line)] bg-white" onPointerDown={startDraw} />
          <button className="rounded-xl bg-[#e11d2e] px-4 py-2 text-sm font-semibold text-white" onClick={() => void sign()}>
            Sign quote
          </button>
        </div>
      ) : null}
      {data.features.instantPay && quote.status !== "paid" ? (
        <button className="mt-4 rounded-xl bg-[#e11d2e] px-4 py-2 text-sm font-semibold text-white" onClick={() => void pay()}>
          Pay now
        </button>
      ) : null}
      {quote.status === "paid" ? <p className="mt-4 text-sm">This quote is paid.</p> : null}
      {quote.signerName ? <p className="mt-2 text-sm text-[var(--muted)]">Signed by {quote.signerName}</p> : null}
    </div>
  );
}
