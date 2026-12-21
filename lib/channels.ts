import { createHmac, timingSafeEqual } from "crypto";
import type { ChannelConfig, InboxChannel } from "./types";

export function whatsappVerifyToken(config?: ChannelConfig | null) {
  return config?.verifyToken || process.env.WHATSAPP_VERIFY_TOKEN || "open-crm-verify";
}

export function metaVerifyToken() {
  return process.env.WHATSAPP_VERIFY_TOKEN || process.env.META_VERIFY_TOKEN || "open-crm-verify";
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
          }[];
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
        rows.push({
          channel: "whatsapp",
          workspaceHint: { phoneNumberId },
          externalThreadId: message.from || contact?.wa_id || "",
          externalMessageId: message.id || "",
          name: contact?.profile?.name || message.from || "WhatsApp contact",
          phone: message.from || contact?.wa_id || "",
          email: "",
          body: message.text?.body || (audioId ? "[Voice note]" : ""),
          audioUrl: null,
          audioId,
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
  return response.ok;
}

export async function sendMetaText(input: { pageAccessToken: string; recipientId: string; body: string }) {
  const response = await fetch(`https://graph.facebook.com/v21.0/me/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${input.pageAccessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ recipient: { id: input.recipientId }, message: { text: input.body } }),
  });
  return response.ok;
}
