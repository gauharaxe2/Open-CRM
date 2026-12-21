import { HttpError } from "./errors";
import { PLANS, planAllowsChannel } from "./plans";
import type { PlanFeatures } from "./plans";
import type { InboxChannel, PlanTier, Workspace } from "./types";

export function monthKey(now = new Date()) {
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

function upgradeFor(predicate: (tier: PlanTier) => boolean) {
  return (Object.keys(PLANS) as PlanTier[]).find(predicate) ?? null;
}

export function assertChannelAllowed(workspace: Workspace, channel: InboxChannel) {
  if (planAllowsChannel(workspace.planTier, channel)) return;
  const upgradeTo = upgradeFor((tier) => planAllowsChannel(tier, channel));
  const upgrade = upgradeTo
    ? ` Upgrade to ${PLANS[upgradeTo].name} ($${PLANS[upgradeTo].priceUsd}/month) on the Plans page.`
    : "";
  throw new HttpError(
    403,
    `${channelLabel(channel)} is included from Business Core upward.${upgrade}`,
    { code: "PLAN_FEATURE", feature: channel, planTier: workspace.planTier, upgradeTo, upgradePath: "/settings/plans" },
  );
}

export function assertAiAgentAllowed(workspace: Workspace) {
  if (PLANS[workspace.planTier].features.aiAgent) return;
  throw new HttpError(
    403,
    "The 24/7 AI sales agent is included from Personal Pro upward. Upgrade on the Plans page.",
    { code: "PLAN_FEATURE", feature: "aiAgent", planTier: workspace.planTier, upgradeTo: "PERSONAL_PRO", upgradePath: "/settings/plans" },
  );
}

export function assertVoiceNotesAllowed(workspace: Workspace) {
  if (PLANS[workspace.planTier].features.voiceNotes) return;
  throw new HttpError(
    403,
    "WhatsApp voice-note transcription is included from Business Scale upward. Upgrade on the Plans page.",
    { code: "PLAN_FEATURE", feature: "voiceNotes", planTier: workspace.planTier, upgradeTo: "BUSINESS_SCALE", upgradePath: "/settings/plans" },
  );
}

export function channelLabel(channel: InboxChannel) {
  if (channel === "whatsapp") return "WhatsApp";
  if (channel === "instagram") return "Instagram";
  if (channel === "messenger") return "Facebook Messenger";
  if (channel === "email") return "Email";
  return "Website chat";
}

export function assertFeature(
  workspace: Workspace,
  feature: keyof PlanFeatures,
  message: string,
  upgradeTo: Workspace["planTier"],
) {
  if (PLANS[workspace.planTier].features[feature]) return;
  throw new HttpError(403, message, {
    code: "PLAN_FEATURE",
    feature,
    planTier: workspace.planTier,
    upgradeTo,
    upgradePath: "/settings/plans",
  });
}

export function openaiConfigured() {
  return Boolean(process.env.OPENAI_API_KEY?.trim());
}

export function whatsappEnvConfigured() {
  return Boolean(process.env.WHATSAPP_ACCESS_TOKEN?.trim() && process.env.WHATSAPP_PHONE_NUMBER_ID?.trim());
}
