import { logActivity } from "./activity";
import { HttpError } from "./errors";
import { assertFeature, openaiConfigured } from "./features";
import { newId, nowIso } from "./ids";
import { assertPlanLimit } from "./limits";
import { can } from "./permissions";
import { PLANS } from "./plans";
import { updateDb, viewDb } from "./store";
import type { Currency, Quote, QuoteLine, Role, Workspace } from "./types";

export function quoteTotals(quote: Pick<Quote, "lineItems" | "taxPercent" | "discountAmount">) {
  const subtotal = quote.lineItems.reduce((sum, line) => sum + line.qty * line.unitPrice, 0);
  const discount = Math.min(subtotal, Math.max(0, quote.discountAmount));
  const taxed = (subtotal - discount) * (1 + Math.max(0, quote.taxPercent) / 100);
  return {
    subtotal: Math.round(subtotal * 100) / 100,
    discount,
    tax: Math.round((taxed - (subtotal - discount)) * 100) / 100,
    total: Math.round(taxed * 100) / 100,
  };
}

function token() {
  return newId().replaceAll("-", "");
}

function requireWorkspace(db: { workspaces: Workspace[] }, workspaceId: string) {
  const workspace = db.workspaces.find((item) => item.id === workspaceId);
  if (!workspace) throw new HttpError(404, "Workspace not found");
  return workspace;
}

async function scopeSummary(title: string, lines: QuoteLine[], contactName: string) {
  const fallback = `${title} for ${contactName}: ${lines.map((line) => `${line.qty} × ${line.description}`).join(", ")}.`;
  if (!openaiConfigured()) return fallback;
  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4o-mini",
        temperature: 0.3,
        messages: [
          { role: "system", content: "Write a 2-sentence scope summary for a quote. Use only the facts given." },
          { role: "user", content: fallback },
        ],
      }),
    });
    if (!response.ok) return fallback;
    const data = (await response.json()) as { choices?: { message?: { content?: string } }[] };
    return data.choices?.[0]?.message?.content?.trim() || fallback;
  } catch {
    return fallback;
  }
}

export async function listQuotes(workspaceId: string) {
  return viewDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    return {
      quotes: db.quotes
        .filter((quote) => quote.workspaceId === workspaceId)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map((quote) => {
          const deal = quote.dealId ? db.deals.find((item) => item.id === quote.dealId) : undefined;
          const contactId = quote.contactId || deal?.contactId;
          return { ...quote, totals: quoteTotals(quote), contactName: db.contacts.find((item) => item.id === contactId)?.name ?? "" };
        }),
      deals: db.deals.filter((deal) => deal.workspaceId === workspaceId).map((deal) => ({ id: deal.id, title: deal.title, contactId: deal.contactId, amount: deal.amount })),
      contacts: db.contacts.filter((contact) => contact.workspaceId === workspaceId).map((contact) => ({ id: contact.id, name: contact.name })),
      currency: workspace.currency,
      features: PLANS[workspace.planTier].features,
    };
  });
}

export async function deleteQuote(workspaceId: string, role: Role, id: string) {
  if (!can(role, "delete")) throw new HttpError(403, "You cannot delete quotes");
  return updateDb((db) => {
    const quote = db.quotes.find((item) => item.id === id && item.workspaceId === workspaceId);
    if (!quote) throw new HttpError(404, "Quote not found");
    db.quotes = db.quotes.filter((item) => item.id !== id);
    logActivity(db, workspaceId, `${quote.title} was deleted.`);
    return { ok: true };
  });
}

export async function createQuote(
  workspaceId: string,
  role: Role,
  input: {
    title: string;
    dealId: string | null;
    contactId: string | null;
    lineItems: QuoteLine[];
    taxPercent: number;
    discountAmount: number;
    validityDate: string;
    currency?: Currency;
    aiScope?: boolean;
  },
) {
  if (!can(role, "write")) throw new HttpError(403, "You cannot create quotes");
  const preview = await viewDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertFeature(workspace, "quotes", "Quotes are included from Personal Pro upward. Upgrade on the Plans page.", "PERSONAL_PRO");
    const deal = input.dealId ? db.deals.find((item) => item.id === input.dealId && item.workspaceId === workspaceId) : undefined;
    const contactId = input.contactId || deal?.contactId || null;
    const contact = contactId ? db.contacts.find((item) => item.id === contactId) : undefined;
    return { workspace, deal, contact };
  });
  const lines = input.lineItems.filter((line) => line.description.trim()).map((line) => ({
    description: line.description.trim().slice(0, 180),
    qty: Math.max(1, Number(line.qty) || 1),
    unitPrice: Math.max(0, Number(line.unitPrice) || 0),
  }));
  if (lines.length === 0) throw new HttpError(400, "Add at least one line item");
  const summary = input.aiScope === false ? "" : await scopeSummary(input.title, lines, preview.contact?.name || "the client");
  return updateDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertPlanLimit(db, workspace, "quotes");
    const stamp = nowIso();
    const quote: Quote = {
      id: newId(),
      workspaceId,
      token: token(),
      dealId: preview.deal?.id ?? input.dealId,
      contactId: preview.contact?.id ?? input.contactId,
      title: input.title.slice(0, 160) || "Quote",
      currency: input.currency || workspace.currency,
      lineItems: lines,
      taxPercent: Math.max(0, input.taxPercent),
      discountAmount: Math.max(0, input.discountAmount),
      validityDate: input.validityDate || new Date(Date.now() + 14 * 86400_000).toISOString(),
      scopeSummary: summary,
      status: "sent",
      signerName: "",
      signatureData: "",
      signedAt: null,
      paidAt: null,
      createdAt: stamp,
      updatedAt: stamp,
    };
    db.quotes.push(quote);
    logActivity(db, workspaceId, `Quote ${quote.title} was created.`);
    return { ...quote, totals: quoteTotals(quote), sharePath: `/quote/${quote.token}` };
  });
}

export async function getQuote(workspaceId: string, id: string) {
  return viewDb((db) => {
    const quote = db.quotes.find((item) => item.id === id && item.workspaceId === workspaceId);
    if (!quote) throw new HttpError(404, "Quote not found");
    return { ...quote, totals: quoteTotals(quote), sharePath: `/quote/${quote.token}` };
  });
}

export async function publicQuote(tokenValue: string) {
  return viewDb((db) => {
    const quote = db.quotes.find((item) => item.token === tokenValue);
    if (!quote) throw new HttpError(404, "Quote not found");
    const workspace = requireWorkspace(db, quote.workspaceId);
    const contact = quote.contactId ? db.contacts.find((item) => item.id === quote.contactId) : undefined;
    return {
      quote: { ...quote, totals: quoteTotals(quote) },
      workspaceName: workspace.name,
      contactName: contact?.name ?? "",
      features: PLANS[workspace.planTier].features,
      paymentUrl: db.inboxSettings.find((item) => item.workspaceId === workspace.id)?.paymentUrl ?? "",
      safepayConfigured: Boolean(process.env.SAFEPAY_SECRET_KEY),
    };
  });
}

export async function signQuote(tokenValue: string, input: { signerName: string; signatureData: string }) {
  const name = input.signerName.trim();
  if (name.length < 2) throw new HttpError(400, "Enter the signer name");
  if (!input.signatureData.trim()) throw new HttpError(400, "Add a typed or drawn signature");
  const signed = await updateDb((db) => {
    const quote = db.quotes.find((item) => item.token === tokenValue);
    if (!quote) throw new HttpError(404, "Quote not found");
    const workspace = requireWorkspace(db, quote.workspaceId);
    assertFeature(workspace, "eSign", "E-sign quotes are included from Business Scale upward. Upgrade on the Plans page.", "BUSINESS_SCALE");
    if (quote.status === "paid") throw new HttpError(400, "This quote is already paid");
    quote.signerName = name.slice(0, 80);
    quote.signatureData = input.signatureData.slice(0, 20000);
    quote.signedAt = nowIso();
    quote.status = "signed";
    quote.updatedAt = quote.signedAt;
    if (quote.contactId) {
      db.notes.push({
        id: newId(),
        workspaceId: quote.workspaceId,
        contactId: quote.contactId,
        authorId: db.memberships.find((member) => member.workspaceId === quote.workspaceId && member.role === "OWNER")?.userId || "system",
        body: `${name} signed quote ${quote.title}.`,
        createdAt: quote.signedAt,
      });
    }
    logActivity(db, quote.workspaceId, `${name} signed quote ${quote.title}.`);
    return quote;
  });
  const { emitAutomation } = await import("./automations");
  await emitAutomation(signed.workspaceId, "quote.signed", { quoteId: signed.id, dealId: signed.dealId, contactId: signed.contactId });
  return signed;
}

export async function payQuote(tokenValue: string, source: "test" | "safepay" | "manual" = "test") {
  const paid = await updateDb((db) => {
    const quote = db.quotes.find((item) => item.token === tokenValue);
    if (!quote) throw new HttpError(404, "Quote not found");
    const workspace = requireWorkspace(db, quote.workspaceId);
    if (!PLANS[workspace.planTier].features.instantPay && source !== "manual") {
      assertFeature(workspace, "instantPay", "Instant pay is included from Business Scale upward. Upgrade on the Plans page.", "BUSINESS_SCALE");
    }
    quote.status = "paid";
    quote.paidAt = nowIso();
    quote.updatedAt = quote.paidAt;
    if (quote.dealId) {
      const deal = db.deals.find((item) => item.id === quote.dealId);
      const won = db.stages.find((stage) => stage.workspaceId === quote.workspaceId && stage.kind === "WON");
      if (deal && won) {
        deal.stageId = won.id;
        deal.amount = quoteTotals(quote).total || deal.amount;
        deal.updatedAt = quote.paidAt;
      }
    }
    if (quote.contactId) {
      const contact = db.contacts.find((item) => item.id === quote.contactId);
      if (contact) {
        contact.status = "CUSTOMER";
        contact.updatedAt = quote.paidAt;
      }
    }
    logActivity(db, quote.workspaceId, `Quote ${quote.title} was marked paid (${source}).`);
    return quote;
  });
  const { emitAutomation } = await import("./automations");
  await emitAutomation(paid.workspaceId, "quote.paid", { quoteId: paid.id, dealId: paid.dealId, contactId: paid.contactId });
  if (paid.dealId) await emitAutomation(paid.workspaceId, "deal.won", { dealId: paid.dealId, contactId: paid.contactId });
  return paid;
}
