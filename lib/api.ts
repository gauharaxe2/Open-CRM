import { NextRequest, NextResponse } from "next/server";
import { draftMessage } from "./draft";
import {
  cancelSafepaySubscription,
  createPassportToken,
  createSafepayPlan,
  safepaySetupError,
  subscriptionCheckoutUrl,
  updateSafepaySubscription,
} from "./safepay";
import { HttpError, isHttpError } from "./errors";
import { isTimezone, wallTimeToIso } from "./format";
import { COOKIE_NAME, createToken, verifyToken } from "./session-token";
import * as store from "./store";
import { INDUSTRY_ORDER } from "./templates";
import * as inbox from "./inbox";
import * as automations from "./automations";
import * as quotes from "./quotes";
import * as coach from "./coach";
import * as whatsapp from "./whatsapp";
import * as growth from "./growth";
import { coerceTier } from "./plans";
import {
  AGENT_LANGUAGE_MODES,
  ASSIGN_MODES,
  CONTACT_STATUSES,
  CONVERSATION_STATUSES,
  CURRENCIES,
  FIELD_TYPES,
  INBOX_CHANNELS,
  KNOWLEDGE_KINDS,
  LANGUAGES,
  PLAN_STATUSES,
  PRIORITIES,
  STAGE_KINDS,
  TASK_STATUSES,
  TONES,
  isOneOf,
  type IndustryTemplate,
  type Role,
} from "./types";

function cookieOptions(req: NextRequest) {
  const forwarded = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const secure = forwarded ? forwarded === "https" : new URL(req.url).protocol === "https:";
  return { httpOnly: true, sameSite: "lax" as const, secure, path: "/", maxAge: 60 * 60 * 24 * 14 };
}

function json(req: NextRequest, data: unknown, status = 200, cookie?: { token: string } | { clear: true }) {
  const res = NextResponse.json(data, { status });
  if (cookie && "token" in cookie) res.cookies.set(COOKIE_NAME, cookie.token, cookieOptions(req));
  if (cookie && "clear" in cookie) res.cookies.set(COOKIE_NAME, "", { ...cookieOptions(req), maxAge: 0 });
  return res;
}

async function readBody(req: NextRequest) {
  try {
    const value = await req.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return value as Record<string, unknown>;
  } catch {
    return {};
  }
}

function text(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function emailOf(value: unknown) {
  return text(value, 160).toLowerCase();
}

function validEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function tagsOf(value: unknown) {
  const raw = Array.isArray(value) ? value.join(",") : typeof value === "string" ? value : "";
  return [...new Set(raw.split(",").map((tag) => tag.trim()).filter(Boolean).map((tag) => tag.slice(0, 32)))].slice(0, 12);
}

function amountOf(value: unknown) {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : NaN;
  if (!Number.isFinite(n) || n < 0 || n > 1_000_000_000_000) throw new HttpError(400, "Enter a valid amount");
  return Math.round(n * 100) / 100;
}

function safeNext(value: unknown) {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/admin")) return null;
  return value;
}

async function requireUser(req: NextRequest) {
  const session = await verifyToken(req.cookies.get(COOKIE_NAME)?.value);
  if (!session) throw new HttpError(401, "Sign in required");
  const ctx = await store.readSessionContext(session.uid, session.wid);
  if (!ctx) throw new HttpError(401, "Sign in required");
  return { session, ...ctx };
}

async function requireWorkspace(req: NextRequest) {
  const ctx = await requireUser(req);
  if (!ctx.workspace || !ctx.membership) throw new HttpError(403, "This account is not in a workspace");
  return { ...ctx, workspace: ctx.workspace, membership: ctx.membership };
}

function filters(req: NextRequest) {
  const url = new URL(req.url);
  return {
    q: url.searchParams.get("q") || "",
    status: url.searchParams.get("status") || "",
    source: url.searchParams.get("source") || "",
    tag: url.searchParams.get("tag") || "",
    assigneeId: url.searchParams.get("assigneeId") || "",
  };
}

async function issue(req: NextRequest, userId: string, workspaceId: string | null, sa: boolean, next?: string | null) {
  const token = await createToken({ uid: userId, wid: workspaceId, sa });
  const redirect = sa && !workspaceId ? "/admin" : next || "/dashboard";
  return json(req, { ok: true, redirect }, 200, { token });
}

export async function dispatch(req: NextRequest, slug: string[]) {
  try {
    return await route(req, slug);
  } catch (error) {
    if (isHttpError(error)) return json(req, { error: error.message, ...(error.details ?? {}) }, error.status);
    console.error(error);
    return json(req, { error: "Something went wrong" }, 500);
  }
}

async function route(req: NextRequest, slug: string[]) {
  const method = req.method;
  const path = slug.join("/");
    if (method === "POST" && path === "auth/login") return login(req);
    if (path === "auth/demo") return json(req, { error: "Not found" }, 404);
    if (method === "POST" && path === "auth/signup") return signup(req);
    if (method === "POST" && path === "auth/logout") return json(req, { ok: true }, 200, { clear: true });
    if (method === "GET" && path === "auth/me") return me(req);
    if (method === "POST" && path === "auth/forgot-password") return forgotPassword(req);
    if (method === "GET" && slug[0] === "auth" && slug[1] === "reset-password" && slug[2]) {
      return json(req, await store.previewPasswordReset(slug[2]));
    }
    if (method === "POST" && path === "auth/reset-password") return resetPassword(req);
    if (method === "GET" && path === "invites/" + (slug[1] || "") && slug.length === 2) return invitePreview(slug[1]);
    if (method === "POST" && slug[0] === "invites" && slug[2] === "accept") return inviteAccept(req, slug[1]);

    if (slug[0] === "admin") return admin(req, method, slug);

    const ctx = await requireWorkspace(req);
    const role = ctx.membership.role;
    const workspaceId = ctx.workspace.id;

    if (method === "GET" && path === "dashboard") {
      const dash = await store.dashboard(workspaceId);
      const desk = await coach.coachDesk(workspaceId);
      return json(req, { ...dash, radar: desk.radar, coachEnabled: desk.enabled, staleHours: desk.settings.staleHours });
    }
    if (method === "GET" && path === "workspace") return json(req, await store.getWorkspace(workspaceId));
    if (method === "PATCH" && path === "workspace") return patchWorkspace(req, workspaceId, role);
    if (method === "GET" && path === "billing") return json(req, await store.getBilling(workspaceId));
    if (method === "PATCH" && path === "billing") return patchBilling(req, workspaceId, role);
    if (method === "POST" && path === "billing/checkout") return startCheckout(req, workspaceId, role);
    if (method === "POST" && path === "billing/cancel") return cancelBilling(req, workspaceId, role);

    if (method === "GET" && path === "contacts") return json(req, await store.queryContacts(workspaceId, filters(req)));
    if (method === "POST" && path === "contacts") return createContact(req, workspaceId, role);
    if (method === "GET" && path === "contacts/export") return exportContacts(req, workspaceId);
    if (method === "GET" && path === "contacts/sample") {
      const csv = await store.sampleCsv(workspaceId);
      return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8" } });
    }
    if (method === "POST" && path === "contacts/import") return importContacts(req, workspaceId, role);
    if (slug[0] === "contacts" && slug.length === 2) return contactById(req, method, workspaceId, role, slug[1]);

    if (method === "GET" && path === "deals") return json(req, await store.pipeline(workspaceId));
    if (method === "POST" && path === "deals") return createDeal(req, workspaceId, role);
    if (method === "GET" && slug[0] === "deals" && slug.length === 2) return json(req, await coach.getDealDetail(workspaceId, slug[1]));
    if (slug[0] === "deals" && slug[2] === "coach" && slug.length === 3) {
      const language = new URL(req.url).searchParams.get("language");
      return json(req, await coach.dealCoach(workspaceId, slug[1], isOneOf(LANGUAGES, language) ? language : "en"));
    }
    if (slug[0] === "deals" && slug.length === 2) return dealById(req, method, workspaceId, role, slug[1]);

    if (method === "GET" && path === "tasks") return json(req, await store.listTasks(workspaceId));
    if (method === "POST" && path === "tasks") return createTask(req, workspaceId, role);
    if (slug[0] === "tasks" && slug.length === 2) return taskById(req, method, workspaceId, role, slug[1]);

    if (method === "POST" && path === "notes") return createNote(req, workspaceId, role, ctx.user.id);
    if (method === "DELETE" && slug[0] === "notes" && slug.length === 2) {
      return json(req, await store.deleteNote(workspaceId, role, ctx.user.id, slug[1]));
    }

    if (method === "GET" && path === "templates") return json(req, await store.listTemplates(workspaceId));
    if (method === "POST" && path === "templates") return createTemplate(req, workspaceId, role);
    if (slug[0] === "templates" && slug.length === 2) return templateById(req, method, workspaceId, role, slug[1]);

    if (method === "POST" && path === "draft") return draft(req, workspaceId, ctx.user.name);

    if (method === "GET" && path === "team") return json(req, await store.listTeam(workspaceId));
    if (method === "POST" && path === "team") return addMember(req, workspaceId, role);
    if (slug[0] === "team" && slug.length === 2 && method === "PATCH") return patchMember(req, workspaceId, role, slug[1]);
    if (slug[0] === "team" && slug.length === 2 && method === "DELETE") {
      return json(req, await store.removeMember(workspaceId, role, slug[1]));
    }
    if (method === "POST" && path === "invites") return createInvite(req, workspaceId, role);
    if (method === "DELETE" && slug[0] === "invites" && slug.length === 2) {
      return json(req, await store.cancelInvite(workspaceId, role, slug[1]));
    }

    if (method === "POST" && path === "stages") return mutateStage(req, workspaceId, role);
    if (method === "POST" && path === "stages/reorder") return reorder(req, workspaceId, role, "stages");
    if (slug[0] === "stages" && slug.length === 2) return stageById(req, method, workspaceId, role, slug[1]);

    if (method === "POST" && path === "fields") return mutateField(req, workspaceId, role);
    if (method === "POST" && path === "fields/reorder") return reorder(req, workspaceId, role, "fields");
    if (slug[0] === "fields" && slug.length === 2) return fieldById(req, method, workspaceId, role, slug[1]);

    if (method === "GET" && path === "inbox/summary") return json(req, await inbox.inboxSummary(workspaceId));
    if (method === "GET" && path === "inbox") {
      const url = new URL(req.url);
      return json(
        req,
        await inbox.listInbox(workspaceId, {
          q: url.searchParams.get("q") || "",
          channel: url.searchParams.get("channel") || "",
          status: url.searchParams.get("status") || "",
          unread: url.searchParams.get("unread") || "",
          assigneeId: url.searchParams.get("assigneeId") || "",
        }),
      );
    }
    if (method === "PATCH" && path === "inbox/settings") return patchInboxSettings(req, workspaceId, role);
    if (method === "PATCH" && slug[0] === "inbox" && slug[1] === "channels" && slug[2] && isOneOf(INBOX_CHANNELS, slug[2])) {
      return patchChannel(req, workspaceId, role, slug[2]);
    }
    if (method === "POST" && path === "inbox/simulate") return simulateInbound(req, workspaceId, role);
    if (method === "GET" && path === "inbox/replies") return json(req, { replies: await inbox.listSavedReplies(workspaceId) });
    if (method === "POST" && path === "inbox/replies") return createSavedReply(req, workspaceId, role);
    if (method === "DELETE" && slug[0] === "inbox" && slug[1] === "replies" && slug[2]) {
      return json(req, await inbox.deleteSavedReply(workspaceId, role, slug[2]));
    }
    if (method === "POST" && path === "inbox/payment-link") return createPaymentLink(req, workspaceId, role);
    if (slug[0] === "inbox" && slug[1] === "conversations" && slug[2]) {
      return conversationRoute(req, method, workspaceId, role, ctx.user.id, slug[2], slug[3]);
    }

    if (method === "GET" && path === "ai-agent") return json(req, await inbox.getAiDesk(workspaceId));
    if (method === "POST" && path === "ai-agent") return createAiAgent(req, workspaceId, role);
    if (slug[0] === "ai-agent" && slug[1] === "agents" && slug[2]) return aiAgentById(req, method, workspaceId, role, slug[2]);
    if (method === "POST" && path === "ai-agent/knowledge") return createKnowledge(req, workspaceId, role);
    if (method === "DELETE" && slug[0] === "ai-agent" && slug[1] === "knowledge" && slug[2]) {
      return json(req, await inbox.deleteKnowledgeItem(workspaceId, role, slug[2]));
    }

    if (method === "GET" && path === "automations") return json(req, await automations.listAutomations(workspaceId));
    if (method === "POST" && path === "automations") return createAutomation(req, workspaceId, role);
    if (method === "POST" && path === "automations/starters") return installStarter(req, workspaceId, role);
    if (method === "POST" && path === "automations/keys") return createApiKey(req, workspaceId, role);
    if (method === "DELETE" && slug[0] === "automations" && slug[1] === "keys" && slug[2]) {
      return json(req, await automations.deleteApiKey(workspaceId, role, slug[2]));
    }
    if (method === "POST" && path === "automations/webhooks") return createWebhook(req, workspaceId, role);
    if (method === "DELETE" && slug[0] === "automations" && slug[1] === "webhooks" && slug[2]) {
      return json(req, await automations.deleteOutboundWebhook(workspaceId, role, slug[2]));
    }
    if (slug[0] === "automations" && slug[2] === "test" && slug[1]) {
      return json(req, await automations.testAutomation(workspaceId, role, slug[1]));
    }
    if (slug[0] === "automations" && slug.length === 2) return automationById(req, method, workspaceId, role, slug[1]);

    if (method === "GET" && path === "quotes") return json(req, await quotes.listQuotes(workspaceId));
    if (method === "POST" && path === "quotes") return createQuote(req, workspaceId, role);
    if (method === "GET" && slug[0] === "quotes" && slug.length === 2) return json(req, await quotes.getQuote(workspaceId, slug[1]));
    if (method === "DELETE" && slug[0] === "quotes" && slug.length === 2) return json(req, await quotes.deleteQuote(workspaceId, role, slug[1]));

    if (method === "GET" && path === "whatsapp") return json(req, await whatsapp.whatsappDesk(workspaceId, new URL(req.url).origin));
    if (method === "POST" && path === "whatsapp/templates/sync") return json(req, await whatsapp.syncWhatsAppTemplates(workspaceId, role));
    if (method === "POST" && path === "whatsapp/templates") {
      const body = await readBody(req);
      return json(req, { template: await whatsapp.submitWhatsAppTemplate(workspaceId, role, { name: text(body.name, 80), body: text(body.body, 1024), language: text(body.language, 12) || "en", category: text(body.category, 20) || "UTILITY" }) });
    }
    if (method === "POST" && path === "whatsapp/broadcast") {
      const body = await readBody(req);
      return json(req, { broadcast: await whatsapp.sendWhatsAppBroadcast(workspaceId, role, { name: text(body.name, 80), tag: text(body.tag, 40), templateId: text(body.templateId, 80), body: text(body.body, 1000) }) });
    }
    if (method === "POST" && path === "whatsapp/quote") {
      const body = await readBody(req);
      return json(req, await whatsapp.sendWhatsAppQuote(workspaceId, role, text(body.quoteId, 80), new URL(req.url).origin));
    }
    if (method === "POST" && path === "whatsapp/media") {
      const body = await readBody(req);
      const kind = body.kind === "document" || body.kind === "video" ? body.kind : "image";
      return json(req, await whatsapp.sendWhatsAppMediaMessage(workspaceId, role, { contactId: text(body.contactId, 80), link: text(body.link, 500), kind, caption: text(body.caption, 400) }));
    }
    if (method === "POST" && path === "whatsapp/opt-in") {
      const body = await readBody(req);
      return json(req, await whatsapp.setWhatsAppOptIn(workspaceId, role, text(body.contactId, 80), body.optIn !== false));
    }
    if (method === "GET" && path === "growth") return json(req, await growth.growthDesk(workspaceId));
    if (method === "PATCH" && path === "growth") return json(req, { settings: await growth.saveGrowthSettings(workspaceId, role, await readBody(req)) });
    if (method === "POST" && path === "growth/conversion") {
      const body = await readBody(req);
      return json(req, await growth.recordAdConversion(workspaceId, role, { dealId: text(body.dealId, 80), eventName: text(body.eventName, 40) || "Purchase" }));
    }
    if (method === "POST" && path === "growth/call") {
      const body = await readBody(req);
      return json(req, { call: await growth.logMissedCall(workspaceId, role, { fromNumber: text(body.fromNumber, 40), contactId: typeof body.contactId === "string" && body.contactId ? body.contactId : null }) });
    }
    if (method === "POST" && path === "growth/review") {
      const body = await readBody(req);
      return json(req, { review: await growth.requestReview(workspaceId, role, text(body.contactId, 80)) });
    }
    if (method === "POST" && path === "growth/note") {
      const body = await readBody(req);
      return json(req, { note: await growth.saveMeetingNote(workspaceId, role, { title: text(body.title, 120), transcript: text(body.transcript, 8000), contactId: typeof body.contactId === "string" && body.contactId ? body.contactId : null }) });
    }

    if (method === "GET" && path === "coach") return json(req, await coach.coachDesk(workspaceId));
    if (method === "PATCH" && path === "coach") {
      const body = await readBody(req);
      return json(req, { settings: await coach.saveCoachSettings(workspaceId, typeof body.staleHours === "number" ? body.staleHours : 24) });
    }

  return json(req, { error: "Not found" }, 404);
}

async function login(req: NextRequest) {
  const body = await readBody(req);
  const email = emailOf(body.email);
  const password = typeof body.password === "string" ? body.password : "";
  if (await store.googleOnlyAccount(email)) {
    throw new HttpError(401, "This account uses Google sign-in. Continue with Google.");
  }
  const auth = await store.authenticate(email, password);
  if (!auth) throw new HttpError(401, "Email or password is not correct");
  return issue(req, auth.user.id, auth.workspaceId, auth.user.isSuperAdmin, safeNext(body.next));
}

async function forgotPassword(req: NextRequest) {
  const body = await readBody(req);
  const email = emailOf(body.email);
  if (!validEmail(email)) throw new HttpError(400, "Enter a valid email");
  const origin = new URL(req.url).origin;
  const result = await store.requestPasswordReset(email, origin, "self");
  return json(req, {
    ok: true,
    emailed: result.emailed,
    adminAssisted: result.adminAssisted,
    message: result.emailed
      ? "If that account exists, a reset link is on its way."
      : result.adminAssisted
        ? "If that account exists, a platform admin can issue a one-time reset link. Outbound email is not configured yet."
        : "If that account exists, a reset link is on its way.",
  });
}

async function resetPassword(req: NextRequest) {
  const body = await readBody(req);
  const token = text(body.token, 200);
  const password = typeof body.password === "string" ? body.password : "";
  if (!token) throw new HttpError(400, "Reset token is missing");
  if (password.length < 8) throw new HttpError(400, "Use a password of at least 8 characters");
  await store.completePasswordReset(token, password);
  return json(req, { ok: true });
}

async function signup(req: NextRequest) {
  const body = await readBody(req);
  const name = text(body.name, 80);
  const email = emailOf(body.email);
  const password = typeof body.password === "string" ? body.password : "";
  const workspaceName = text(body.workspaceName, 80);
  const industry = body.industry;
  const currency = body.currency;
  const timezone = text(body.timezone, 80) || "Asia/Karachi";
  if (name.length < 2) throw new HttpError(400, "Enter your name");
  if (!validEmail(email)) throw new HttpError(400, "Enter a valid email");
  if (password.length < 8) throw new HttpError(400, "Use a password of at least 8 characters");
  if (workspaceName.length < 2) throw new HttpError(400, "Enter a workspace name");
  if (!INDUSTRY_ORDER.includes(industry as IndustryTemplate)) throw new HttpError(400, "Choose an industry template");
  if (!isOneOf(CURRENCIES, currency)) throw new HttpError(400, "Choose a currency");
  if (!isTimezone(timezone)) throw new HttpError(400, "Choose a valid timezone");
  const planTier = typeof body.planTier === "string" ? coerceTier(body.planTier) : null;
  if (!planTier) throw new HttpError(400, "Choose a workspace plan");
  const created = await store.signup({
    name,
    email,
    password,
    workspaceName,
    industry: industry as IndustryTemplate,
    currency,
    timezone,
    planTier,
  });
  return issue(req, created.user.id, created.workspaceId, false);
}

async function me(req: NextRequest) {
  const ctx = await requireUser(req);
  return json(req, {
    user: { id: ctx.user.id, name: ctx.user.name, email: ctx.user.email, isSuperAdmin: ctx.user.isSuperAdmin },
    workspaceId: ctx.workspace?.id ?? null,
    role: ctx.membership?.role ?? null,
  });
}

async function patchWorkspace(req: NextRequest, workspaceId: string, role: Role) {
  const body = await readBody(req);
  const name = text(body.name, 80);
  const currency = body.currency;
  const timezone = text(body.timezone, 80);
  if (name && name.length < 2) throw new HttpError(400, "Workspace name is too short");
  if (currency !== undefined && !isOneOf(CURRENCIES, currency)) throw new HttpError(400, "Choose a currency");
  if (timezone && !isTimezone(timezone)) throw new HttpError(400, "Choose a valid timezone");
  const workspace = await store.updateWorkspace(workspaceId, role, {
    name: name || undefined,
    currency: isOneOf(CURRENCIES, currency) ? currency : undefined,
    timezone: timezone || undefined,
  });
  return json(req, { workspace });
}

async function createContact(req: NextRequest, workspaceId: string, role: Role) {
  const body = await readBody(req);
  const name = text(body.name, 120);
  if (name.length < 2) throw new HttpError(400, "Enter the contact name");
  const email = emailOf(body.email);
  if (email && !validEmail(email)) throw new HttpError(400, "Enter a valid email");
  const status = isOneOf(CONTACT_STATUSES, body.status) ? body.status : "LEAD";
  const contact = await store.createContact(workspaceId, role, {
    name,
    email,
    phone: text(body.phone, 40),
    company: text(body.company, 160),
    status,
    source: text(body.source, 80),
    tags: tagsOf(body.tags),
    assigneeId: typeof body.assigneeId === "string" && body.assigneeId ? body.assigneeId : null,
    custom: body.custom,
  });
  await automations.emitAutomation(workspaceId, "contact.created", { contactId: contact.id });
  return json(req, { contact }, 201);
}

async function contactById(req: NextRequest, method: string, workspaceId: string, role: Role, id: string) {
  if (method === "GET") return json(req, await store.getContact(workspaceId, id));
  if (method === "DELETE") return json(req, await store.deleteContact(workspaceId, role, id));
  if (method === "PATCH") {
    const body = await readBody(req);
    const name = body.name !== undefined ? text(body.name, 120) : undefined;
    if (name !== undefined && name.length < 2) throw new HttpError(400, "Enter the contact name");
    const email = body.email !== undefined ? emailOf(body.email) : undefined;
    if (email && !validEmail(email)) throw new HttpError(400, "Enter a valid email");
    const contact = await store.updateContact(workspaceId, role, id, {
      name,
      email,
      phone: body.phone !== undefined ? text(body.phone, 40) : undefined,
      company: body.company !== undefined ? text(body.company, 160) : undefined,
      status: isOneOf(CONTACT_STATUSES, body.status) ? body.status : undefined,
      source: body.source !== undefined ? text(body.source, 80) : undefined,
      tags: body.tags !== undefined ? tagsOf(body.tags) : undefined,
      assigneeId: body.assigneeId === null ? null : typeof body.assigneeId === "string" ? body.assigneeId || null : undefined,
      custom: body.custom,
    });
    return json(req, { contact });
  }
  return json(req, { error: "Not found" }, 404);
}

async function exportContacts(req: NextRequest, workspaceId: string) {
  const file = await store.exportContacts(workspaceId, filters(req));
  return new NextResponse(file.csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${file.filename}"`,
    },
  });
}

async function importContacts(req: NextRequest, workspaceId: string, role: Role) {
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Choose a CSV file");
  if (file.size > 1_000_000) throw new HttpError(400, "CSV file is too large");
  const result = await store.importContacts(workspaceId, role, await file.text());
  return json(req, result);
}

async function createDeal(req: NextRequest, workspaceId: string, role: Role) {
  const body = await readBody(req);
  const title = text(body.title, 180);
  if (title.length < 2) throw new HttpError(400, "Enter a deal title");
  if (typeof body.contactId !== "string" || typeof body.stageId !== "string") {
    throw new HttpError(400, "Choose a contact and a stage");
  }
  const deal = await store.createDeal(workspaceId, role, {
    title,
    contactId: body.contactId,
    stageId: body.stageId,
    amount: amountOf(body.amount),
    assigneeId: typeof body.assigneeId === "string" && body.assigneeId ? body.assigneeId : null,
  });
  return json(req, { deal }, 201);
}

async function dealById(req: NextRequest, method: string, workspaceId: string, role: Role, id: string) {
  if (method === "DELETE") return json(req, await store.deleteDeal(workspaceId, role, id));
  if (method === "PATCH") {
    const body = await readBody(req);
    const title = body.title !== undefined ? text(body.title, 180) : undefined;
    if (title !== undefined && title.length < 2) throw new HttpError(400, "Enter a deal title");
    const deal = await store.updateDeal(workspaceId, role, id, {
      title,
      contactId: typeof body.contactId === "string" ? body.contactId : undefined,
      stageId: typeof body.stageId === "string" ? body.stageId : undefined,
      amount: body.amount !== undefined ? amountOf(body.amount) : undefined,
      assigneeId: body.assigneeId === null ? null : typeof body.assigneeId === "string" ? body.assigneeId || null : undefined,
    });
    await automations.emitAutomation(workspaceId, "deal.stage_changed", { dealId: deal.id, contactId: deal.contactId, stageId: deal.stageId });
    const stages = (await store.getWorkspace(workspaceId)).stages;
    if (stages.find((stage) => stage.id === deal.stageId)?.kind === "WON") {
      await automations.emitAutomation(workspaceId, "deal.won", { dealId: deal.id, contactId: deal.contactId });
    }
    return json(req, { deal });
  }
  return json(req, { error: "Not found" }, 404);
}

async function createTask(req: NextRequest, workspaceId: string, role: Role) {
  const body = await readBody(req);
  const ctx = await store.getWorkspace(workspaceId);
  const title = text(body.title, 180);
  if (title.length < 2) throw new HttpError(400, "Enter a task title");
  const due = text(body.dueAt, 40);
  if (!due) throw new HttpError(400, "Choose a due date");
  const task = await store.createTask(workspaceId, role, {
    title,
    details: text(body.details, 2000),
    dueAt: dueIso(due, ctx.workspace.timezone),
    priority: isOneOf(PRIORITIES, body.priority) ? body.priority : "MEDIUM",
    contactId: typeof body.contactId === "string" && body.contactId ? body.contactId : null,
    dealId: typeof body.dealId === "string" && body.dealId ? body.dealId : null,
    assigneeId: typeof body.assigneeId === "string" && body.assigneeId ? body.assigneeId : null,
  });
  return json(req, { task }, 201);
}

async function taskById(req: NextRequest, method: string, workspaceId: string, role: Role, id: string) {
  if (method === "DELETE") return json(req, await store.deleteTask(workspaceId, role, id));
  if (method === "PATCH") {
    const body = await readBody(req);
    const ctx = await store.getWorkspace(workspaceId);
    const due = body.dueAt !== undefined ? text(body.dueAt, 40) : undefined;
    const task = await store.updateTask(workspaceId, role, id, {
      title: body.title !== undefined ? text(body.title, 180) : undefined,
      details: body.details !== undefined ? text(body.details, 2000) : undefined,
      dueAt: due ? dueIso(due, ctx.workspace.timezone) : undefined,
      priority: isOneOf(PRIORITIES, body.priority) ? body.priority : undefined,
      status: isOneOf(TASK_STATUSES, body.status) ? body.status : undefined,
      contactId: body.contactId === null ? null : typeof body.contactId === "string" ? body.contactId || null : undefined,
      dealId: body.dealId === null ? null : typeof body.dealId === "string" ? body.dealId || null : undefined,
      assigneeId: body.assigneeId === null ? null : typeof body.assigneeId === "string" ? body.assigneeId || null : undefined,
    });
    return json(req, { task });
  }
  return json(req, { error: "Not found" }, 404);
}

async function createNote(req: NextRequest, workspaceId: string, role: Role, authorId: string) {
  const body = await readBody(req);
  const noteBody = text(body.body, 5000);
  if (noteBody.length < 1 || typeof body.contactId !== "string") throw new HttpError(400, "Write a note");
  const note = await store.createNote(workspaceId, role, authorId, body.contactId, noteBody);
  return json(req, { note }, 201);
}

async function createTemplate(req: NextRequest, workspaceId: string, role: Role) {
  const body = await readBody(req);
  const name = text(body.name, 80);
  const message = text(body.body, 2000);
  if (name.length < 2 || message.length < 2) throw new HttpError(400, "Enter a template name and message");
  if (!isOneOf(LANGUAGES, body.language)) throw new HttpError(400, "Choose a language");
  const template = await store.createTemplate(workspaceId, role, { name, body: message, language: body.language });
  return json(req, { template }, 201);
}

async function templateById(req: NextRequest, method: string, workspaceId: string, role: Role, id: string) {
  if (method === "DELETE") return json(req, await store.deleteTemplate(workspaceId, role, id));
  if (method === "PATCH") {
    const body = await readBody(req);
    const template = await store.updateTemplate(workspaceId, role, id, {
      name: body.name !== undefined ? text(body.name, 80) : undefined,
      body: body.body !== undefined ? text(body.body, 2000) : undefined,
      language: isOneOf(LANGUAGES, body.language) ? body.language : undefined,
    });
    return json(req, { template });
  }
  return json(req, { error: "Not found" }, 404);
}

async function draft(req: NextRequest, workspaceId: string, sender: string) {
  const body = await readBody(req);
  if (typeof body.contactId !== "string") throw new HttpError(400, "Choose a contact");
  if (!isOneOf(LANGUAGES, body.language) || !isOneOf(TONES, body.tone)) {
    throw new HttpError(400, "Choose a language and a tone");
  }
  const found = await store.draftContext(workspaceId, body.contactId, typeof body.dealId === "string" ? body.dealId : null);
  const vars = {
    name: found.contact.name,
    company: found.contact.company || "your team",
    deal: found.deal?.title || "your enquiry",
    amount: found.amount,
    stage: found.stageName,
    workspace: found.workspace.name,
    sender,
  };
  const context = Object.entries(vars)
    .map(([key, value]) => `- ${key}: ${value}`)
    .join("\n");
  const result = await draftMessage({ language: body.language, tone: body.tone, vars, context });
  return json(req, result);
}

function memberRole(value: unknown, actor: Role): Role {
  if (value === "OWNER" && actor === "OWNER") return "OWNER";
  if (value === "ADMIN" || value === "MANAGER" || value === "AGENT") return value;
  throw new HttpError(400, "Choose a role");
}

function dueIso(due: string, timeZone: string) {
  try {
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(due) && !/[zZ]|[+-]\d{2}:\d{2}$/.test(due)) {
      return wallTimeToIso(due, timeZone);
    }
    const parsed = new Date(due);
    if (Number.isNaN(parsed.getTime())) throw new Error("bad date");
    return parsed.toISOString();
  } catch (error) {
    if (isHttpError(error)) throw error;
    throw new HttpError(400, "Choose a valid due date");
  }
}

async function addMember(req: NextRequest, workspaceId: string, role: Role) {
  const body = await readBody(req);
  const name = text(body.name, 80);
  const email = emailOf(body.email);
  const password = typeof body.password === "string" ? body.password : "";
  if (name.length < 2) throw new HttpError(400, "Enter the teammate name");
  if (!validEmail(email)) throw new HttpError(400, "Enter a valid email");
  if (password.length < 8) throw new HttpError(400, "Use a password of at least 8 characters");
  const member = await store.addMember(workspaceId, role, { name, email, password, memberRole: memberRole(body.role, role) });
  return json(req, { member }, 201);
}

async function patchMember(req: NextRequest, workspaceId: string, role: Role, id: string) {
  const body = await readBody(req);
  const members = await store.updateMemberRole(workspaceId, role, id, memberRole(body.role, role));
  return json(req, { members });
}

async function createInvite(req: NextRequest, workspaceId: string, role: Role) {
  const body = await readBody(req);
  const email = emailOf(body.email);
  if (!validEmail(email)) throw new HttpError(400, "Enter a valid email");
  const invite = await store.createInvite(workspaceId, role, email, memberRole(body.role, role));
  return json(req, { invite }, 201);
}

async function invitePreview(token: string) {
  return NextResponse.json(await store.previewInvite(token));
}

async function inviteAccept(req: NextRequest, token: string) {
  const body = await readBody(req);
  const name = text(body.name, 80);
  const password = typeof body.password === "string" ? body.password : "";
  if (password.length < 8) throw new HttpError(400, "Use a password of at least 8 characters");
  const accepted = await store.acceptInvite(token, name || "Teammate", password);
  return issue(req, accepted.user.id, accepted.workspaceId, accepted.user.isSuperAdmin);
}

async function mutateStage(req: NextRequest, workspaceId: string, role: Role) {
  const body = await readBody(req);
  const name = text(body.name, 80);
  if (name.length < 2) throw new HttpError(400, "Enter a stage name");
  const kind = isOneOf(STAGE_KINDS, body.kind) ? body.kind : "OPEN";
  return json(req, { stages: await store.mutateStage(workspaceId, role, "create", { name, kind }) }, 201);
}

async function stageById(req: NextRequest, method: string, workspaceId: string, role: Role, id: string) {
  if (method === "DELETE") return json(req, { stages: await store.mutateStage(workspaceId, role, "delete", { id }) });
  if (method === "PATCH") {
    const body = await readBody(req);
    const name = body.name !== undefined ? text(body.name, 80) : undefined;
    if (name !== undefined && name.length < 2) throw new HttpError(400, "Enter a stage name");
    const stages = await store.mutateStage(workspaceId, role, "update", {
      id,
      name,
      kind: isOneOf(STAGE_KINDS, body.kind) ? body.kind : undefined,
    });
    return json(req, { stages });
  }
  return json(req, { error: "Not found" }, 404);
}

async function mutateField(req: NextRequest, workspaceId: string, role: Role) {
  const body = await readBody(req);
  const label = text(body.label, 80);
  if (label.length < 2) throw new HttpError(400, "Enter a field label");
  const type = isOneOf(FIELD_TYPES, body.type) ? body.type : "text";
  return json(req, { fields: await store.mutateField(workspaceId, role, "create", { label, type }) }, 201);
}

async function fieldById(req: NextRequest, method: string, workspaceId: string, role: Role, id: string) {
  if (method === "DELETE") return json(req, { fields: await store.mutateField(workspaceId, role, "delete", { id }) });
  if (method === "PATCH") {
    const body = await readBody(req);
    const label = body.label !== undefined ? text(body.label, 80) : undefined;
    if (label !== undefined && label.length < 2) throw new HttpError(400, "Enter a field label");
    const fields = await store.mutateField(workspaceId, role, "update", {
      id,
      label,
      type: isOneOf(FIELD_TYPES, body.type) ? body.type : undefined,
    });
    return json(req, { fields });
  }
  return json(req, { error: "Not found" }, 404);
}

async function reorder(req: NextRequest, workspaceId: string, role: Role, kind: "stages" | "fields") {
  const body = await readBody(req);
  if (!Array.isArray(body.ids) || body.ids.some((id) => typeof id !== "string")) throw new HttpError(400, "Send the full order");
  const ids = body.ids as string[];
  if (kind === "stages") return json(req, { stages: await store.mutateStage(workspaceId, role, "reorder", { ids }) });
  return json(req, { fields: await store.mutateField(workspaceId, role, "reorder", { ids }) });
}

async function patchBilling(req: NextRequest, workspaceId: string, role: Role) {
  const body = await readBody(req);
  const planTier = typeof body.planTier === "string" ? coerceTier(body.planTier) : null;
  if (!planTier) throw new HttpError(400, "Choose a workspace plan");
  return json(req, await store.changeWorkspacePlan(workspaceId, role, planTier));
}

async function startCheckout(req: NextRequest, workspaceId: string, role: Role) {
  const setupError = safepaySetupError();
  if (setupError) throw new HttpError(503, setupError);
  const billing = await store.getBilling(workspaceId);
  const checkoutTier = billing.pendingPlanTier ?? billing.planTier;
  let planId = await store.savedSafepayPlan(checkoutTier);
  if (!planId) {
    try {
      planId = await createSafepayPlan(checkoutTier);
    } catch (error) {
      throw new HttpError(502, error instanceof Error ? error.message : "Could not create the Safepay plan");
    }
    await store.rememberSafepayPlan(checkoutTier, planId);
  }
  const reference = `oc_${workspaceId}_${Date.now()}`;
  await store.startSafepayCheckout(workspaceId, role, reference);
  let authToken: string;
  try {
    authToken = await createPassportToken();
  } catch (error) {
    throw new HttpError(502, error instanceof Error ? error.message : "Could not start Safepay checkout");
  }
  const origin = new URL(req.url).origin;
  const url = subscriptionCheckoutUrl({
    planId,
    authToken,
    reference,
    redirectUrl: `${origin}/settings/plans?safepay=return`,
    cancelUrl: `${origin}/settings/plans?safepay=cancel`,
  });
  return json(req, { url });
}

async function cancelBilling(req: NextRequest, workspaceId: string, role: Role) {
  const body = await readBody(req);
  const immediate = body.immediate === true;
  const billing = await store.getBilling(workspaceId);
  const subscriptionId = (await store.getWorkspace(workspaceId)).workspace.safepaySubscriptionId;
  if (subscriptionId && process.env.SAFEPAY_SECRET_KEY) {
    try {
      if (immediate) await cancelSafepaySubscription(subscriptionId);
      else await updateSafepaySubscription(subscriptionId, { cancel_at_period_end: true });
    } catch (error) {
      throw new HttpError(502, error instanceof Error ? error.message : "Could not update the Safepay subscription");
    }
  }
  if (immediate) return json(req, await store.markSubscriptionCancelled(workspaceId, role));
  const marked = await store.markCancelAtPeriodEnd(workspaceId, role);
  return json(req, marked.billing ?? billing);
}

async function patchInboxSettings(req: NextRequest, workspaceId: string, role: Role) {
  const body = await readBody(req);
  const settings = await inbox.saveInboxSettings(workspaceId, role, {
    autoAssign: typeof body.autoAssign === "boolean" ? body.autoAssign : undefined,
    assignMode: isOneOf(ASSIGN_MODES, body.assignMode) ? body.assignMode : undefined,
    slaMinutes: typeof body.slaMinutes === "number" ? body.slaMinutes : undefined,
    bookingUrl: body.bookingUrl !== undefined ? text(body.bookingUrl, 400) : undefined,
    paymentUrl: body.paymentUrl !== undefined ? text(body.paymentUrl, 400) : undefined,
    widgetGreeting: body.widgetGreeting !== undefined ? text(body.widgetGreeting, 180) : undefined,
    widgetColor: body.widgetColor !== undefined ? text(body.widgetColor, 20) : undefined,
  });
  return json(req, { settings });
}

async function patchChannel(req: NextRequest, workspaceId: string, role: Role, channel: (typeof INBOX_CHANNELS)[number]) {
  const body = await readBody(req);
  const config = await inbox.saveChannelConfig(workspaceId, role, channel, {
    enabled: typeof body.enabled === "boolean" ? body.enabled : undefined,
    displayName: body.displayName !== undefined ? text(body.displayName, 80) : undefined,
    phoneNumberId: body.phoneNumberId !== undefined ? text(body.phoneNumberId, 80) : undefined,
    wabaId: body.wabaId !== undefined ? text(body.wabaId, 80) : undefined,
    businessPhone: body.businessPhone !== undefined ? text(body.businessPhone, 40) : undefined,
    accessToken: typeof body.accessToken === "string" && body.accessToken && !body.accessToken.includes("••••") ? body.accessToken : undefined,
    verifyToken: body.verifyToken !== undefined ? text(body.verifyToken, 120) : undefined,
    pageId: body.pageId !== undefined ? text(body.pageId, 80) : undefined,
    pageAccessToken: typeof body.pageAccessToken === "string" && body.pageAccessToken && !body.pageAccessToken.includes("••••") ? body.pageAccessToken : undefined,
    instagramAccountId: body.instagramAccountId !== undefined ? text(body.instagramAccountId, 80) : undefined,
    inboundAddress: body.inboundAddress !== undefined ? text(body.inboundAddress, 160) : undefined,
  });
  return json(req, { channel: config });
}

async function simulateInbound(req: NextRequest, workspaceId: string, role: Role) {
  if (!canSimulate(role)) throw new HttpError(403, "Only an admin can send a test inbound message");
  const body = await readBody(req);
  if (!isOneOf(INBOX_CHANNELS, body.channel)) throw new HttpError(400, "Choose a channel");
  const message = text(body.body, 4000);
  if (message.length < 1 && body.kind !== "audio") throw new HttpError(400, "Write a test message");
  const result = await inbox.ingestInbound({
    workspaceId,
    channel: body.channel,
    name: text(body.name, 120) || "Test customer",
    phone: text(body.phone, 40),
    email: emailOf(body.email),
    body: message || "[Voice note]",
    visitorId: text(body.visitorId, 80) || undefined,
    audioUrl: body.kind === "audio" ? text(body.audioUrl, 400) || "simulator://voice-note" : null,
    simulate: true,
  });
  return json(req, result, 201);
}

function canSimulate(role: Role) {
  return role === "OWNER" || role === "ADMIN";
}

async function createSavedReply(req: NextRequest, workspaceId: string, role: Role) {
  const body = await readBody(req);
  const title = text(body.title, 80);
  const reply = text(body.body, 2000);
  if (title.length < 2 || reply.length < 2) throw new HttpError(400, "Enter a title and a reply");
  return json(req, { reply: await inbox.createSavedReply(workspaceId, role, { title, body: reply }) }, 201);
}

async function createPaymentLink(req: NextRequest, workspaceId: string, role: Role) {
  const body = await readBody(req);
  const amount = amountOf(body.amount ?? 0);
  const link = await inbox.createPaymentLink(workspaceId, role, {
    conversationId: typeof body.conversationId === "string" ? body.conversationId : undefined,
    amount,
    note: text(body.note, 240),
    origin: new URL(req.url).origin,
  });
  return json(req, { link }, 201);
}

async function conversationRoute(
  req: NextRequest,
  method: string,
  workspaceId: string,
  role: Role,
  userId: string,
  id: string,
  action?: string,
) {
  if (method === "GET" && !action) {
    await inbox.markConversationRead(workspaceId, id);
    return json(req, await inbox.getConversation(workspaceId, id));
  }
  if (method === "PATCH" && !action) {
    const body = await readBody(req);
    const conversation = await inbox.updateConversation(workspaceId, role, id, {
      status: isOneOf(CONVERSATION_STATUSES, body.status) ? body.status : undefined,
      assigneeId: body.assigneeId === null ? null : typeof body.assigneeId === "string" ? body.assigneeId || null : undefined,
      aiPaused: typeof body.aiPaused === "boolean" ? body.aiPaused : undefined,
    });
    return json(req, { conversation });
  }
  if (method === "POST" && action === "reply") {
    const body = await readBody(req);
    const kind = body.kind === "booking" || body.kind === "payment" ? body.kind : "text";
    return json(req, { message: await inbox.replyToConversation(workspaceId, role, userId, id, { body: text(body.body, 4000), kind }) }, 201);
  }
  if (method === "POST" && action === "note") {
    const body = await readBody(req);
    return json(req, { note: await inbox.addInternalNote(workspaceId, role, userId, id, text(body.body, 4000)) }, 201);
  }
  if (method === "POST" && action === "suggest") {
    return json(req, await inbox.copilotSuggestion(workspaceId, id));
  }
  return json(req, { error: "Not found" }, 404);
}

async function createAiAgent(req: NextRequest, workspaceId: string, role: Role) {
  const body = await readBody(req);
  return json(req, { agent: await inbox.createAiAgent(workspaceId, role, text(body.name, 80)) }, 201);
}

async function aiAgentById(req: NextRequest, method: string, workspaceId: string, role: Role, id: string) {
  if (method === "DELETE") return json(req, await inbox.deleteAiAgent(workspaceId, role, id));
  if (method === "PATCH") {
    const body = await readBody(req);
    const agent = await inbox.updateAiAgent(workspaceId, role, id, {
      name: body.name !== undefined ? text(body.name, 80) : undefined,
      tone: body.tone !== undefined ? text(body.tone, 40) : undefined,
      languageMode: isOneOf(AGENT_LANGUAGE_MODES, body.languageMode) ? body.languageMode : undefined,
      qualificationNeed: body.qualificationNeed !== undefined ? text(body.qualificationNeed, 240) : undefined,
      qualificationBudget: body.qualificationBudget !== undefined ? text(body.qualificationBudget, 240) : undefined,
      qualificationTimeline: body.qualificationTimeline !== undefined ? text(body.qualificationTimeline, 240) : undefined,
      handoffKeywords: Array.isArray(body.handoffKeywords) ? body.handoffKeywords.map((item) => String(item)) : undefined,
      confidenceThreshold: typeof body.confidenceThreshold === "number" ? body.confidenceThreshold : undefined,
      enabled: typeof body.enabled === "boolean" ? body.enabled : undefined,
      autoUpdateCrm: typeof body.autoUpdateCrm === "boolean" ? body.autoUpdateCrm : undefined,
    });
    return json(req, { agent });
  }
  return json(req, { error: "Not found" }, 404);
}

async function createKnowledge(req: NextRequest, workspaceId: string, role: Role) {
  const body = await readBody(req);
  if (!isOneOf(KNOWLEDGE_KINDS, body.kind)) throw new HttpError(400, "Choose a knowledge type");
  const item = await inbox.createKnowledgeItem(workspaceId, role, {
    kind: body.kind,
    title: text(body.title, 160),
    body: text(body.body, 20000),
    sourceUrl: text(body.sourceUrl, 400),
  });
  return json(req, { item }, 201);
}

async function createAutomation(req: NextRequest, workspaceId: string, role: Role) {
  const body = await readBody(req);
  return json(req, { automation: await automations.createAutomation(workspaceId, role, body as never) }, 201);
}

async function installStarter(req: NextRequest, workspaceId: string, role: Role) {
  const body = await readBody(req);
  return json(req, { automation: await automations.installStarter(workspaceId, role, text(body.key, 80)) }, 201);
}

async function createApiKey(req: NextRequest, workspaceId: string, role: Role) {
  const body = await readBody(req);
  return json(req, await automations.createApiKey(workspaceId, role, text(body.name, 80)), 201);
}

async function createWebhook(req: NextRequest, workspaceId: string, role: Role) {
  const body = await readBody(req);
  return json(req, { webhook: await automations.saveOutboundWebhook(workspaceId, role, { url: text(body.url, 400), secret: text(body.secret, 80) }) }, 201);
}

async function automationById(req: NextRequest, method: string, workspaceId: string, role: Role, id: string) {
  if (method === "DELETE") return json(req, await automations.deleteAutomation(workspaceId, role, id));
  if (method === "PATCH") {
    const body = await readBody(req);
    return json(req, { automation: await automations.updateAutomation(workspaceId, role, id, body as never) });
  }
  return json(req, { error: "Not found" }, 404);
}

async function createQuote(req: NextRequest, workspaceId: string, role: Role) {
  const body = await readBody(req);
  const lines = Array.isArray(body.lineItems) ? body.lineItems : [];
  const quote = await quotes.createQuote(workspaceId, role, {
    title: text(body.title, 160) || "Quote",
    dealId: typeof body.dealId === "string" ? body.dealId : null,
    contactId: typeof body.contactId === "string" ? body.contactId : null,
    lineItems: lines.map((line) => {
      const row = line && typeof line === "object" ? (line as Record<string, unknown>) : {};
      return { description: text(row.description, 180), qty: Number(row.qty) || 1, unitPrice: Number(row.unitPrice) || 0 };
    }),
    taxPercent: typeof body.taxPercent === "number" ? body.taxPercent : Number(body.taxPercent) || 0,
    discountAmount: typeof body.discountAmount === "number" ? body.discountAmount : Number(body.discountAmount) || 0,
    validityDate: text(body.validityDate, 40),
    aiScope: body.aiScope !== false,
  });
  return json(req, { quote }, 201);
}

async function admin(req: NextRequest, method: string, slug: string[]) {
  const ctx = await requireUser(req);
  if (!ctx.user.isSuperAdmin) throw new HttpError(403, "Platform admin only");
  if (method === "GET" && slug.join("/") === "admin/overview") return json(req, await store.adminOverview());
  if (method === "POST" && slug.join("/") === "admin/password-resets") {
    const body = await readBody(req);
    const email = emailOf(body.email);
    if (!validEmail(email)) throw new HttpError(400, "Enter a valid email");
    const result = await store.requestPasswordReset(email, new URL(req.url).origin, "admin");
    if (!result.resetUrl) throw new HttpError(404, "No account uses that email");
    return json(req, { ok: true, resetUrl: result.resetUrl, expiresInMinutes: 60 });
  }
  if (method === "PATCH" && slug[0] === "admin" && slug[1] === "workspaces" && slug[2]) {
    const body = await readBody(req);
    const planTier = typeof body.planTier === "string" ? coerceTier(body.planTier) : undefined;
    if (body.planTier !== undefined && !planTier) throw new HttpError(400, "Unknown plan");
    if (body.planStatus !== undefined && !isOneOf(PLAN_STATUSES, body.planStatus)) throw new HttpError(400, "Unknown status");
    const workspace = await store.updatePlan(slug[2], {
      planTier: planTier ?? undefined,
      planStatus: isOneOf(PLAN_STATUSES, body.planStatus) ? body.planStatus : undefined,
    });
    return json(req, { workspace });
  }
  return json(req, { error: "Not found" }, 404);
}

