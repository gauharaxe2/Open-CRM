import { createMetaTemplate, listMetaTemplates, sendWhatsAppMedia, sendWhatsAppTemplate, sendWhatsAppText } from "./channels";
import { HttpError } from "./errors";
import { assertChannelAllowed } from "./features";
import { fillTemplate } from "./fill";
import { newId, nowIso } from "./ids";
import { assertPlanLimit } from "./limits";
import { can } from "./permissions";
import { PLANS } from "./plans";
import { channelAccessToken } from "./inbox";
import { updateDb, viewDb } from "./store";
import type { Database, DeliveryStatus, Role, WhatsTemplate } from "./types";
import { DELIVERY_STATUSES, isOneOf } from "./types";

function requireWorkspace(db: Database, workspaceId: string) {
  const workspace = db.workspaces.find((item) => item.id === workspaceId);
  if (!workspace) throw new HttpError(404, "Workspace not found");
  return workspace;
}

function whatsappConfig(db: Database, workspaceId: string) {
  return db.channelConfigs.find((item) => item.workspaceId === workspaceId && item.channel === "whatsapp");
}

export function whatsappConnected(db: Database, workspaceId: string) {
  const config = whatsappConfig(db, workspaceId);
  return Boolean(config?.phoneNumberId && channelAccessToken(config));
}

export async function whatsappDesk(workspaceId: string, origin: string) {
  return viewDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    const config = whatsappConfig(db, workspaceId);
    const connected = whatsappConnected(db, workspaceId);
    const phone = (config?.businessPhone || "").replace(/\D/g, "");
    const contacts = db.contacts.filter((item) => item.workspaceId === workspaceId);
    return {
      connected,
      allowed: PLANS[workspace.planTier].features.omnichannel,
      broadcastsAllowed: PLANS[workspace.planTier].features.whatsappBroadcasts,
      planName: PLANS[workspace.planTier].name,
      channel: config
        ? {
            enabled: config.enabled,
            phoneNumberId: config.phoneNumberId,
            wabaId: config.wabaId || "",
            businessPhone: config.businessPhone || "",
            verifyToken: config.verifyToken,
            accessTokenSet: Boolean(channelAccessToken(config)),
          }
        : null,
      webhookUrl: `${origin.replace(/\/$/, "")}/api/webhooks/whatsapp`,
      clickToChat: phone ? `https://wa.me/${phone}` : "",
      widgetSnippet: phone
        ? `<a href="https://wa.me/${phone}?text=${encodeURIComponent("Hi, I would like to chat.")}" target="_blank" rel="noreferrer">Chat on WhatsApp</a>`
        : "",
      templates: db.templates.filter((item) => item.workspaceId === workspaceId),
      contacts: contacts.map((item) => ({
        id: item.id,
        name: item.name,
        phone: item.phone,
        tags: item.tags,
        whatsappOptIn: item.whatsappOptIn !== false,
      })),
      tags: [...new Set(contacts.flatMap((item) => item.tags))].sort(),
      broadcasts: db.broadcasts.filter((item) => item.workspaceId === workspaceId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      quotes: db.quotes
        .filter((item) => item.workspaceId === workspaceId)
        .slice(0, 20)
        .map((item) => ({ id: item.id, title: item.title, token: item.token, contactId: item.contactId })),
      guide: [
        "Create a Meta app and add the WhatsApp product.",
        "Copy the Phone number ID, WhatsApp Business Account ID, and a permanent access token.",
        "Paste them here with a verify token you choose.",
        `Set the Meta webhook callback URL to ${origin.replace(/\/$/, "")}/api/webhooks/whatsapp and use the same verify token.`,
        "Subscribe the app to messages.",
      ],
    };
  });
}

export async function applyWhatsAppStatuses(rows: { phoneNumberId: string; externalId: string; status: string }[]) {
  if (!rows.length) return;
  await updateDb((db) => {
    for (const row of rows) {
      const config = db.channelConfigs.find((item) => item.channel === "whatsapp" && item.phoneNumberId === row.phoneNumberId);
      if (!config) continue;
      const message = db.inboxMessages.find((item) => item.workspaceId === config.workspaceId && item.externalId === row.externalId);
      if (!message) continue;
      const status = row.status === "failed" ? "failed" : row.status;
      if (isOneOf(DELIVERY_STATUSES, status)) message.deliveryStatus = status as DeliveryStatus;
    }
  });
}

export async function syncWhatsAppTemplates(workspaceId: string, role: Role) {
  if (!can(role, "templates")) throw new HttpError(403, "You cannot sync templates");
  const snapshot = await viewDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertChannelAllowed(workspace, "whatsapp");
    const config = whatsappConfig(db, workspaceId);
    return { wabaId: config?.wabaId || "", token: channelAccessToken(config) };
  });
  if (!snapshot.wabaId || !snapshot.token) throw new HttpError(400, "Connect WhatsApp and add the WhatsApp Business Account ID before syncing templates.");
  const remote = await listMetaTemplates(snapshot.wabaId, snapshot.token);
  return updateDb((db) => {
    for (const item of remote) {
      if (!item.name) continue;
      const existing = db.templates.find((template) => template.workspaceId === workspaceId && template.metaName === item.name);
      if (existing) {
        existing.metaStatus = item.status;
        existing.metaLanguage = item.language;
        existing.category = item.category;
        if (item.body) existing.body = item.body;
      } else {
        const template: WhatsTemplate = {
          id: newId(),
          workspaceId,
          name: item.name,
          body: item.body || item.name,
          language: item.language.startsWith("ur") ? "ur" : "en",
          metaName: item.name,
          metaLanguage: item.language,
          metaStatus: item.status,
          category: item.category,
          createdAt: nowIso(),
        };
        db.templates.push(template);
      }
    }
    return { synced: remote.length, templates: db.templates.filter((item) => item.workspaceId === workspaceId) };
  });
}

export async function submitWhatsAppTemplate(
  workspaceId: string,
  role: Role,
  input: { name: string; body: string; language: string; category: string },
) {
  if (!can(role, "templates")) throw new HttpError(403, "You cannot submit templates");
  const snapshot = await viewDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertChannelAllowed(workspace, "whatsapp");
    assertPlanLimit(db, workspace, "whatsappTemplates");
    const config = whatsappConfig(db, workspaceId);
    return { wabaId: config?.wabaId || "", token: channelAccessToken(config) };
  });
  if (!snapshot.wabaId || !snapshot.token) throw new HttpError(400, "Connect WhatsApp before submitting a template to Meta.");
  const metaName = input.name.toLowerCase().replace(/[^a-z0-9_]+/g, "_").slice(0, 60);
  const created = await createMetaTemplate({
    wabaId: snapshot.wabaId,
    accessToken: snapshot.token,
    name: metaName,
    language: input.language || "en",
    category: input.category || "UTILITY",
    body: input.body,
  });
  return updateDb((db) => {
    const template: WhatsTemplate = {
      id: newId(),
      workspaceId,
      name: input.name,
      body: input.body,
      language: input.language.startsWith("ur") ? "ur" : "en",
      metaName,
      metaLanguage: input.language || "en",
      metaStatus: created.status || "PENDING",
      category: input.category || "UTILITY",
      createdAt: nowIso(),
    };
    db.templates.push(template);
    return template;
  });
}

async function sendToContact(workspaceId: string, contactId: string, body: string, template?: WhatsTemplate | null) {
  const snapshot = await viewDb((db) => {
    const contact = db.contacts.find((item) => item.id === contactId && item.workspaceId === workspaceId);
    const config = whatsappConfig(db, workspaceId);
    return { contact, config, token: channelAccessToken(config) };
  });
  if (!snapshot.contact?.phone) throw new HttpError(400, "This contact has no phone number.");
  if (snapshot.contact.whatsappOptIn === false) throw new HttpError(400, "This contact opted out of WhatsApp.");
  if (!snapshot.config?.phoneNumberId || !snapshot.token) throw new HttpError(400, "WhatsApp is not connected for this workspace.");
  if (template?.metaName && template.metaStatus === "APPROVED") {
    return sendWhatsAppTemplate({
      phoneNumberId: snapshot.config.phoneNumberId,
      accessToken: snapshot.token,
      to: snapshot.contact.phone,
      name: template.metaName,
      language: template.metaLanguage || "en",
    });
  }
  return sendWhatsAppText({
    phoneNumberId: snapshot.config.phoneNumberId,
    accessToken: snapshot.token,
    to: snapshot.contact.phone,
    body,
  });
}

export async function sendWhatsAppQuote(workspaceId: string, role: Role, quoteId: string, origin: string) {
  if (!can(role, "write")) throw new HttpError(403, "You cannot send quotes");
  const quote = await viewDb((db) => db.quotes.find((item) => item.id === quoteId && item.workspaceId === workspaceId));
  if (!quote) throw new HttpError(404, "Quote not found");
  const link = `${origin.replace(/\/$/, "")}/quote/${quote.token}`;
  if (!quote.contactId) throw new HttpError(400, "This quote is not linked to a contact.");
  const result = await sendToContact(workspaceId, quote.contactId, `Here is your quote "${quote.title}": ${link}`);
  if (!result.ok) throw new HttpError(502, "WhatsApp did not accept the quote message.");
  return { ok: true, link };
}

export async function sendWhatsAppMediaMessage(
  workspaceId: string,
  role: Role,
  input: { contactId: string; link: string; kind: "image" | "document" | "video"; caption: string },
) {
  if (!can(role, "write")) throw new HttpError(403, "You cannot send media");
  const snapshot = await viewDb((db) => {
    const contact = db.contacts.find((item) => item.id === input.contactId && item.workspaceId === workspaceId);
    const config = whatsappConfig(db, workspaceId);
    return { contact, config, token: channelAccessToken(config) };
  });
  if (!snapshot.contact?.phone) throw new HttpError(400, "This contact has no phone number.");
  if (snapshot.contact.whatsappOptIn === false) throw new HttpError(400, "This contact opted out of WhatsApp.");
  if (!snapshot.config?.phoneNumberId || !snapshot.token) throw new HttpError(400, "WhatsApp is not connected for this workspace.");
  const result = await sendWhatsAppMedia({
    phoneNumberId: snapshot.config.phoneNumberId,
    accessToken: snapshot.token,
    to: snapshot.contact.phone,
    link: input.link,
    kind: input.kind,
    caption: input.caption,
  });
  if (!result.ok) throw new HttpError(502, "WhatsApp did not accept the media message.");
  return result;
}

export async function sendWhatsAppBroadcast(
  workspaceId: string,
  role: Role,
  input: { name: string; tag: string; templateId: string; body: string },
) {
  if (!can(role, "write")) throw new HttpError(403, "You cannot send broadcasts");
  const snapshot = await viewDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    if (!PLANS[workspace.planTier].features.whatsappBroadcasts) {
      throw new HttpError(403, "WhatsApp broadcasts are included from Business Core upward.");
    }
    assertChannelAllowed(workspace, "whatsapp");
    const template = db.templates.find((item) => item.id === input.templateId && item.workspaceId === workspaceId) ?? null;
    const contacts = db.contacts.filter(
      (item) => item.workspaceId === workspaceId && item.phone && (!input.tag || item.tags.includes(input.tag)),
    );
    return { template, contacts, connected: whatsappConnected(db, workspaceId) };
  });
  if (!snapshot.connected) throw new HttpError(400, "Connect WhatsApp before sending a broadcast.");
  let sent = 0;
  let skipped = 0;
  let failed = 0;
  for (const contact of snapshot.contacts) {
    if (contact.whatsappOptIn === false) {
      skipped += 1;
      continue;
    }
    const body = fillTemplate(snapshot.template?.body || input.body, {
      name: contact.name,
      company: contact.company,
      deal: "",
      amount: "",
    });
    try {
      const result = await sendToContact(workspaceId, contact.id, body, snapshot.template);
      if (result.ok) sent += 1;
      else failed += 1;
    } catch {
      failed += 1;
    }
  }
  return updateDb((db) => {
    const row = {
      id: newId(),
      workspaceId,
      name: input.name || "Broadcast",
      tag: input.tag,
      templateId: input.templateId,
      body: input.body,
      status: failed && sent ? ("partial" as const) : failed ? ("failed" as const) : ("sent" as const),
      sent,
      skipped,
      failed,
      createdAt: nowIso(),
    };
    db.broadcasts.push(row);
    return row;
  });
}

export async function setWhatsAppOptIn(workspaceId: string, role: Role, contactId: string, optIn: boolean) {
  if (!can(role, "write")) throw new HttpError(403, "You cannot update contacts");
  return updateDb((db) => {
    const contact = db.contacts.find((item) => item.id === contactId && item.workspaceId === workspaceId);
    if (!contact) throw new HttpError(404, "Contact not found");
    contact.whatsappOptIn = optIn;
    contact.updatedAt = nowIso();
    return { id: contact.id, whatsappOptIn: contact.whatsappOptIn };
  });
}
