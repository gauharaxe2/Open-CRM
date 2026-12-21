"use client";

import { useMemo, useState } from "react";
import { api } from "@/lib/client";
import { money } from "@/lib/format";
import { fillTemplate, whatsappNumber } from "@/lib/fill";
import type { Currency, DraftTone, TemplateLanguage, WhatsTemplate } from "@/lib/types";
import { Button, ErrorNote, Field, Select, TextArea } from "./ui";

type DealOption = { id: string; title: string; amount: number; contactId?: string };
type ContactOption = { id: string; name: string; phone: string; company: string };

const TONE_LABEL: Record<DraftTone, string> = {
  warm: "Warm",
  professional: "Professional",
  reminder: "Follow-up reminder",
  closing: "Closing",
};

export function MessageStudio({
  contacts,
  contactId,
  deals,
  templates,
  currency,
  onContactChange,
}: {
  contacts: ContactOption[];
  contactId: string;
  deals: DealOption[];
  templates: WhatsTemplate[];
  currency: Currency;
  onContactChange?: (id: string) => void;
}) {
  const contact = contacts.find((item) => item.id === contactId) || contacts[0];
  const related = deals.filter((deal) => !deal.contactId || deal.contactId === contact?.id);
  const [dealId, setDealId] = useState(related[0]?.id || "");
  const [templateId, setTemplateId] = useState(templates[0]?.id || "");
  const [language, setLanguage] = useState<TemplateLanguage>("en");
  const [tone, setTone] = useState<DraftTone>("warm");
  const [message, setMessage] = useState("");
  const [source, setSource] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [copied, setCopied] = useState(false);

  const deal = deals.find((item) => item.id === dealId);
  const vars = useMemo(() => {
    if (!contact) return { name: "", company: "", deal: "", amount: "" };
    return {
      name: contact.name,
      company: contact.company || "your team",
      deal: deal?.title || "your enquiry",
      amount: deal ? money(deal.amount, currency) : "—",
    };
  }, [contact, deal, currency]);

  function applyTemplate(id: string) {
    setTemplateId(id);
    const template = templates.find((item) => item.id === id);
    if (!template) return;
    setLanguage(template.language);
    setMessage(fillTemplate(template.body, vars));
    setSource("template");
    setCopied(false);
  }

  async function generate() {
    if (!contact) return;
    setPending(true);
    setError("");
    try {
      const result = await api<{ message: string; source: string }>("/api/draft", {
        method: "POST",
        body: JSON.stringify({ contactId: contact.id, dealId: dealId || undefined, language, tone }),
      });
      setMessage(result.message);
      setSource(result.source);
      setCopied(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not draft");
    } finally {
      setPending(false);
    }
  }

  async function copy() {
    await navigator.clipboard.writeText(message);
    setCopied(true);
  }

  const phone = whatsappNumber(contact?.phone || "");
  const wa = phone && message ? `https://wa.me/${phone}?text=${encodeURIComponent(message)}` : "";

  return (
    <div className="space-y-3">
      {onContactChange ? (
        <Field label="Contact">
          <Select value={contact?.id || ""} onChange={(event) => onContactChange(event.target.value)}>
            {contacts.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </Select>
        </Field>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Template">
          <Select value={templateId} onChange={(event) => applyTemplate(event.target.value)}>
            <option value="">Choose a template</option>
            {templates.map((template) => (
              <option key={template.id} value={template.id}>
                {template.name} · {template.language}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Deal">
          <Select value={dealId} onChange={(event) => setDealId(event.target.value)}>
            <option value="">No deal</option>
            {related.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Language">
          <Select value={language} onChange={(event) => setLanguage(event.target.value as TemplateLanguage)}>
            <option value="en">English</option>
            <option value="ur">Urdu</option>
            <option value="roman">Roman Urdu</option>
          </Select>
        </Field>
        <Field label="Tone">
          <Select value={tone} onChange={(event) => setTone(event.target.value as DraftTone)}>
            {(Object.keys(TONE_LABEL) as DraftTone[]).map((item) => (
              <option key={item} value={item}>
                {TONE_LABEL[item]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <TextArea className={language === "ur" ? "urdu" : ""} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="The message appears here. Generate a draft or apply a template." />
      <ErrorNote message={error} />
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void generate()} disabled={pending || !contact}>
          {pending ? "Drafting…" : "Generate follow-up"}
        </Button>
        <Button variant="ghost" onClick={() => void copy()} disabled={!message}>
          {copied ? "Copied" : "Copy"}
        </Button>
        {wa ? (
          <a className="inline-flex items-center rounded-xl bg-[#128C7E] px-3.5 py-2.5 text-sm font-semibold text-white" href={wa} target="_blank" rel="noreferrer">
            Open WhatsApp
          </a>
        ) : (
          <span className="self-center text-xs text-[var(--muted)]">Add a phone number with a country code to open WhatsApp.</span>
        )}
      </div>
      {source ? (
        <p className="text-xs text-[var(--muted)]">{source === "openai" ? "Drafted with OpenAI." : "Drafted from the built-in templates. Add OPENAI_API_KEY later if you want model drafts."}</p>
      ) : (
        <p className="text-xs text-[var(--muted)]">Placeholders: {"{{name}}"}, {"{{company}}"}, {"{{deal}}"}, {"{{amount}}"}.</p>
      )}
    </div>
  );
}
