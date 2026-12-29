import { logActivity } from "./activity";
import { decideAgentReply, suggestCopilotReply, transcribeAudio } from "./ai-runtime";
import { downloadWhatsAppMedia, sendMetaText, sendWhatsAppText, type InboundPayload } from "./channels";
import { openSecret, sealSecret, secretIsSet } from "./secrets";
import { HttpError } from "./errors";
import { assertAiAgentAllowed, assertChannelAllowed, channelLabel, monthKey, openaiConfigured } from "./features";
import { newId, nowIso } from "./ids";
import { fetchWebsiteText } from "./knowledge";
import { wantsHuman } from "./language";
import { assertPlanLimit } from "./limits";
import { emailConfigured, sendMail } from "./mail";
import { can } from "./permissions";
import { PLANS, planAllowsChannel } from "./plans";
import { updateDb, viewDb } from "./store";
import type {
  AgentLanguageMode,
  AiAgent,
  AssignMode,
  ChannelConfig,
  Contact,
  Conversation,
  ConversationStatus,
  Database,
  InboxChannel,
  InboxMessage,
  InboxSettings,
  KnowledgeKind,
  MessageKind,
  PlanTier,
  QualificationState,
  Role,
  SavedReply,
  Workspace,
} from "./types";
import { AGENT_LANGUAGE_MODES, ASSIGN_MODES, CONVERSATION_STATUSES, INBOX_CHANNELS, KNOWLEDGE_KINDS, isOneOf } from "./types";

const DEFAULT_HANDOFF = ["human", "agent", "representative", "manager"];

function requireWorkspace(db: Database, workspaceId: string) {
  const workspace = db.workspaces.find((item) => item.id === workspaceId);
  if (!workspace) throw new HttpError(404, "Workspace not found");
  return workspace;
}

function assertWritable(workspace: Workspace) {
  if (workspace.planStatus === "SUSPENDED") {
    throw new HttpError(403, "This workspace is suspended. A platform admin can restore it.");
  }
}

function userName(db: Database, id: string | null) {
  if (!id) return "";
  return db.users.find((user) => user.id === id)?.name ?? "";
}

function membersOf(db: Database, workspaceId: string) {
  return db.memberships
    .filter((member) => member.workspaceId === workspaceId)
    .map((member) => ({
      userId: member.userId,
      name: userName(db, member.userId),
      email: db.users.find((user) => user.id === member.userId)?.email ?? "",
      role: member.role,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function emptyQualification(): QualificationState {
  return { need: "", budget: "", timeline: "", step: "need" };
}

function defaultSettings(workspaceId: string): InboxSettings {
  return {
    id: workspaceId,
    workspaceId,
    autoAssign: true,
    assignMode: "least_busy",
    slaMinutes: 15,
    lastAssigneeIndex: 0,
    bookingUrl: "",
    paymentUrl: "",
    widgetGreeting: "Hi, how can we help?",
    widgetColor: "#e11d2e",
    updatedAt: nowIso(),
  };
}

function ensureSettings(db: Database, workspaceId: string) {
  let settings = db.inboxSettings.find((item) => item.workspaceId === workspaceId);
  if (!settings) {
    settings = defaultSettings(workspaceId);
    db.inboxSettings.push(settings);
  }
  return settings;
}

function defaultChannel(workspaceId: string, channel: InboxChannel): ChannelConfig {
  return {
    id: `${workspaceId}:${channel}`,
    workspaceId,
    channel,
    enabled: channel === "email" || channel === "webchat",
    displayName: channelLabel(channel),
    phoneNumberId: "",
    wabaId: "",
    businessPhone: "",
    accessToken: "",
    verifyToken: "",
    pageId: "",
    pageAccessToken: "",
    instagramAccountId: "",
    inboundAddress: "",
    updatedAt: nowIso(),
  };
}

function ensureChannels(db: Database, workspaceId: string) {
  for (const channel of INBOX_CHANNELS) {
    if (!db.channelConfigs.some((item) => item.workspaceId === workspaceId && item.channel === channel)) {
      db.channelConfigs.push(defaultChannel(workspaceId, channel));
    }
  }
  return db.channelConfigs.filter((item) => item.workspaceId === workspaceId);
}

function maskSecret(value: string) {
  if (!value) return "";
  if (value.length <= 6) return "••••";
  return `${value.slice(0, 3)}••••${value.slice(-2)}`;
}

function publicChannel(config: ChannelConfig) {
  const accessToken = openSecret(config.accessToken);
  const pageAccessToken = openSecret(config.pageAccessToken);
  return {
    ...config,
    wabaId: config.wabaId || "",
    businessPhone: config.businessPhone || "",
    accessToken: maskSecret(accessToken),
    pageAccessToken: maskSecret(pageAccessToken),
    accessTokenSet: secretIsSet(config.accessToken),
    pageAccessTokenSet: secretIsSet(config.pageAccessToken),
  };
}

export function channelAccessToken(config: ChannelConfig | undefined) {
  return openSecret(config?.accessToken || "");
}

function bumpAiUsage(db: Database, workspace: Workspace) {
  const month = monthKey();
  let row = db.aiUsage.find((item) => item.workspaceId === workspace.id && item.month === month);
  if (!row) {
    row = { id: `${workspace.id}:${month}`, workspaceId: workspace.id, month, messages: 0 };
    db.aiUsage.push(row);
  }
  const limit = PLANS[workspace.planTier].limits.aiMessagesMonthly;
  if (limit < 1_000_000 && row.messages >= limit) {
    throw new HttpError(403, `This workspace has reached the ${PLANS[workspace.planTier].name} limit of ${limit} AI messages this month.`, {
      code: "PLAN_LIMIT",
      resource: "aiMessagesMonthly",
      usage: row.messages,
      limit,
      planTier: workspace.planTier,
      upgradePath: "/settings/plans",
    });
  }
  row.messages += 1;
}

function slaState(conversation: Conversation, slaMinutes: number) {
  if (conversation.status === "resolved" || !conversation.lastInboundAt) return { waiting: false, minutes: 0, breached: false };
  if (conversation.lastOutboundAt && conversation.lastOutboundAt >= conversation.lastInboundAt) {
    return { waiting: false, minutes: 0, breached: false };
  }
  const minutes = Math.max(0, Math.round((Date.now() - Date.parse(conversation.lastInboundAt)) / 60000));
  return { waiting: true, minutes, breached: minutes >= slaMinutes };
}

function conversationDto(db: Database, conversation: Conversation, slaMinutes: number) {
  const contact = db.contacts.find((item) => item.id === conversation.contactId);
  const deal = conversation.dealId ? db.deals.find((item) => item.id === conversation.dealId) : undefined;
  const sla = slaState(conversation, slaMinutes);
  return {
    ...conversation,
    contactName: contact?.name ?? "Unknown contact",
    contactPhone: contact?.phone ?? "",
    contactEmail: contact?.email ?? "",
    dealTitle: deal?.title ?? "",
    assigneeName: userName(db, conversation.assigneeId),
    slaWaiting: sla.waiting,
    slaMinutes: sla.minutes,
    slaBreached: sla.breached,
  };
}

function pickAssignee(db: Database, workspaceId: string, settings: InboxSettings) {
  const members = membersOf(db, workspaceId);
  if (members.length === 0) return null;
  if (settings.assignMode === "round_robin") {
    const index = settings.lastAssigneeIndex % members.length;
    settings.lastAssigneeIndex = index + 1;
    return members[index]?.userId ?? null;
  }
  const open = db.conversations.filter((item) => item.workspaceId === workspaceId && item.status !== "resolved");
  let best = members[0];
  let bestCount = Number.POSITIVE_INFINITY;
  for (const member of members) {
    const count = open.filter((item) => item.assigneeId === member.userId).length;
    if (count < bestCount) {
      best = member;
      bestCount = count;
    }
  }
  return best?.userId ?? null;
}

function findContact(db: Database, workspaceId: string, input: { phone?: string; email?: string; visitorId?: string; name?: string }) {
  const phone = (input.phone || "").replace(/\D/g, "");
  const email = (input.email || "").trim().toLowerCase();
  return (
    db.contacts.find((contact) => {
      if (contact.workspaceId !== workspaceId) return false;
      if (email && contact.email === email) return true;
      if (phone && contact.phone.replace(/\D/g, "") === phone) return true;
      if (input.visitorId && contact.custom.visitorId === input.visitorId) return true;
      return false;
    }) ?? null
  );
}

function createInboundContact(
  db: Database,
  workspace: Workspace,
  input: { name: string; phone: string; email: string; channel: InboxChannel; visitorId?: string },
) {
  const stamp = nowIso();
  const contact: Contact = {
    id: newId(),
    workspaceId: workspace.id,
    name: input.name.slice(0, 120) || `${channelLabel(input.channel)} contact`,
    email: input.email,
    phone: input.phone,
    company: "",
    status: "LEAD",
    source: channelLabel(input.channel),
    tags: ["inbox"],
    assigneeId: null,
    whatsappOptIn: input.channel === "whatsapp",
    custom: input.visitorId ? { visitorId: input.visitorId } : {},
    createdAt: stamp,
    updatedAt: stamp,
  };
  db.contacts.push(contact);
  logActivity(db, workspace.id, `${contact.name} was added from ${channelLabel(input.channel)}.`);
  return contact;
}

function ensureDeal(db: Database, workspace: Workspace, contact: Contact) {
  const existing = db.deals.find((deal) => deal.workspaceId === workspace.id && deal.contactId === contact.id);
  if (existing) return existing;
  const stage = db.stages.filter((item) => item.workspaceId === workspace.id).sort((a, b) => a.order - b.order)[0];
  if (!stage) return null;
  try {
    if (stage.kind === "OPEN") assertPlanLimit(db, workspace, "activeDeals");
  } catch {
    return null;
  }
  const stamp = nowIso();
  const deal = {
    id: newId(),
    workspaceId: workspace.id,
    title: `${contact.name} enquiry`,
    contactId: contact.id,
    stageId: stage.id,
    amount: 0,
    assigneeId: contact.assigneeId,
    createdAt: stamp,
    updatedAt: stamp,
  };
  db.deals.push(deal);
  return deal;
}

function addMessage(db: Database, message: Omit<InboxMessage, "deliveryStatus"> & { deliveryStatus?: InboxMessage["deliveryStatus"] }) {
  db.inboxMessages.push({ ...message, deliveryStatus: message.deliveryStatus ?? (message.direction === "outbound" ? "queued" : null) });
  if (db.inboxMessages.length > 20000) db.inboxMessages = db.inboxMessages.slice(-18000);
  return message;
}

function activeAgent(db: Database, workspaceId: string) {
  return db.aiAgents.find((agent) => agent.workspaceId === workspaceId && agent.enabled) ?? null;
}

async function deliverOutbound(db: Database, conversation: Conversation, body: string) {
  const config = db.channelConfigs.find((item) => item.workspaceId === conversation.workspaceId && item.channel === conversation.channel);
  const contact = db.contacts.find((item) => item.id === conversation.contactId);
  try {
    if (conversation.channel === "whatsapp") {
      const phoneNumberId = config?.phoneNumberId || "";
      const accessToken = channelAccessToken(config);
      if (phoneNumberId && accessToken && contact?.phone) {
        if (contact.whatsappOptIn === false) return;
        await sendWhatsAppText({ phoneNumberId, accessToken, to: contact.phone, body });
      }
    } else if (conversation.channel === "messenger" || conversation.channel === "instagram") {
      const token = openSecret(config?.pageAccessToken || "");
      if (token && conversation.externalThreadId) {
        await sendMetaText({ pageAccessToken: token, recipientId: conversation.externalThreadId, body });
      }
    } else if (conversation.channel === "email" && contact?.email && emailConfigured()) {
      await sendMail({ to: contact.email, subject: conversation.subject || "Message from AI CRM SPACE", text: body });
    }
  } catch (error) {
    console.error(error);
  }
}

async function maybeRunAgent(conversationId: string, inboundText: string) {
  const snapshot = await viewDb((db) => {
    const conversation = db.conversations.find((item) => item.id === conversationId);
    if (!conversation) return null;
    const workspace = db.workspaces.find((item) => item.id === conversation.workspaceId);
    if (!workspace || !PLANS[workspace.planTier].features.aiAgent) return null;
    const agent = activeAgent(db, workspace.id);
    if (!agent || conversation.aiPaused) return null;
    const settings = db.inboxSettings.find((item) => item.workspaceId === workspace.id) ?? defaultSettings(workspace.id);
    const knowledge = db.knowledgeItems.filter((item) => item.workspaceId === workspace.id);
    const history = db.inboxMessages
      .filter((item) => item.conversationId === conversation.id && item.direction !== "internal")
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .slice(-8)
      .map((item) => `${item.direction}: ${item.body}`);
    return { conversation, workspace, agent, settings, knowledge, history };
  });
  if (!snapshot) return;

  if (wantsHuman(inboundText, snapshot.agent.handoffKeywords)) {
    await updateDb((db) => {
      const conversation = db.conversations.find((item) => item.id === conversationId);
      if (!conversation) return;
      conversation.aiPaused = true;
      conversation.status = "pending";
      if (!conversation.assigneeId) {
        const settings = db.inboxSettings.find((item) => item.workspaceId === conversation.workspaceId) ?? defaultSettings(conversation.workspaceId);
        conversation.assigneeId = pickAssignee(db, conversation.workspaceId, settings);
      }
      conversation.updatedAt = nowIso();
      addMessage(db, {
        id: newId(),
        workspaceId: conversation.workspaceId,
        conversationId: conversation.id,
        direction: "outbound",
        kind: "system",
        body: "A teammate will take this conversation from here.",
        authorId: null,
        authorName: snapshot.agent.name,
        mentions: [],
        attachmentUrl: null,
        transcript: null,
        summary: null,
        externalId: null,
        createdAt: nowIso(),
      });
      conversation.lastOutboundAt = nowIso();
      conversation.lastPreview = "Handed off to a teammate";
    });
    return;
  }

  const paymentHint = snapshot.settings.paymentUrl || "";
  const decision = await decideAgentReply({
    agent: snapshot.agent,
    workspace: snapshot.workspace,
    conversation: snapshot.conversation,
    message: inboundText,
    knowledge: snapshot.knowledge,
    history: snapshot.history,
    bookingUrl: snapshot.settings.bookingUrl,
    paymentHint,
  });

  await updateDb(async (db) => {
    const conversation = db.conversations.find((item) => item.id === conversationId);
    const workspace = conversation ? db.workspaces.find((item) => item.id === conversation.workspaceId) : undefined;
    if (!conversation || !workspace) return;
    bumpAiUsage(db, workspace);
    conversation.qualification = decision.qualification;
    if (decision.handoff) {
      conversation.aiPaused = true;
      conversation.status = "pending";
    }
    if (snapshot.agent.autoUpdateCrm) {
      const contact = db.contacts.find((item) => item.id === conversation.contactId);
      if (contact) {
        if (decision.crmPatch.need) contact.custom.need = decision.crmPatch.need;
        if (decision.crmPatch.budget) contact.custom.budget = decision.crmPatch.budget;
        if (decision.crmPatch.timeline) contact.custom.timeline = decision.crmPatch.timeline;
        if (decision.crmPatch.qualified) contact.status = contact.status === "LEAD" ? "ACTIVE" : contact.status;
        contact.updatedAt = nowIso();
      }
      if (decision.crmPatch.qualified && conversation.dealId) {
        const deal = db.deals.find((item) => item.id === conversation.dealId);
        const stages = db.stages.filter((item) => item.workspaceId === workspace.id).sort((a, b) => a.order - b.order);
        if (deal) {
          const current = stages.find((stage) => stage.id === deal.stageId);
          const next = stages.find((stage) => stage.order === (current?.order ?? 0) + 1 && stage.kind === "OPEN");
          if (next) {
            deal.stageId = next.id;
            deal.updatedAt = nowIso();
          }
          const amount = Number(String(decision.crmPatch.budget || "").replace(/[^\d.]/g, ""));
          if (Number.isFinite(amount) && amount > 0) deal.amount = amount;
        }
      }
    }
    let body = decision.reply;
    let kind: MessageKind = "text";
    if (decision.action === "booking" && snapshot.settings.bookingUrl && !body.includes(snapshot.settings.bookingUrl)) {
      body = `${body}\n${snapshot.settings.bookingUrl}`;
      kind = "booking";
    }
    if (decision.action === "payment") {
      kind = "payment";
    }
    const stamp = nowIso();
    addMessage(db, {
      id: newId(),
      workspaceId: conversation.workspaceId,
      conversationId: conversation.id,
      direction: "outbound",
      kind: decision.handoff ? "system" : kind,
      body: decision.handoff ? `${body}\n\nConnecting you with a teammate.` : body,
      authorId: null,
      authorName: snapshot.agent.name,
      mentions: [],
      attachmentUrl: null,
      transcript: null,
      summary: null,
      externalId: null,
      createdAt: stamp,
    });
    conversation.lastOutboundAt = stamp;
    conversation.lastMessageAt = stamp;
    conversation.lastPreview = body.slice(0, 140);
    conversation.updatedAt = stamp;
    conversation.unread = true;
    await deliverOutbound(db, conversation, body);
  });
}

export async function ingestInbound(input: {
  workspaceId: string;
  channel: InboxChannel;
  name: string;
  phone?: string;
  email?: string;
  body: string;
  visitorId?: string;
  externalThreadId?: string;
  externalMessageId?: string;
  audioUrl?: string | null;
  audioBytes?: ArrayBuffer;
  audioMime?: string;
  simulate?: boolean;
}) {
  const created = await updateDb(async (db) => {
    const workspace = requireWorkspace(db, input.workspaceId);
    assertChannelAllowed(workspace, input.channel);
    const settings = ensureSettings(db, workspace.id);
    ensureChannels(db, workspace.id);
    if (input.externalMessageId && db.inboxMessages.some((item) => item.externalId === input.externalMessageId)) {
      return { duplicate: true as const, conversationId: "", messageId: "", runAgent: false, text: "", createdLead: false, contactId: "" };
    }
    let contact = findContact(db, workspace.id, input);
    const createdLead = !contact;
    if (!contact) contact = createInboundContact(db, workspace, { name: input.name, phone: input.phone || "", email: input.email || "", channel: input.channel, visitorId: input.visitorId });
    if (input.channel === "whatsapp") {
      const normalized = input.body.trim().toLowerCase();
      if (["stop", "unsubscribe", "opt out", "optout", "بند"].includes(normalized)) contact.whatsappOptIn = false;
      else if (contact.whatsappOptIn !== false) contact.whatsappOptIn = true;
    }
    const deal = ensureDeal(db, workspace, contact);
    const threadId = input.externalThreadId || input.visitorId || contact.id;
    let conversation = db.conversations.find(
      (item) => item.workspaceId === workspace.id && item.channel === input.channel && (item.externalThreadId === threadId || item.contactId === contact!.id),
    );
    const stamp = nowIso();
    if (!conversation) {
      conversation = {
        id: newId(),
        workspaceId: workspace.id,
        channel: input.channel,
        status: "open",
        contactId: contact.id,
        dealId: deal?.id ?? null,
        assigneeId: settings.autoAssign ? pickAssignee(db, workspace.id, settings) : contact.assigneeId,
        unread: true,
        lastMessageAt: stamp,
        lastInboundAt: stamp,
        lastOutboundAt: null,
        lastPreview: input.body.slice(0, 140),
        subject: `${channelLabel(input.channel)} · ${contact.name}`,
        externalThreadId: threadId,
        visitorId: input.visitorId || "",
        aiPaused: false,
        qualification: emptyQualification(),
        createdAt: stamp,
        updatedAt: stamp,
      };
      db.conversations.push(conversation);
    } else {
      conversation.status = conversation.status === "resolved" ? "open" : conversation.status;
      conversation.unread = true;
      conversation.dealId = conversation.dealId || deal?.id || null;
      if (!conversation.assigneeId && settings.autoAssign) conversation.assigneeId = pickAssignee(db, workspace.id, settings);
    }

    let body = input.body;
    let transcript: string | null = null;
    let summary: string | null = null;
    let kind: MessageKind = "text";
    if (input.audioUrl || input.audioBytes) {
      kind = "audio";
      if (!PLANS[workspace.planTier].features.voiceNotes) {
        body = `${input.body || "[Voice note]"}\nVoice-note transcription is included on the Industrial plan.`;
      } else {
        const result = await transcribeAudio({ url: input.audioUrl || undefined, bytes: input.audioBytes, mimeType: input.audioMime });
        transcript = result.transcript || null;
        summary = result.summary || result.notice || null;
        body = result.transcript || result.notice || input.body || "[Voice note]";
        if (result.transcript) {
          contact.custom.lastVoiceTranscript = result.transcript.slice(0, 200);
          if (result.summary) contact.custom.lastVoiceSummary = result.summary;
        }
      }
    }

    const message = addMessage(db, {
      id: newId(),
      workspaceId: workspace.id,
      conversationId: conversation.id,
      direction: "inbound",
      kind,
      body,
      authorId: null,
      authorName: contact.name,
      mentions: [],
      attachmentUrl: input.audioUrl || null,
      transcript,
      summary,
      externalId: input.externalMessageId || null,
      createdAt: stamp,
    });
    conversation.lastInboundAt = stamp;
    conversation.lastMessageAt = stamp;
    conversation.lastPreview = body.slice(0, 140);
    conversation.updatedAt = stamp;
    return { duplicate: false as const, conversationId: conversation.id, messageId: message.id, runAgent: true, text: body, createdLead, contactId: contact.id };
  });

  if (!created.duplicate && created.runAgent) {
    try {
      await maybeRunAgent(created.conversationId, created.text);
    } catch (error) {
      console.error(error);
    }
    try {
      const thread = await viewDb((db) => db.conversations.find((item) => item.id === created.conversationId));
      const { emitAutomation } = await import("./automations");
      await emitAutomation(input.workspaceId, "inbox.message_received", {
        conversationId: created.conversationId,
        contactId: thread?.contactId,
        dealId: thread?.dealId,
        message: created.text,
      });
      if (input.channel === "whatsapp") {
        await emitAutomation(input.workspaceId, "whatsapp.message_received", {
          conversationId: created.conversationId,
          contactId: created.contactId,
          dealId: thread?.dealId,
          message: created.text,
        });
        await emitAutomation(input.workspaceId, "whatsapp.keyword", {
          conversationId: created.conversationId,
          contactId: created.contactId,
          dealId: thread?.dealId,
          message: created.text,
        });
        if (created.createdLead) {
          await emitAutomation(input.workspaceId, "whatsapp.lead_created", {
            conversationId: created.conversationId,
            contactId: created.contactId,
            dealId: thread?.dealId,
            message: created.text,
          });
        }
      }
    } catch (error) {
      console.error(error);
    }
  }
  return created;
}

export async function ingestChannelPayloads(payloads: InboundPayload[]) {
  const results = [];
  for (const payload of payloads) {
    const workspaceId = await viewDb((db) => {
      const configs = db.channelConfigs;
      if (payload.workspaceHint.phoneNumberId) {
        const match = configs.find((item) => item.channel === "whatsapp" && item.phoneNumberId === payload.workspaceHint.phoneNumberId);
        return match?.workspaceId ?? null;
      }
      if (payload.workspaceHint.pageId) {
        const match = configs.find((item) => item.pageId === payload.workspaceHint.pageId || item.instagramAccountId === payload.workspaceHint.instagramAccountId);
        return match?.workspaceId ?? null;
      }
      return null;
    });
    if (!workspaceId) continue;
    let audioBytes: ArrayBuffer | undefined;
    let audioMime: string | undefined;
    let audioUrl = payload.audioUrl;
    if (payload.audioId || payload.mediaId) {
      const token = await viewDb((db) => {
        const config = db.channelConfigs.find((item) => item.workspaceId === workspaceId && item.channel === "whatsapp");
        return channelAccessToken(config);
      });
      if (token && payload.audioId) {
        const media = await downloadWhatsAppMedia(payload.audioId, token);
        if (media) {
          audioBytes = media.bytes;
          audioMime = media.mimeType;
          audioUrl = media.url;
        }
      } else if (token && payload.mediaId) {
        const media = await downloadWhatsAppMedia(payload.mediaId, token);
        if (media) audioUrl = media.url;
      }
    }
    results.push(
      await ingestInbound({
        workspaceId,
        channel: payload.channel,
        name: payload.name,
        phone: payload.phone,
        email: payload.email,
        body: payload.body,
        externalThreadId: payload.externalThreadId,
        externalMessageId: payload.externalMessageId,
        audioUrl,
        audioBytes,
        audioMime,
      }),
    );
  }
  return results;
}

export async function inboxSummary(workspaceId: string) {
  return viewDb((db) => {
    const settings = db.inboxSettings.find((item) => item.workspaceId === workspaceId) ?? defaultSettings(workspaceId);
    const rows = db.conversations.filter((item) => item.workspaceId === workspaceId);
    return {
      unread: rows.filter((item) => item.unread).length,
      open: rows.filter((item) => item.status === "open").length,
      slaBreached: rows.filter((item) => slaState(item, settings.slaMinutes).breached).length,
    };
  });
}

export async function listInbox(
  workspaceId: string,
  filters: { q?: string; channel?: string; status?: string; unread?: string; assigneeId?: string },
) {
  return viewDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    const settings = db.inboxSettings.find((item) => item.workspaceId === workspaceId) ?? defaultSettings(workspaceId);
    let rows = db.conversations.filter((item) => item.workspaceId === workspaceId);
    if (filters.channel && isOneOf(INBOX_CHANNELS, filters.channel)) rows = rows.filter((item) => item.channel === filters.channel);
    if (filters.status && isOneOf(CONVERSATION_STATUSES, filters.status)) rows = rows.filter((item) => item.status === filters.status);
    if (filters.unread === "1") rows = rows.filter((item) => item.unread);
    if (filters.assigneeId === "unassigned") rows = rows.filter((item) => !item.assigneeId);
    else if (filters.assigneeId) rows = rows.filter((item) => item.assigneeId === filters.assigneeId);
    const q = (filters.q || "").trim().toLowerCase();
    if (q) {
      rows = rows.filter((item) => {
        const contact = db.contacts.find((row) => row.id === item.contactId);
        const hay = [item.lastPreview, item.subject, contact?.name, contact?.phone, contact?.email, item.channel].join(" ").toLowerCase();
        return hay.includes(q);
      });
    }
    rows.sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
    return {
      conversations: rows.map((item) => conversationDto(db, item, settings.slaMinutes)),
      members: membersOf(db, workspaceId),
      settings,
      channels: (db.channelConfigs.filter((item) => item.workspaceId === workspaceId).length
        ? db.channelConfigs.filter((item) => item.workspaceId === workspaceId)
        : INBOX_CHANNELS.map((channel) => defaultChannel(workspaceId, channel))
      ).map(publicChannel),
      savedReplies: db.savedReplies.filter((item) => item.workspaceId === workspaceId),
      allowedChannels: PLANS[workspace.planTier].features.inboxChannels,
      planTier: workspace.planTier,
      features: PLANS[workspace.planTier].features,
      widget: widgetSnippets(workspace.slug),
      diagnostics: {
        openaiConfigured: openaiConfigured(),
        whatsappConfigured: db.channelConfigs.some(
          (item) => item.workspaceId === workspaceId && item.channel === "whatsapp" && item.phoneNumberId && secretIsSet(item.accessToken),
        ),
      },
    };
  });
}

function widgetSnippets(slug: string) {
  const origin = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
  return {
    slug,
    script: `<script src="${origin}/widget.js" data-workspace="${slug}" async></script>`,
    iframe: `<iframe src="${origin}/chat/${slug}" title="Chat" style="width:380px;height:560px;border:0;border-radius:16px;"></iframe>`,
    page: `${origin}/chat/${slug}`,
  };
}

export async function getConversation(workspaceId: string, id: string) {
  return viewDb((db) => {
    const settings = db.inboxSettings.find((item) => item.workspaceId === workspaceId) ?? defaultSettings(workspaceId);
    const conversation = db.conversations.find((item) => item.id === id && item.workspaceId === workspaceId);
    if (!conversation) throw new HttpError(404, "Conversation not found");
    const messages = db.inboxMessages
      .filter((item) => item.conversationId === id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const contact = db.contacts.find((item) => item.id === conversation.contactId);
    const deal = conversation.dealId ? db.deals.find((item) => item.id === conversation.dealId) : null;
    return {
      conversation: conversationDto(db, conversation, settings.slaMinutes),
      messages,
      contact,
      deal,
      members: membersOf(db, workspaceId),
      savedReplies: db.savedReplies.filter((item) => item.workspaceId === workspaceId),
      settings,
    };
  });
}

export async function markConversationRead(workspaceId: string, id: string) {
  return updateDb((db) => {
    const conversation = db.conversations.find((item) => item.id === id && item.workspaceId === workspaceId);
    if (!conversation) throw new HttpError(404, "Conversation not found");
    conversation.unread = false;
    return { ok: true };
  });
}

export async function updateConversation(
  workspaceId: string,
  role: Role,
  id: string,
  patch: { status?: ConversationStatus; assigneeId?: string | null; aiPaused?: boolean },
) {
  if (!can(role, "write")) throw new HttpError(403, "You cannot update conversations");
  return updateDb((db) => {
    const conversation = db.conversations.find((item) => item.id === id && item.workspaceId === workspaceId);
    if (!conversation) throw new HttpError(404, "Conversation not found");
    if (patch.status) conversation.status = patch.status;
    if (patch.assigneeId !== undefined) {
      if (patch.assigneeId && !db.memberships.some((member) => member.workspaceId === workspaceId && member.userId === patch.assigneeId)) {
        throw new HttpError(400, "Choose an assignee from this workspace");
      }
      conversation.assigneeId = patch.assigneeId;
    }
    if (patch.aiPaused !== undefined) conversation.aiPaused = patch.aiPaused;
    conversation.updatedAt = nowIso();
    const settings = db.inboxSettings.find((item) => item.workspaceId === workspaceId) ?? defaultSettings(workspaceId);
    return conversationDto(db, conversation, settings.slaMinutes);
  });
}

export async function replyToConversation(
  workspaceId: string,
  role: Role,
  userId: string,
  id: string,
  input: { body: string; kind?: MessageKind },
) {
  if (!can(role, "write")) throw new HttpError(403, "You cannot send replies");
  const body = input.body.trim();
  if (!body) throw new HttpError(400, "Write a reply");
  return updateDb(async (db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertWritable(workspace);
    const conversation = db.conversations.find((item) => item.id === id && item.workspaceId === workspaceId);
    if (!conversation) throw new HttpError(404, "Conversation not found");
    const stamp = nowIso();
    const message = addMessage(db, {
      id: newId(),
      workspaceId,
      conversationId: id,
      direction: "outbound",
      kind: input.kind || "text",
      body,
      authorId: userId,
      authorName: userName(db, userId),
      mentions: [],
      attachmentUrl: null,
      transcript: null,
      summary: null,
      externalId: null,
      createdAt: stamp,
    });
    conversation.lastOutboundAt = stamp;
    conversation.lastMessageAt = stamp;
    conversation.lastPreview = body.slice(0, 140);
    conversation.unread = false;
    conversation.status = conversation.status === "resolved" ? "open" : conversation.status;
    conversation.aiPaused = true;
    conversation.updatedAt = stamp;
    await deliverOutbound(db, conversation, body);
    return message;
  });
}

export async function addInternalNote(workspaceId: string, role: Role, userId: string, id: string, body: string) {
  if (!can(role, "write")) throw new HttpError(403, "You cannot add notes");
  const text = body.trim();
  if (!text) throw new HttpError(400, "Write a note");
  return updateDb((db) => {
    const conversation = db.conversations.find((item) => item.id === id && item.workspaceId === workspaceId);
    if (!conversation) throw new HttpError(404, "Conversation not found");
    const members = membersOf(db, workspaceId);
    const mentions = members.filter((member) => text.toLowerCase().includes(`@${member.name.toLowerCase()}`)).map((member) => member.userId);
    const note = addMessage(db, {
      id: newId(),
      workspaceId,
      conversationId: id,
      direction: "internal",
      kind: "note",
      body: text,
      authorId: userId,
      authorName: userName(db, userId),
      mentions,
      attachmentUrl: null,
      transcript: null,
      summary: null,
      externalId: null,
      createdAt: nowIso(),
    });
    conversation.updatedAt = note.createdAt;
    return note;
  });
}

export async function copilotSuggestion(workspaceId: string, conversationId: string) {
  const snapshot = await viewDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    if (!PLANS[workspace.planTier].features.aiCopilot) {
      throw new HttpError(403, "AI reply suggestions are included from Personal Plus upward. Upgrade on the Plans page.");
    }
    const conversation = db.conversations.find((item) => item.id === conversationId && item.workspaceId === workspaceId);
    if (!conversation) throw new HttpError(404, "Conversation not found");
    const contact = db.contacts.find((item) => item.id === conversation.contactId);
    const thread = db.inboxMessages
      .filter((item) => item.conversationId === conversationId && item.direction !== "internal")
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .slice(-10)
      .map((item) => `${item.direction}: ${item.body}`)
      .join("\n");
    return {
      workspace,
      contactName: contact?.name || "there",
      thread,
      knowledge: db.knowledgeItems.filter((item) => item.workspaceId === workspaceId),
    };
  });
  await updateDb((db) => {
    bumpAiUsage(db, snapshot.workspace);
  });
  return suggestCopilotReply({
    workspaceName: snapshot.workspace.name,
    contactName: snapshot.contactName,
    thread: snapshot.thread,
    knowledge: snapshot.knowledge,
  });
}

export async function saveInboxSettings(
  workspaceId: string,
  role: Role,
  patch: Partial<{
    autoAssign: boolean;
    assignMode: AssignMode;
    slaMinutes: number;
    bookingUrl: string;
    paymentUrl: string;
    widgetGreeting: string;
    widgetColor: string;
  }>,
) {
  if (!can(role, "workspace")) throw new HttpError(403, "Only an admin can edit inbox settings");
  return updateDb((db) => {
    const settings = ensureSettings(db, workspaceId);
    if (patch.autoAssign !== undefined) settings.autoAssign = patch.autoAssign;
    if (patch.assignMode && isOneOf(ASSIGN_MODES, patch.assignMode)) settings.assignMode = patch.assignMode;
    if (patch.slaMinutes !== undefined) settings.slaMinutes = Math.min(240, Math.max(1, Math.round(patch.slaMinutes)));
    if (patch.bookingUrl !== undefined) settings.bookingUrl = patch.bookingUrl.slice(0, 400);
    if (patch.paymentUrl !== undefined) settings.paymentUrl = patch.paymentUrl.slice(0, 400);
    if (patch.widgetGreeting !== undefined) settings.widgetGreeting = patch.widgetGreeting.slice(0, 180);
    if (patch.widgetColor !== undefined) settings.widgetColor = patch.widgetColor.slice(0, 20);
    settings.updatedAt = nowIso();
    return settings;
  });
}

export async function saveChannelConfig(
  workspaceId: string,
  role: Role,
  channel: InboxChannel,
  patch: Partial<ChannelConfig>,
) {
  if (!can(role, "workspace")) throw new HttpError(403, "Only an admin can edit channel settings");
  return updateDb((db) => {
    requireWorkspace(db, workspaceId);
    ensureChannels(db, workspaceId);
    const config = db.channelConfigs.find((item) => item.workspaceId === workspaceId && item.channel === channel);
    if (!config) throw new HttpError(404, "Channel not found");
    if (patch.enabled !== undefined) config.enabled = patch.enabled;
    if (patch.displayName) config.displayName = patch.displayName.slice(0, 80);
    if (patch.phoneNumberId !== undefined) config.phoneNumberId = patch.phoneNumberId.slice(0, 80);
    if (patch.wabaId !== undefined) config.wabaId = patch.wabaId.slice(0, 80);
    if (patch.businessPhone !== undefined) config.businessPhone = patch.businessPhone.slice(0, 40);
    if (patch.accessToken) config.accessToken = sealSecret(patch.accessToken.slice(0, 800));
    if (patch.verifyToken !== undefined) config.verifyToken = patch.verifyToken.slice(0, 120);
    if (patch.pageId !== undefined) config.pageId = patch.pageId.slice(0, 80);
    if (patch.pageAccessToken) config.pageAccessToken = sealSecret(patch.pageAccessToken.slice(0, 800));
    if (patch.instagramAccountId !== undefined) config.instagramAccountId = patch.instagramAccountId.slice(0, 80);
    if (patch.inboundAddress !== undefined) config.inboundAddress = patch.inboundAddress.slice(0, 160);
    config.updatedAt = nowIso();
    return publicChannel(config);
  });
}

export async function listSavedReplies(workspaceId: string) {
  return viewDb((db) => db.savedReplies.filter((item) => item.workspaceId === workspaceId));
}

export async function createSavedReply(workspaceId: string, role: Role, input: { title: string; body: string }) {
  if (!can(role, "write")) throw new HttpError(403, "You cannot add saved replies");
  return updateDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    if (!PLANS[workspace.planTier].features.savedReplies) {
      throw new HttpError(403, "Saved replies are included from Personal Plus upward. Upgrade on the Plans page.");
    }
    assertPlanLimit(db, workspace, "savedReplies");
    const reply: SavedReply = { id: newId(), workspaceId, title: input.title, body: input.body, createdAt: nowIso() };
    db.savedReplies.push(reply);
    return reply;
  });
}

export async function deleteSavedReply(workspaceId: string, role: Role, id: string) {
  if (!can(role, "write")) throw new HttpError(403, "You cannot delete saved replies");
  return updateDb((db) => {
    db.savedReplies = db.savedReplies.filter((item) => !(item.id === id && item.workspaceId === workspaceId));
    return { ok: true };
  });
}

export async function createPaymentLink(
  workspaceId: string,
  role: Role,
  input: { conversationId?: string; amount: number; note: string; origin: string },
) {
  if (!can(role, "write")) throw new HttpError(403, "You cannot create payment links");
  return updateDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    if (!PLANS[workspace.planTier].features.paymentLinks) {
      throw new HttpError(403, "Payment links are included from Personal Pro upward. Upgrade on the Plans page.");
    }
    const conversation = input.conversationId
      ? db.conversations.find((item) => item.id === input.conversationId && item.workspaceId === workspaceId)
      : undefined;
    const settings = ensureSettings(db, workspaceId);
    const id = newId();
    const url = settings.paymentUrl
      ? `${settings.paymentUrl}${settings.paymentUrl.includes("?") ? "&" : "?"}amount=${encodeURIComponent(String(input.amount))}&ref=${id}`
      : `${input.origin.replace(/\/$/, "")}/pay/${id}`;
    const link = {
      id,
      workspaceId,
      conversationId: conversation?.id ?? null,
      dealId: conversation?.dealId ?? null,
      contactId: conversation?.contactId ?? null,
      amount: input.amount,
      currency: workspace.currency,
      note: input.note.slice(0, 240),
      url,
      createdAt: nowIso(),
    };
    db.paymentLinks.push(link);
    return link;
  });
}

export async function getPaymentLink(id: string) {
  return viewDb((db) => {
    const link = db.paymentLinks.find((item) => item.id === id);
    if (!link) throw new HttpError(404, "Payment link not found");
    const workspace = db.workspaces.find((item) => item.id === link.workspaceId);
    return { link, workspaceName: workspace?.name ?? "AI CRM SPACE", paymentUrl: db.inboxSettings.find((item) => item.workspaceId === link.workspaceId)?.paymentUrl ?? "" };
  });
}

export async function publicChatBootstrap(slug: string) {
  return viewDb((db) => {
    const workspace = db.workspaces.find((item) => item.slug === slug);
    if (!workspace) throw new HttpError(404, "Workspace not found");
    if (!planAllowsChannel(workspace.planTier, "webchat")) throw new HttpError(403, "Website chat is not available on this workspace");
    const settings = db.inboxSettings.find((item) => item.workspaceId === workspace.id) ?? defaultSettings(workspace.id);
    return {
      workspaceName: workspace.name,
      greeting: settings.widgetGreeting,
      color: settings.widgetColor,
    };
  });
}

export async function publicChatHistory(slug: string, visitorId: string) {
  return viewDb((db) => {
    const workspace = db.workspaces.find((item) => item.slug === slug);
    if (!workspace) throw new HttpError(404, "Workspace not found");
    const conversation = db.conversations.find((item) => item.workspaceId === workspace.id && item.channel === "webchat" && item.visitorId === visitorId);
    if (!conversation) return { conversationId: null, messages: [] as { id: string; direction: string; body: string; createdAt: string }[] };
    const messages = db.inboxMessages
      .filter((item) => item.conversationId === conversation.id && item.direction !== "internal")
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((item) => ({ id: item.id, direction: item.direction, body: item.body, createdAt: item.createdAt }));
    return { conversationId: conversation.id, messages };
  });
}

export async function publicChatSend(slug: string, input: { visitorId: string; name: string; email: string; body: string }) {
  const workspace = await viewDb((db) => db.workspaces.find((item) => item.slug === slug) ?? null);
  if (!workspace) throw new HttpError(404, "Workspace not found");
  return ingestInbound({
    workspaceId: workspace.id,
    channel: "webchat",
    name: input.name || "Website visitor",
    email: input.email,
    body: input.body,
    visitorId: input.visitorId,
    externalThreadId: input.visitorId,
  });
}

function defaultAgent(workspaceId: string, name: string): AiAgent {
  const stamp = nowIso();
  return {
    id: newId(),
    workspaceId,
    name,
    tone: "warm",
    languageMode: "auto",
    qualificationNeed: "What do you need help with?",
    qualificationBudget: "What budget should we plan around?",
    qualificationTimeline: "When do you want this done?",
    handoffKeywords: [...DEFAULT_HANDOFF],
    confidenceThreshold: 0.35,
    enabled: true,
    autoUpdateCrm: true,
    createdAt: stamp,
    updatedAt: stamp,
  };
}

export async function getAiDesk(workspaceId: string) {
  return viewDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    const settings = db.inboxSettings.find((item) => item.workspaceId === workspaceId) ?? defaultSettings(workspaceId);
    return {
      agents: db.aiAgents.filter((item) => item.workspaceId === workspaceId),
      knowledge: db.knowledgeItems.filter((item) => item.workspaceId === workspaceId).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      settings,
      planTier: workspace.planTier,
      features: PLANS[workspace.planTier].features,
      limits: PLANS[workspace.planTier].limits,
      usage: {
        aiAgents: db.aiAgents.filter((item) => item.workspaceId === workspaceId).length,
        knowledgeItems: db.knowledgeItems.filter((item) => item.workspaceId === workspaceId).length,
        aiMessagesMonthly: db.aiUsage.find((item) => item.workspaceId === workspaceId && item.month === monthKey())?.messages ?? 0,
      },
      openaiConfigured: openaiConfigured(),
    };
  });
}

export async function createAiAgent(workspaceId: string, role: Role, name: string) {
  if (!can(role, "workspace")) throw new HttpError(403, "Only an admin can add an AI agent");
  return updateDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertAiAgentAllowed(workspace);
    assertPlanLimit(db, workspace, "aiAgents");
    const agent = defaultAgent(workspaceId, name || `${workspace.name} assistant`);
    db.aiAgents.push(agent);
    return agent;
  });
}

export async function updateAiAgent(
  workspaceId: string,
  role: Role,
  id: string,
  patch: Partial<{
    name: string;
    tone: string;
    languageMode: AgentLanguageMode;
    qualificationNeed: string;
    qualificationBudget: string;
    qualificationTimeline: string;
    handoffKeywords: string[];
    confidenceThreshold: number;
    enabled: boolean;
    autoUpdateCrm: boolean;
  }>,
) {
  if (!can(role, "workspace")) throw new HttpError(403, "Only an admin can edit the AI agent");
  return updateDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertAiAgentAllowed(workspace);
    const agent = db.aiAgents.find((item) => item.id === id && item.workspaceId === workspaceId);
    if (!agent) throw new HttpError(404, "AI agent not found");
    if (patch.name) agent.name = patch.name.slice(0, 80);
    if (patch.tone) agent.tone = patch.tone.slice(0, 40);
    if (patch.languageMode && isOneOf(AGENT_LANGUAGE_MODES, patch.languageMode)) agent.languageMode = patch.languageMode;
    if (patch.qualificationNeed !== undefined) agent.qualificationNeed = patch.qualificationNeed.slice(0, 240);
    if (patch.qualificationBudget !== undefined) agent.qualificationBudget = patch.qualificationBudget.slice(0, 240);
    if (patch.qualificationTimeline !== undefined) agent.qualificationTimeline = patch.qualificationTimeline.slice(0, 240);
    if (patch.handoffKeywords) agent.handoffKeywords = patch.handoffKeywords.map((item) => item.slice(0, 40)).slice(0, 20);
    if (patch.confidenceThreshold !== undefined) agent.confidenceThreshold = Math.min(0.95, Math.max(0.05, patch.confidenceThreshold));
    if (patch.enabled !== undefined) agent.enabled = patch.enabled;
    if (patch.autoUpdateCrm !== undefined) agent.autoUpdateCrm = patch.autoUpdateCrm;
    agent.updatedAt = nowIso();
    return agent;
  });
}

export async function deleteAiAgent(workspaceId: string, role: Role, id: string) {
  if (!can(role, "workspace")) throw new HttpError(403, "Only an admin can remove an AI agent");
  return updateDb((db) => {
    db.aiAgents = db.aiAgents.filter((item) => !(item.id === id && item.workspaceId === workspaceId));
    return { ok: true };
  });
}

export async function createKnowledgeItem(
  workspaceId: string,
  role: Role,
  input: { kind: KnowledgeKind; title: string; body: string; sourceUrl: string },
) {
  if (!can(role, "workspace")) throw new HttpError(403, "Only an admin can edit the knowledge base");
  let body = input.body;
  let title = input.title;
  if (input.kind === "url") {
    const fetched = await fetchWebsiteText(input.sourceUrl);
    body = fetched.text;
    title = title || fetched.title;
  }
  if (body.trim().length < 2) throw new HttpError(400, "Add knowledge base text");
  return updateDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertAiAgentAllowed(workspace);
    assertPlanLimit(db, workspace, "knowledgeItems");
    if (!isOneOf(KNOWLEDGE_KINDS, input.kind)) throw new HttpError(400, "Choose a knowledge type");
    const stamp = nowIso();
    const item = {
      id: newId(),
      workspaceId,
      kind: input.kind,
      title: (title || "Untitled").slice(0, 160),
      body: body.slice(0, 20000),
      sourceUrl: input.sourceUrl.slice(0, 400),
      createdAt: stamp,
      updatedAt: stamp,
    };
    db.knowledgeItems.push(item);
    return item;
  });
}

export async function deleteKnowledgeItem(workspaceId: string, role: Role, id: string) {
  if (!can(role, "workspace")) throw new HttpError(403, "Only an admin can edit the knowledge base");
  return updateDb((db) => {
    db.knowledgeItems = db.knowledgeItems.filter((item) => !(item.id === id && item.workspaceId === workspaceId));
    return { ok: true };
  });
}

export async function workspaceIdBySlug(slug: string) {
  return viewDb((db) => db.workspaces.find((item) => item.slug === slug)?.id ?? null);
}

export function allowedOnPlan(tier: PlanTier, channel: InboxChannel) {
  return planAllowsChannel(tier, channel);
}
