import { createHmac, timingSafeEqual } from "crypto";
import type { ChannelConfig, InboxChannel } from "./types";

export function whatsappVerifyToken(config?: ChannelConfig | null) {
  return config?.verifyToken || process.env.WHATSAPP_VERIFY_TOKEN || "";
}

export function metaVerifyToken() {
  return process.env.WHATSAPP_VERIFY_TOKEN || process.env.META_VERIFY_TOKEN || "";
}

export async function whatsappVerifyAccepted(token: string) {
  if (!token) return false;
  const envToken = process.env.WHATSAPP_VERIFY_TOKEN?.trim();
  if (envToken && token === envToken) return true;
  const { viewDb } = await import("./store");
  return viewDb((db) => db.channelConfigs.some((item) => item.channel === "whatsapp" && item.verifyToken && item.verifyToken === token));
}

export function verifyMetaSignature(rawBody: string, header: string | null) {
  const secret = process.env.META_APP_SECRET?.trim();
  if (!secret) return true;
  if (!header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  const given = header.slice("sha256=".length);
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export type InboundPayload = {
  channel: InboxChannel;
  workspaceHint: { phoneNumberId?: string; pageId?: string; instagramAccountId?: string };
  externalThreadId: string;
  externalMessageId: string;
  name: string;
  phone: string;
  email: string;
  body: string;
  audioUrl: string | null;
  audioId: string | null;
  mediaId: string | null;
  mediaKind: string | null;
};

export function parseWhatsAppInbound(body: unknown): InboundPayload[] {
  const payload = body as {
    entry?: {
      changes?: {
        value?: {
          metadata?: { phone_number_id?: string };
          contacts?: { profile?: { name?: string }; wa_id?: string }[];
          messages?: {
            id?: string;
            from?: string;
            type?: string;
            text?: { body?: string };
            audio?: { id?: string };
            voice?: { id?: string };
            image?: { id?: string; caption?: string };
            document?: { id?: string; caption?: string; filename?: string };
            video?: { id?: string; caption?: string };
            button?: { text?: string };
          }[];
          statuses?: { id?: string; status?: string }[];
        };
      }[];
    }[];
  };
  const rows: InboundPayload[] = [];
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      const phoneNumberId = value?.metadata?.phone_number_id;
      const contact = value?.contacts?.[0];
      for (const message of value?.messages ?? []) {
        const audioId = message.audio?.id || message.voice?.id || null;
        const mediaId = message.image?.id || message.document?.id || message.video?.id || null;
        const caption = message.image?.caption || message.document?.caption || message.video?.caption || message.button?.text || "";
        rows.push({
          channel: "whatsapp",
          workspaceHint: { phoneNumberId },
          externalThreadId: message.from || contact?.wa_id || "",
          externalMessageId: message.id || "",
          name: contact?.profile?.name || message.from || "WhatsApp contact",
          phone: message.from || contact?.wa_id || "",
          email: "",
          body: message.text?.body || caption || (audioId ? "[Voice note]" : mediaId ? `[${message.type || "Media"}]` : ""),
          audioUrl: null,
          audioId,
          mediaId,
          mediaKind: message.image ? "image" : message.document ? "document" : message.video ? "video" : null,
        });
      }
    }
  }
  return rows.filter((row) => row.externalThreadId && (row.body || row.audioId));
}

export function parseMetaInbound(body: unknown): InboundPayload[] {
  const payload = body as {
    object?: string;
    entry?: {
      id?: string;
      messaging?: {
        sender?: { id?: string };
        recipient?: { id?: string };
        message?: { mid?: string; text?: string; attachments?: { type?: string; payload?: { url?: string } }[] };
      }[];
    }[];
  };
  const channel: InboxChannel = payload.object === "instagram" ? "instagram" : "messenger";
  const rows: InboundPayload[] = [];
  for (const entry of payload.entry ?? []) {
    for (const event of entry.messaging ?? []) {
      const text = event.message?.text || "";
      const audio = event.message?.attachments?.find((item) => item.type === "audio" || item.type === "file");
      if (!event.sender?.id || (!text && !audio)) continue;
      rows.push({
        channel,
        workspaceHint: channel === "instagram" ? { instagramAccountId: entry.id, pageId: entry.id } : { pageId: entry.id },
        externalThreadId: event.sender.id,
        externalMessageId: event.message?.mid || "",
        name: channel === "instagram" ? "Instagram contact" : "Messenger contact",
        phone: "",
        email: "",
        body: text || "[Attachment]",
        audioUrl: audio?.payload?.url || null,
        audioId: null,
        mediaId: null,
        mediaKind: null,
      });
    }
  }
  return rows;
}

export async function downloadWhatsAppMedia(mediaId: string, accessToken: string) {
  const meta = await fetch(`https://graph.facebook.com/v21.0/${mediaId}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!meta.ok) return null;
  const info = (await meta.json()) as { url?: string; mime_type?: string };
  if (!info.url) return null;
  const file = await fetch(info.url, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (!file.ok) return null;
  return { bytes: await file.arrayBuffer(), mimeType: info.mime_type || "audio/ogg", url: info.url };
}

export function parseWhatsAppStatuses(body: unknown) {
  const payload = body as {
    entry?: { changes?: { value?: { metadata?: { phone_number_id?: string }; statuses?: { id?: string; status?: string }[] } }[] }[];
  };
  const rows: { phoneNumberId: string; externalId: string; status: string }[] = [];
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const phoneNumberId = change.value?.metadata?.phone_number_id || "";
      for (const status of change.value?.statuses ?? []) {
        if (status.id && status.status) rows.push({ phoneNumberId, externalId: status.id, status: status.status });
      }
    }
  }
  return rows;
}

export async function sendWhatsAppText(input: { phoneNumberId: string; accessToken: string; to: string; body: string }) {
  const response = await fetch(`https://graph.facebook.com/v21.0/${input.phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${input.accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: input.to.replace(/\D/g, ""),
      type: "text",
      text: { body: input.body },
    }),
  });
  if (!response.ok) return { ok: false as const, id: "" };
  const data = (await response.json()) as { messages?: { id?: string }[] };
  return { ok: true as const, id: data.messages?.[0]?.id || "" };
}

export async function sendWhatsAppTemplate(input: {
  phoneNumberId: string;
  accessToken: string;
  to: string;
  name: string;
  language: string;
}) {
  const response = await fetch(`https://graph.facebook.com/v21.0/${input.phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${input.accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: input.to.replace(/\D/g, ""),
      type: "template",
      template: { name: input.name, language: { code: input.language || "en" } },
    }),
  });
  if (!response.ok) return { ok: false as const, id: "", error: await response.text() };
  const data = (await response.json()) as { messages?: { id?: string }[] };
  return { ok: true as const, id: data.messages?.[0]?.id || "", error: "" };
}

export async function sendWhatsAppMedia(input: {
  phoneNumberId: string;
  accessToken: string;
  to: string;
  link: string;
  kind: "image" | "document" | "video";
  caption?: string;
}) {
  const response = await fetch(`https://graph.facebook.com/v21.0/${input.phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${input.accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: input.to.replace(/\D/g, ""),
      type: input.kind,
      [input.kind]: { link: input.link, caption: input.caption || undefined },
    }),
  });
  if (!response.ok) return { ok: false as const, id: "" };
  const data = (await response.json()) as { messages?: { id?: string }[] };
  return { ok: true as const, id: data.messages?.[0]?.id || "" };
}

export async function listMetaTemplates(wabaId: string, accessToken: string) {
  const response = await fetch(`https://graph.facebook.com/v21.0/${wabaId}/message_templates?limit=100`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!response.ok) throw new Error("Could not sync WhatsApp templates from Meta.");
  const data = (await response.json()) as { data?: { name?: string; status?: string; language?: string; category?: string; components?: { type?: string; text?: string }[] }[] };
  return (data.data ?? []).map((item) => ({
    name: item.name || "",
    status: item.status || "UNKNOWN",
    language: item.language || "en",
    category: item.category || "UTILITY",
    body: item.components?.find((part) => part.type === "BODY")?.text || "",
  }));
}

export async function createMetaTemplate(input: {
  wabaId: string;
  accessToken: string;
  name: string;
  language: string;
  category: string;
  body: string;
}) {
  const response = await fetch(`https://graph.facebook.com/v21.0/${input.wabaId}/message_templates`, {
    method: "POST",
    headers: { Authorization: `Bearer ${input.accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      name: input.name,
      language: input.language,
      category: input.category || "UTILITY",
      components: [{ type: "BODY", text: input.body }],
    }),
  });
  if (!response.ok) throw new Error("Meta rejected this template. Check the name, language, and body.");
  return (await response.json()) as { id?: string; status?: string };
}

export async function sendMetaText(input: { pageAccessToken: string; recipientId: string; body: string }) {
  const response = await fetch(`https://graph.facebook.com/v21.0/me/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${input.pageAccessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ recipient: { id: input.recipientId }, message: { text: input.body } }),
  });
  return response.ok;
}
