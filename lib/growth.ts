import { HttpError } from "./errors";
import { newId, nowIso } from "./ids";
import { can } from "./permissions";
import { PLANS } from "./plans";
import { openSecret, sealSecret, secretIsSet } from "./secrets";
import { updateDb, viewDb } from "./store";
import type { PlanFeatures } from "./plans";
import type { Database, GrowthSettings, Role } from "./types";

function requireWorkspace(db: Database, workspaceId: string) {
  const workspace = db.workspaces.find((item) => item.id === workspaceId);
  if (!workspace) throw new HttpError(404, "Workspace not found");
  return workspace;
}

function blank(workspaceId: string): GrowthSettings {
  return {
    id: workspaceId,
    workspaceId,
    metaPixelId: "",
    metaAccessToken: "",
    googleCustomerId: "",
    googleConversionAction: "",
    googleAccessToken: "",
    reviewUrl: "",
    reviewMessage: "Thank you for working with us. A short Google review helps a lot: {{url}}",
    missedCallText: "Sorry we missed your call. Reply here and we will get back to you shortly.",
    voiceNumber: "",
    whiteLabelName: "",
    whiteLabelHidePoweredBy: false,
    updatedAt: nowIso(),
  };
}

function ensure(db: Database, workspaceId: string) {
  let settings = db.growthSettings.find((item) => item.workspaceId === workspaceId);
  if (!settings) {
    settings = blank(workspaceId);
    db.growthSettings.push(settings);
  }
  return settings;
}

function publicSettings(settings: GrowthSettings) {
  return {
    ...settings,
    metaAccessToken: secretIsSet(settings.metaAccessToken) ? "••••" : "",
    googleAccessToken: secretIsSet(settings.googleAccessToken) ? "••••" : "",
    metaAccessTokenSet: secretIsSet(settings.metaAccessToken),
    googleAccessTokenSet: secretIsSet(settings.googleAccessToken),
  };
}

function assertFeature(features: PlanFeatures, key: keyof PlanFeatures, message: string) {
  if (features[key]) return;
  throw new HttpError(403, message);
}

export async function growthDesk(workspaceId: string) {
  return viewDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    const settings = db.growthSettings.find((item) => item.workspaceId === workspaceId) ?? blank(workspaceId);
    const features = PLANS[workspace.planTier].features;
    return {
      planName: PLANS[workspace.planTier].name,
      features: {
        adsAttribution: features.adsAttribution,
        reviews: features.reviews,
        notetaker: features.notetaker,
        voiceReceptionist: features.voiceReceptionist,
        whiteLabel: features.whiteLabel,
      },
      settings: publicSettings(settings),
      adEvents: db.adEvents.filter((item) => item.workspaceId === workspaceId).slice(-20).reverse(),
      callLogs: db.callLogs.filter((item) => item.workspaceId === workspaceId).slice(-20).reverse(),
      meetingNotes: db.meetingNotes.filter((item) => item.workspaceId === workspaceId).slice(-20).reverse(),
      reviewRequests: db.reviewRequests.filter((item) => item.workspaceId === workspaceId).slice(-20).reverse(),
      contacts: db.contacts.filter((item) => item.workspaceId === workspaceId).map((item) => ({ id: item.id, name: item.name, phone: item.phone })),
    };
  });
}

export async function saveGrowthSettings(workspaceId: string, role: Role, patch: Record<string, unknown>) {
  if (!can(role, "workspace")) throw new HttpError(403, "Only an admin can edit growth settings");
  return updateDb((db) => {
    requireWorkspace(db, workspaceId);
    const settings = ensure(db, workspaceId);
    const text = (key: keyof GrowthSettings, max: number) => {
      if (typeof patch[key] === "string") (settings[key] as string) = String(patch[key]).slice(0, max);
    };
    text("metaPixelId", 80);
    text("googleCustomerId", 80);
    text("googleConversionAction", 120);
    text("reviewUrl", 400);
    text("reviewMessage", 400);
    text("missedCallText", 400);
    text("voiceNumber", 40);
    text("whiteLabelName", 80);
    if (typeof patch.metaAccessToken === "string" && patch.metaAccessToken && !patch.metaAccessToken.includes("•")) {
      settings.metaAccessToken = sealSecret(patch.metaAccessToken.slice(0, 800));
    }
    if (typeof patch.googleAccessToken === "string" && patch.googleAccessToken && !patch.googleAccessToken.includes("•")) {
      settings.googleAccessToken = sealSecret(patch.googleAccessToken.slice(0, 800));
    }
    if (typeof patch.whiteLabelHidePoweredBy === "boolean") settings.whiteLabelHidePoweredBy = patch.whiteLabelHidePoweredBy;
    settings.updatedAt = nowIso();
    return publicSettings(settings);
  });
}

export async function recordAdConversion(workspaceId: string, role: Role, input: { dealId: string; eventName: string }) {
  if (!can(role, "write")) throw new HttpError(403, "You cannot record conversions");
  return updateDb(async (db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertFeature(PLANS[workspace.planTier].features, "adsAttribution", "Ads attribution is included from Industrial Pro upward.");
    const deal = db.deals.find((item) => item.id === input.dealId && item.workspaceId === workspaceId);
    if (!deal) throw new HttpError(404, "Deal not found");
    const settings = ensure(db, workspaceId);
    const stamp = nowIso();
    const events = [];
    const metaReady = Boolean(settings.metaPixelId && openSecret(settings.metaAccessToken));
    const googleReady = Boolean(settings.googleCustomerId && settings.googleConversionAction && openSecret(settings.googleAccessToken));
    if (metaReady) {
      let status: "sent" | "failed" = "failed";
      let detail = "";
      try {
        const response = await fetch(`https://graph.facebook.com/v21.0/${settings.metaPixelId}/events?access_token=${encodeURIComponent(openSecret(settings.metaAccessToken))}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            data: [{ event_name: input.eventName || "Purchase", event_time: Math.floor(Date.now() / 1000), action_source: "system_generated", custom_data: { value: deal.amount, currency: workspace.currency } }],
          }),
        });
        status = response.ok ? "sent" : "failed";
        detail = response.ok ? "Sent to Meta Conversions API" : "Meta rejected the event";
      } catch {
        detail = "Meta Conversions API could not be reached";
      }
      const row = { id: newId(), workspaceId, provider: "meta" as const, eventName: input.eventName || "Purchase", contactId: deal.contactId, dealId: deal.id, value: deal.amount, currency: workspace.currency, status, detail, createdAt: stamp };
      db.adEvents.push(row);
      events.push(row);
    } else {
      const row = { id: newId(), workspaceId, provider: "meta" as const, eventName: input.eventName || "Purchase", contactId: deal.contactId, dealId: deal.id, value: deal.amount, currency: workspace.currency, status: "not_connected" as const, detail: "Add a Meta pixel ID and access token to send this conversion.", createdAt: stamp };
      db.adEvents.push(row);
      events.push(row);
    }
    if (googleReady) {
      const row = { id: newId(), workspaceId, provider: "google" as const, eventName: settings.googleConversionAction, contactId: deal.contactId, dealId: deal.id, value: deal.amount, currency: workspace.currency, status: "queued" as const, detail: "Google offline conversion is queued with the saved customer ID. Upload runs when Google Ads credentials are connected.", createdAt: stamp };
      db.adEvents.push(row);
      events.push(row);
    } else {
      const row = { id: newId(), workspaceId, provider: "google" as const, eventName: input.eventName || "Purchase", contactId: deal.contactId, dealId: deal.id, value: deal.amount, currency: workspace.currency, status: "not_connected" as const, detail: "Add a Google Ads customer ID, conversion action, and access token to attribute this deal.", createdAt: stamp };
      db.adEvents.push(row);
      events.push(row);
    }
    return { events };
  });
}

export async function logMissedCall(workspaceId: string, role: Role, input: { fromNumber: string; contactId: string | null }) {
  if (!can(role, "write")) throw new HttpError(403, "You cannot log calls");
  return updateDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertFeature(PLANS[workspace.planTier].features, "voiceReceptionist", "The AI voice receptionist is included from Industrial Enterprise upward.");
    const settings = ensure(db, workspaceId);
    const row = {
      id: newId(),
      workspaceId,
      contactId: input.contactId,
      fromNumber: input.fromNumber.slice(0, 40),
      status: "texted" as const,
      note: settings.missedCallText,
      createdAt: nowIso(),
    };
    db.callLogs.push(row);
    return row;
  });
}

export async function requestReview(workspaceId: string, role: Role, contactId: string) {
  if (!can(role, "write")) throw new HttpError(403, "You cannot send review requests");
  return updateDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertFeature(PLANS[workspace.planTier].features, "reviews", "The Google reviews engine is included from Business Scale upward.");
    const contact = db.contacts.find((item) => item.id === contactId && item.workspaceId === workspaceId);
    if (!contact) throw new HttpError(404, "Contact not found");
    const settings = ensure(db, workspaceId);
    const body = settings.reviewMessage.replaceAll("{{url}}", settings.reviewUrl || "(add your Google review link)");
    const row = {
      id: newId(),
      workspaceId,
      contactId,
      status: settings.reviewUrl ? ("queued" as const) : ("not_connected" as const),
      body,
      createdAt: nowIso(),
    };
    db.reviewRequests.push(row);
    return row;
  });
}

export async function saveMeetingNote(workspaceId: string, role: Role, input: { title: string; transcript: string; contactId: string | null }) {
  if (!can(role, "write")) throw new HttpError(403, "You cannot save notes");
  const transcript = input.transcript.trim();
  if (!transcript) throw new HttpError(400, "Paste a call or meeting transcript");
  return updateDb((db) => {
    const workspace = requireWorkspace(db, workspaceId);
    assertFeature(PLANS[workspace.planTier].features, "notetaker", "The AI call and meeting notetaker is included from Industrial Pro upward.");
    const sentences = transcript.split(/(?<=[.!?])\s+/).filter(Boolean);
    const summary = sentences.slice(0, 3).join(" ") || transcript.slice(0, 280);
    const actionItems = sentences.filter((line) => /will|follow|send|call|next/i.test(line)).slice(0, 5).join("\n") || "No action items detected.";
    const row = {
      id: newId(),
      workspaceId,
      contactId: input.contactId,
      title: input.title.slice(0, 120) || "Meeting note",
      transcript: transcript.slice(0, 8000),
      summary,
      actionItems,
      createdAt: nowIso(),
    };
    db.meetingNotes.push(row);
    return row;
  });
}

export async function whiteLabelForWorkspace(workspaceId: string) {
  return viewDb((db) => {
    const workspace = db.workspaces.find((item) => item.id === workspaceId);
    if (!workspace || !PLANS[workspace.planTier].features.whiteLabel) return { name: "", hidePoweredBy: false };
    const settings = db.growthSettings.find((item) => item.workspaceId === workspaceId);
    return { name: settings?.whiteLabelName || "", hidePoweredBy: Boolean(settings?.whiteLabelHidePoweredBy) };
  });
}
