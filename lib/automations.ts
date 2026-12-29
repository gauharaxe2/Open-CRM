import { createHash, createHmac, randomBytes } from "crypto";
import { logActivity } from "./activity";
import { starterTemplates } from "./automation-templates";
import { HttpError } from "./errors";
import { assertFeature } from "./features";
import { fillTemplate } from "./fill";
import { newId, nowIso } from "./ids";
import { assertPlanLimit } from "./limits";
import { can } from "./permissions";
import { PLANS } from "./plans";
import { updateDb, viewDb } from "./store";
import type {
  Automation,
  AutomationAction,
  AutomationCondition,
  AutomationTrigger,
  Database,
  Role,
  Workspace,
} from "./types";
import { AUTOMATION_ACTIONS, AUTOMATION_TRIGGERS, CONDITION_OPS, isOneOf } from "./types";

export type AutomationPayload = {
  contactId?: string | null;
  dealId?: string | null;
  conversationId?: string | null;
  quoteId?: string | null;
  stageId?: string | null;
  message?: string;
};

function requireWorkspace(db: Database, workspaceId: string) {
  const workspace = db.workspaces.find((item) => item.id === workspaceId);
  if (!workspace) throw new HttpError(404, "Workspace not found");
  return workspace;
}

function hashKey(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function fieldValue(db: Database, workspaceId: string, payload: AutomationPayload, field: string) {
  const contact = payload.contactId ? db.contacts.find((item) => item.id === payload.contactId) : undefined;
  const deal = payload.dealId ? db.deals.find((item) => item.id === payload.dealId) : undefined;
  if (field === "contact.status") return contact?.status ?? "";
  if (field === "contact.source") return contact?.source ?? "";
  if (field === "contact.tag") return contact?.tags.join(",") ?? "";
  if (field === "deal.amount") return String(deal?.amount ?? "");
  if (field === "deal.stage") return db.stages.find((item) => item.id === deal?.stageId)?.name ?? "";
  if (field === "message") return payload.message ?? "";
  if (field === "workspaceId") return workspaceId;
  return "";
}

function matches(conditions: AutomationCondition[], db: Database, workspaceId: string, payload: AutomationPayload) {
  return conditions.every((condition) => {
    const left = fieldValue(db, workspaceId, payload, condition.field).toLowerCase();
    const right = condition.value.toLowerCase();
    if (condition.op === "eq") return left === right;
    if (condition.op === "neq") return left !== right;
    if (condition.op === "contains") return left.includes(right);
    if (condition.op === "gt") return Number(left) > Number(right);
    if (condition.op === "lt") return Number(left) < Number(right);
    return false;
  });
}

function varsFor(db: Database, workspace: Workspace, payload: AutomationPayload) {
  const contact = payload.contactId ? db.contacts.find((item) => item.id === payload.contactId) : undefined;
  const deal = payload.dealId ? db.deals.find((item) => item.id === payload.dealId) : undefined;
  return {
    name: contact?.name || "there",
    company: contact?.company || "your team",
    deal: deal?.title || "your enquiry",
    amount: String(deal?.amount ?? ""),
    workspace: workspace.name,
    sender: workspace.name,
    stage: db.stages.find((item) => item.id === deal?.stageId)?.name || "",
  };
}

async function deliverWebhook(workspaceId: string, event: string, payload: AutomationPayload) {
  const hooks = await viewDb((db) => db.outboundWebhooks.filter((item) => item.workspaceId === workspaceId && item.enabled));
  for (const hook of hooks) {
    const body = JSON.stringify({ event, payload, sentAt: nowIso() });
    const signature = createHmac("sha256", hook.secret).update(body).digest("hex");
    let status: "ok" | "error" = "ok";
    let responseCode = 0;
    let detail = "";
    try {
      const response = await fetch(hook.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-OpenCRM-Signature": signature },
        body,
      });
      responseCode = response.status;
      if (!response.ok) status = "error";
      detail = `${response.status}`;
    } catch (error) {
      status = "error";
      detail = error instanceof Error ? error.message : "Delivery failed";
    }
    await updateDb((db) => {
      db.webhookDeliveries.push({
        id: newId(),
        workspaceId,
        webhookId: hook.id,
        event,
        status,
        responseCode,
        detail: detail.slice(0, 200),
        createdAt: nowIso(),
      });
      if (db.webhookDeliveries.length > 2000) db.webhookDeliveries = db.webhookDeliveries.slice(-1500);
    });
  }
}

async function runAction(workspace: Workspace, payload: AutomationPayload, action: AutomationAction, log: string[]) {
  const filled = await viewDb((db) => fillTemplate(action.config.body || action.config.title || "", varsFor(db, workspace, payload)));
  if (action.type === "send_message" || action.type === "send_template") {
    let body = filled;
    if (action.type === "send_template" && action.config.templateId) {
      body = await viewDb((db) => {
        const template = db.templates.find((item) => item.id === action.config.templateId && item.workspaceId === workspace.id);
        return fillTemplate(template?.body || action.config.body || "", varsFor(db, workspace, payload));
      });
    }
    await updateDb(async (db) => {
      let conversation = payload.conversationId
        ? db.conversations.find((item) => item.id === payload.conversationId)
        : db.conversations.find((item) => item.workspaceId === workspace.id && item.contactId === payload.contactId);
      if (!conversation && payload.contactId) {
        const contact = db.contacts.find((item) => item.id === payload.contactId);
        if (contact) {
          conversation = {
            id: newId(),
            workspaceId: workspace.id,
            channel: "webchat",
            status: "open",
            contactId: contact.id,
            dealId: payload.dealId ?? null,
            assigneeId: contact.assigneeId,
            unread: true,
            lastMessageAt: nowIso(),
            lastInboundAt: null,
            lastOutboundAt: nowIso(),
            lastPreview: body.slice(0, 140),
            subject: `Automation · ${contact.name}`,
            externalThreadId: contact.id,
            visitorId: "",
            aiPaused: true,
            qualification: { need: "", budget: "", timeline: "", step: "need" },
            createdAt: nowIso(),
            updatedAt: nowIso(),
          };
          db.conversations.push(conversation);
        }
      }
      if (!conversation) return;
      const stamp = nowIso();
      db.inboxMessages.push({
        id: newId(),
        workspaceId: workspace.id,
        conversationId: conversation.id,
        direction: "outbound",
        kind: "text",
        body,
        authorId: null,
        authorName: "Automation",
        mentions: [],
        attachmentUrl: null,
        transcript: null,
        summary: null,
        externalId: null,
        deliveryStatus: "queued",
        createdAt: stamp,
      });
      conversation.lastOutboundAt = stamp;
      conversation.lastMessageAt = stamp;
      conversation.lastPreview = body.slice(0, 140);
    });
    log.push(`Sent message: ${body.slice(0, 80)}`);
    return;
  }
  if (action.type === "ai_reply") {
    log.push("AI reply requested on the conversation.");
    return;
  }
  if (action.type === "move_stage" && payload.dealId) {
    await updateDb((db) => {
      const deal = db.deals.find((item) => item.id === payload.dealId && item.workspaceId === workspace.id);
      const stage = db.stages.find((item) => item.workspaceId === workspace.id && (item.id === action.config.stageId || item.name === action.config.stageName));
      if (deal && stage) {
        deal.stageId = stage.id;
        deal.updatedAt = nowIso();
      }
    });
    log.push("Moved the deal stage.");
    return;
  }
  if (action.type === "assign_rep") {
    await updateDb((db) => {
      const members = db.memberships.filter((item) => item.workspaceId === workspace.id);
      let assignee = action.config.userId || "";
      if (action.config.mode === "round_robin" && members.length) {
        const settings = db.inboxSettings.find((item) => item.workspaceId === workspace.id);
        const index = (settings?.lastAssigneeIndex ?? 0) % members.length;
        assignee = members[index]?.userId ?? "";
        if (settings) settings.lastAssigneeIndex = index + 1;
      }
      if (payload.dealId) {
        const deal = db.deals.find((item) => item.id === payload.dealId);
        if (deal && assignee) deal.assigneeId = assignee;
      }
      if (payload.contactId) {
        const contact = db.contacts.find((item) => item.id === payload.contactId);
        if (contact && assignee) contact.assigneeId = assignee;
      }
    });
    log.push("Assigned a teammate.");
    return;
  }
  if (action.type === "create_task") {
    await updateDb((db) => {
      db.tasks.push({
        id: newId(),
        workspaceId: workspace.id,
        title: filled || "Follow up",
        details: "Created by an automation.",
        dueAt: new Date(Date.now() + 86400_000).toISOString(),
        priority: "MEDIUM",
        status: "OPEN",
        contactId: payload.contactId ?? null,
        dealId: payload.dealId ?? null,
        assigneeId: null,
        createdAt: nowIso(),
      });
    });
    log.push(`Created task: ${filled || "Follow up"}`);
    return;
  }
  if (action.type === "add_tag" && payload.contactId) {
    await updateDb((db) => {
      const contact = db.contacts.find((item) => item.id === payload.contactId);
      const tag = (action.config.tag || "").trim();
      if (contact && tag && !contact.tags.includes(tag)) contact.tags.push(tag);
    });
    log.push(`Added tag ${action.config.tag || ""}`);
    return;
  }
  if (action.type === "add_note" && payload.contactId) {
    await updateDb((db) => {
      db.notes.push({
        id: newId(),
        workspaceId: workspace.id,
        contactId: payload.contactId!,
        authorId: db.memberships.find((member) => member.workspaceId === workspace.id)?.userId || "system",
        body: filled || action.config.body || "Automation note",
        createdAt: nowIso(),
      });
    });
    log.push("Added a note.");
    return;
  }
  if (action.type === "outbound_webhook") {
    if (!PLANS[workspace.planTier].features.outboundWebhooks) {
      log.push("Outbound webhooks need Business Scale or higher.");
      return;
    }
    await deliverWebhook(workspace.id, "automation.action", payload);
    log.push("Fired outbound webhooks.");
  }
}

export async function emitAutomation(workspaceId: string, trigger: AutomationTrigger, payload: AutomationPayload) {
  const snapshot = await viewDb((db) => {
    const workspace = db.workspaces.find((item) => item.id === workspaceId);
    if (!workspace) return null;
    const features = PLANS[workspace.planTier].features;
    if (!features.automations && !features.followUpRules) return null;
    const automations = db.automations.filter((item) => item.workspaceId === workspaceId && item.enabled && item.trigger === trigger);
    return { workspace, automations, features };
  });
  if (!snapshot) return [];
  const runs = [];
  for (const automation of snapshot.automations) {
    if (!snapshot.features.automations && automation.trigger !== "lead.stale") continue;
    const allowed = await viewDb((db) => matches(automation.conditions, db, workspaceId, payload));
    const log: string[] = [];
    let status: "ok" | "skipped" | "error" = "ok";
    if (!allowed) {
      status = "skipped";
      log.push("Conditions did not match.");
    } else {
      try {
        for (const action of automation.actions) {
          await runAction(snapshot.workspace, payload, action, log);
        }
      } catch (error) {
        status = "error";
        log.push(error instanceof Error ? error.message : "Action failed");
      }
    }
    const run = await updateDb((db) => {
      const row = {
        id: newId(),
        workspaceId,
        automationId: automation.id,
        trigger,
        status,
        log,
        createdAt: nowIso(),
      };
      db.automationRuns.push(row);
      if (db.automationRuns.length > 3000) db.automationRuns = db.automationRuns.slice(-2000);
      return row;
    });
    runs.push(run);
  }
  if (snapshot.features.outboundWebhooks) {
    await deliverWebhook(workspaceId, trigger, payload);
  }
  return runs;
}

export async function scanStaleLeads(workspaceId: string) {
  const stale = await viewDb((db) => {
    const workspace = db.workspaces.find((item) => item.id === workspaceId);
    if (!workspace) return [];
    const hours = db.coachSettings.find((item) => item.workspaceId === workspaceId)?.staleHours
      ?? db.automations.find((item) => item.workspaceId === workspaceId && item.trigger === "lead.stale")?.staleHours
      ?? 24;
    const cutoff = Date.now() - hours * 36e5;
    return db.conversations
      .filter((item) => item.workspaceId === workspaceId && item.status !== "resolved" && item.lastInboundAt && Date.parse(item.lastInboundAt) < cutoff)
      .filter((item) => !item.lastOutboundAt || item.lastOutboundAt < item.lastInboundAt!)
      .map((item) => ({ conversationId: item.id, contactId: item.contactId, dealId: item.dealId }));
  });
  for (const item of stale) {
    await emitAutomation(workspaceId, "lead.stale", item);
  }
  return { scanned: stale.length };
}

export async function listAutomations(workspaceId: string) {
  await scanStaleLeads(workspaceId);
  return viewDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    return {
      automations: db.automations.filter((item) => item.workspaceId === workspaceId),
      runs: db.automationRuns.filter((item) => item.workspaceId === workspaceId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 40),
      templates: starterTemplates(workspace.industryTemplate),
      apiKeys: db.apiKeys.filter((item) => item.workspaceId === workspaceId).map((item) => ({ id: item.id, name: item.name, prefix: item.prefix, createdAt: item.createdAt, lastUsedAt: item.lastUsedAt })),
      webhooks: db.outboundWebhooks.filter((item) => item.workspaceId === workspaceId).map((item) => ({ ...item, secret: item.secret ? "••••" : "" })),
      deliveries: db.webhookDeliveries.filter((item) => item.workspaceId === workspaceId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 30),
      inboundUrl: `${(process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "")}/api/public/hooks/${workspace.slug}`,
      features: PLANS[workspace.planTier].features,
      stages: db.stages.filter((item) => item.workspaceId === workspaceId),
      templatesMessages: db.templates.filter((item) => item.workspaceId === workspaceId),
      members: db.memberships.filter((item) => item.workspaceId === workspaceId).map((item) => ({ userId: item.userId, name: db.users.find((user) => user.id === item.userId)?.name ?? "" })),
    };
  });
}

function parseAutomation(input: Partial<Automation> & { name?: string; trigger?: string; actions?: AutomationAction[]; conditions?: AutomationCondition[] }) {
  if (!input.name || input.name.trim().length < 2) throw new HttpError(400, "Enter an automation name");
  if (!isOneOf(AUTOMATION_TRIGGERS, input.trigger)) throw new HttpError(400, "Choose a trigger");
  const actions = (input.actions || []).filter((action) => isOneOf(AUTOMATION_ACTIONS, action.type));
  if (actions.length === 0) throw new HttpError(400, "Add at least one action");
  const conditions = (input.conditions || []).filter((condition) => condition.field && isOneOf(CONDITION_OPS, condition.op));
  return {
    name: input.name.trim().slice(0, 80),
    trigger: input.trigger,
    staleHours: Math.min(168, Math.max(1, Number(input.staleHours) || 24)),
    conditions,
    actions,
  };
}

export async function createAutomation(workspaceId: string, role: Role, input: Partial<Automation>) {
  if (!can(role, "workspace")) throw new HttpError(403, "Only an admin can create automations");
  const parsed = parseAutomation(input);
  return updateDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    if (!PLANS[workspace.planTier].features.automations && !PLANS[workspace.planTier].features.followUpRules) {
      throw new HttpError(403, "Follow-up rules start on Personal Plus. Upgrade on the Plans page.");
    }
    if (!PLANS[workspace.planTier].features.automations && parsed.trigger !== "lead.stale") {
      throw new HttpError(403, "Visual automations are included from Business Growth upward. Personal Plus can use basic follow-up rules.");
    }
    assertPlanLimit(db, workspace, "automations");
    const stamp = nowIso();
    const automation: Automation = {
      id: newId(),
      workspaceId,
      enabled: true,
      templateKey: input.templateKey || "",
      createdAt: stamp,
      updatedAt: stamp,
      ...parsed,
    };
    db.automations.push(automation);
    return automation;
  });
}

export async function updateAutomation(workspaceId: string, role: Role, id: string, patch: Partial<Automation>) {
  if (!can(role, "workspace")) throw new HttpError(403, "Only an admin can edit automations");
  return updateDb((db) => {
    const automation = db.automations.find((item) => item.id === id && item.workspaceId === workspaceId);
    if (!automation) throw new HttpError(404, "Automation not found");
    if (patch.name) automation.name = patch.name.slice(0, 80);
    if (typeof patch.enabled === "boolean") automation.enabled = patch.enabled;
    if (patch.trigger && isOneOf(AUTOMATION_TRIGGERS, patch.trigger)) automation.trigger = patch.trigger;
    if (patch.staleHours) automation.staleHours = patch.staleHours;
    if (patch.conditions) automation.conditions = patch.conditions;
    if (patch.actions) automation.actions = patch.actions;
    automation.updatedAt = nowIso();
    return automation;
  });
}

export async function deleteAutomation(workspaceId: string, role: Role, id: string) {
  if (!can(role, "workspace")) throw new HttpError(403, "Only an admin can delete automations");
  return updateDb((db) => {
    db.automations = db.automations.filter((item) => !(item.id === id && item.workspaceId === workspaceId));
    return { ok: true };
  });
}

export async function installStarter(workspaceId: string, role: Role, key: string) {
  const workspace = await viewDb((db) => requireWorkspace(db, workspaceId));
  const template = starterTemplates(workspace.industryTemplate).find((item) => item.key === key);
  if (!template) throw new HttpError(404, "Starter template not found");
  return createAutomation(workspaceId, role, {
    name: template.name,
    trigger: template.trigger,
    staleHours: template.staleHours,
    conditions: template.conditions,
    actions: template.actions,
    templateKey: template.key,
  });
}

export async function testAutomation(workspaceId: string, role: Role, id: string) {
  if (!can(role, "workspace")) throw new HttpError(403, "Only an admin can test automations");
  const automation = await viewDb((db) => db.automations.find((item) => item.id === id && item.workspaceId === workspaceId));
  if (!automation) throw new HttpError(404, "Automation not found");
  const sample = await viewDb((db) => {
    const contact = db.contacts.find((item) => item.workspaceId === workspaceId);
    const deal = db.deals.find((item) => item.workspaceId === workspaceId);
    const conversation = db.conversations.find((item) => item.workspaceId === workspaceId);
    return { contactId: contact?.id ?? null, dealId: deal?.id ?? null, conversationId: conversation?.id ?? null, message: "Test run" };
  });
  const runs = await emitAutomation(workspaceId, automation.trigger, sample);
  return { runs: runs.filter((run) => run.automationId === id) };
}

export async function createApiKey(workspaceId: string, role: Role, name: string) {
  if (!can(role, "workspace")) throw new HttpError(403, "Only an admin can create API keys");
  const raw = `oc_${randomBytes(18).toString("hex")}`;
  return updateDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertFeature(workspace, "apiKeys", "API keys are included from Business Growth upward. Upgrade on the Plans page.", "BUSINESS_GROWTH");
    db.apiKeys.push({
      id: newId(),
      workspaceId,
      name: name.slice(0, 80) || "Workspace key",
      prefix: raw.slice(0, 8),
      keyHash: hashKey(raw),
      createdAt: nowIso(),
      lastUsedAt: null,
    });
    return { key: raw, prefix: raw.slice(0, 8) };
  });
}

export async function deleteApiKey(workspaceId: string, role: Role, id: string) {
  if (!can(role, "workspace")) throw new HttpError(403, "Only an admin can delete API keys");
  return updateDb((db) => {
    db.apiKeys = db.apiKeys.filter((item) => !(item.id === id && item.workspaceId === workspaceId));
    return { ok: true };
  });
}

export async function saveOutboundWebhook(workspaceId: string, role: Role, input: { url: string; secret?: string }) {
  if (!can(role, "workspace")) throw new HttpError(403, "Only an admin can add webhooks");
  if (!/^https?:\/\//.test(input.url)) throw new HttpError(400, "Enter a valid webhook URL");
  return updateDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertFeature(workspace, "outboundWebhooks", "Outbound webhooks are included from Business Scale upward. Upgrade on the Plans page.", "BUSINESS_SCALE");
    const hook = {
      id: newId(),
      workspaceId,
      url: input.url.slice(0, 400),
      secret: (input.secret || randomBytes(12).toString("hex")).slice(0, 80),
      enabled: true,
      createdAt: nowIso(),
    };
    db.outboundWebhooks.push(hook);
    return { ...hook, secret: hook.secret };
  });
}

export async function deleteOutboundWebhook(workspaceId: string, role: Role, id: string) {
  if (!can(role, "workspace")) throw new HttpError(403, "Only an admin can delete webhooks");
  return updateDb((db) => {
    db.outboundWebhooks = db.outboundWebhooks.filter((item) => !(item.id === id && item.workspaceId === workspaceId));
    return { ok: true };
  });
}

export async function acceptInboundHook(slug: string, apiKey: string, body: Record<string, unknown>) {
  const workspaceId = await updateDb((db) => {
    const workspace = db.workspaces.find((item) => item.slug === slug);
    if (!workspace) throw new HttpError(404, "Workspace not found");
    assertFeature(workspace, "apiKeys", "Inbound webhooks need a Business Growth workspace API key.", "BUSINESS_GROWTH");
    const hash = hashKey(apiKey);
    const key = db.apiKeys.find((item) => item.workspaceId === workspace.id && item.keyHash === hash);
    if (!key) throw new HttpError(401, "Invalid API key");
    key.lastUsedAt = nowIso();
    const name = typeof body.name === "string" ? body.name.slice(0, 120) : "Webhook lead";
    const email = typeof body.email === "string" ? body.email.slice(0, 160).toLowerCase() : "";
    const phone = typeof body.phone === "string" ? body.phone.slice(0, 40) : "";
    const stamp = nowIso();
    const contact = {
      id: newId(),
      workspaceId: workspace.id,
      name,
      email,
      phone,
      company: typeof body.company === "string" ? body.company.slice(0, 160) : "",
      status: "LEAD" as const,
      source: "Inbound webhook",
      tags: ["webhook"],
      assigneeId: null,
      whatsappOptIn: false,
      custom: {},
      createdAt: stamp,
      updatedAt: stamp,
    };
    db.contacts.push(contact);
    logActivity(db, workspace.id, `${name} arrived from an inbound webhook.`);
    return { workspaceId: workspace.id, contactId: contact.id };
  });
  await emitAutomation(workspaceId.workspaceId, "contact.created", { contactId: workspaceId.contactId });
  return { ok: true, contactId: workspaceId.contactId };
}
