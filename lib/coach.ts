import { draftMessage } from "./draft";
import { HttpError } from "./errors";
import { assertFeature, openaiConfigured } from "./features";
import { nowIso } from "./ids";
import { PLANS } from "./plans";
import { updateDb, viewDb } from "./store";
import type { CoachSettings, Database, Deal, TemplateLanguage, Workspace } from "./types";

const POSITIVE = ["thanks", "yes", "interested", "book", "pay", "confirm", "ready", "great"];
const NEGATIVE = ["no", "expensive", "later", "cancel", "not interested", "stop", "busy"];

function settingsOf(db: Database, workspaceId: string): CoachSettings {
  return db.coachSettings.find((item) => item.workspaceId === workspaceId) ?? {
    id: workspaceId,
    workspaceId,
    staleHours: 24,
    updatedAt: nowIso(),
  };
}

function hoursSince(iso: string | null | undefined) {
  if (!iso) return 999;
  return Math.max(0, (Date.now() - Date.parse(iso)) / 36e5);
}

function sentiment(text: string) {
  const lower = text.toLowerCase();
  const plus = POSITIVE.filter((word) => lower.includes(word)).length;
  const minus = NEGATIVE.filter((word) => lower.includes(word)).length;
  return plus - minus;
}

export function scoreDeal(db: Database, workspace: Workspace, deal: Deal) {
  const stage = db.stages.find((item) => item.id === deal.stageId);
  const stages = db.stages.filter((item) => item.workspaceId === workspace.id).sort((a, b) => a.order - b.order);
  const contact = db.contacts.find((item) => item.id === deal.contactId);
  const conversation = db.conversations
    .filter((item) => item.workspaceId === workspace.id && (item.dealId === deal.id || item.contactId === deal.contactId))
    .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt))[0];
  const tasks = db.tasks.filter((item) => item.workspaceId === workspace.id && (item.dealId === deal.id || item.contactId === deal.contactId));
  const done = tasks.filter((item) => item.status === "DONE").length;
  const lastTouch = conversation?.lastMessageAt || deal.updatedAt;
  const recencyHours = hoursSince(lastTouch);
  const stageIndex = Math.max(0, stages.findIndex((item) => item.id === deal.stageId));
  const stageScore = stages.length <= 1 ? 20 : Math.round((stageIndex / (stages.length - 1)) * 30);
  const recencyScore = recencyHours < 6 ? 30 : recencyHours < 24 ? 22 : recencyHours < 72 ? 12 : 4;
  const taskScore = tasks.length === 0 ? 10 : Math.round((done / tasks.length) * 15);
  const tone = sentiment(conversation?.lastPreview || "");
  const toneScore = tone > 0 ? 15 : tone < 0 ? 4 : 10;
  const amountScore = deal.amount > 0 ? 10 : 5;
  let score = Math.max(0, Math.min(100, stageScore + recencyScore + taskScore + toneScore + amountScore));
  if (stage?.kind === "WON") score = 100;
  if (stage?.kind === "LOST") score = 5;
  const staleHours = settingsOf(db, workspace.id).staleHours;
  const stale = stage?.kind === "OPEN" && recencyHours >= staleHours;
  const nextAction =
    stage?.kind === "WON"
      ? "Ask for a review and confirm delivery."
      : stale
        ? "This deal has gone quiet. Send a short follow-up today."
        : recencyHours > 12
          ? "Reply while the conversation is still warm."
          : tone < 0
            ? "Address the concern, then offer a clear next step."
            : "Move the deal forward with a booking or quote.";
  return {
    dealId: deal.id,
    title: deal.title,
    contactId: deal.contactId,
    contactName: contact?.name ?? "Unknown contact",
    amount: deal.amount,
    stageName: stage?.name ?? "",
    score,
    stale,
    recencyHours: Math.round(recencyHours),
    nextAction,
    lastPreview: conversation?.lastPreview ?? "",
  };
}

export async function coachDesk(workspaceId: string) {
  return viewDb((db) => {
    const workspace = db.workspaces.find((item) => item.id === workspaceId);
    if (!workspace) throw new HttpError(404, "Workspace not found");
    const enabled = PLANS[workspace.planTier].features.dealCoach;
    const settings = settingsOf(db, workspaceId);
    const deals = db.deals.filter((deal) => deal.workspaceId === workspaceId);
    const scored = deals.map((deal) => scoreDeal(db, workspace, deal)).sort((a, b) => b.score - a.score);
    return {
      enabled,
      settings,
      openaiConfigured: openaiConfigured(),
      radar: enabled ? scored.filter((item) => item.stale).slice(0, 8) : [],
      deals: enabled ? scored : [],
    };
  });
}

export async function dealCoach(workspaceId: string, dealId: string, language: TemplateLanguage = "en") {
  const snapshot = await viewDb((db) => {
    const workspace = db.workspaces.find((item) => item.id === workspaceId);
    if (!workspace) throw new HttpError(404, "Workspace not found");
    assertFeature(workspace, "dealCoach", "AI Deal Coach is included from Business Growth upward. Upgrade on the Plans page.", "BUSINESS_GROWTH");
    const deal = db.deals.find((item) => item.id === dealId && item.workspaceId === workspaceId);
    if (!deal) throw new HttpError(404, "Deal not found");
    const contact = db.contacts.find((item) => item.id === deal.contactId);
    const scored = scoreDeal(db, workspace, deal);
    return { workspace, deal, contact, scored };
  });
  const draft = await draftMessage({
    language,
    tone: snapshot.scored.stale ? "reminder" : "warm",
    vars: {
      name: snapshot.contact?.name || "there",
      company: snapshot.contact?.company || "your team",
      deal: snapshot.deal.title,
      amount: String(snapshot.deal.amount),
      stage: snapshot.scored.stageName,
      workspace: snapshot.workspace.name,
      sender: "the team",
    },
    context: `Health ${snapshot.scored.score}. ${snapshot.scored.nextAction}. Last message: ${snapshot.scored.lastPreview}`,
  });
  return { ...snapshot.scored, draft: draft.message, draftSource: draft.source, currency: snapshot.workspace.currency };
}

export async function saveCoachSettings(workspaceId: string, staleHours: number) {
  return updateDb((db) => {
    const workspace = db.workspaces.find((item) => item.id === workspaceId);
    if (!workspace) throw new HttpError(404, "Workspace not found");
    assertFeature(workspace, "dealCoach", "AI Deal Coach is included from Business Growth upward. Upgrade on the Plans page.", "BUSINESS_GROWTH");
    let settings = db.coachSettings.find((item) => item.workspaceId === workspaceId);
    if (!settings) {
      settings = { id: workspaceId, workspaceId, staleHours: 24, updatedAt: nowIso() };
      db.coachSettings.push(settings);
    }
    settings.staleHours = Math.min(168, Math.max(1, Math.round(staleHours)));
    settings.updatedAt = nowIso();
    return settings;
  });
}

export async function getDealDetail(workspaceId: string, dealId: string) {
  return viewDb((db) => {
    const workspace = db.workspaces.find((item) => item.id === workspaceId);
    if (!workspace) throw new HttpError(404, "Workspace not found");
    const deal = db.deals.find((item) => item.id === dealId && item.workspaceId === workspaceId);
    if (!deal) throw new HttpError(404, "Deal not found");
    const contact = db.contacts.find((item) => item.id === deal.contactId);
    const stage = db.stages.find((item) => item.id === deal.stageId);
    return {
      deal: {
        ...deal,
        contactName: contact?.name ?? "",
        contactPhone: contact?.phone ?? "",
        contactEmail: contact?.email ?? "",
        stageName: stage?.name ?? "",
        stageKind: stage?.kind ?? "OPEN",
      },
      quotes: db.quotes.filter((quote) => quote.workspaceId === workspaceId && quote.dealId === dealId),
      coachEnabled: PLANS[workspace.planTier].features.dealCoach,
      quotesEnabled: PLANS[workspace.planTier].features.quotes,
      score: PLANS[workspace.planTier].features.dealCoach ? scoreDeal(db, workspace, deal) : null,
      stages: db.stages.filter((item) => item.workspaceId === workspaceId).sort((a, b) => a.order - b.order),
      currency: workspace.currency,
    };
  });
}
