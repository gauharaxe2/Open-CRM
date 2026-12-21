import { HttpError } from "./errors";
import { PLANS, limitLabel, nextPaidTier, type PlanLimits } from "./plans";
import type { Database, PlanTier, Workspace } from "./types";

export type UsageSnapshot = {
  seats: number;
  contacts: number;
  activeDeals: number;
  customFields: number;
  whatsappTemplates: number;
};

export function workspaceUsage(db: Database, workspaceId: string): UsageSnapshot {
  const openStageIds = new Set(
    db.stages.filter((stage) => stage.workspaceId === workspaceId && stage.kind === "OPEN").map((stage) => stage.id),
  );
  const members = db.memberships.filter((member) => member.workspaceId === workspaceId).length;
  const pendingInvites = db.invites.filter(
    (invite) => invite.workspaceId === workspaceId && !invite.acceptedAt && invite.expiresAt >= new Date().toISOString(),
  ).length;
  return {
    seats: members + pendingInvites,
    contacts: db.contacts.filter((contact) => contact.workspaceId === workspaceId).length,
    activeDeals: db.deals.filter((deal) => deal.workspaceId === workspaceId && openStageIds.has(deal.stageId)).length,
    customFields: db.fields.filter((field) => field.workspaceId === workspaceId).length,
    whatsappTemplates: db.templates.filter((template) => template.workspaceId === workspaceId).length,
  };
}

export function usageAgainstPlan(usage: UsageSnapshot, tier: PlanTier) {
  const limits = PLANS[tier].limits;
  return (Object.keys(limits) as (keyof PlanLimits)[]).map((resource) => ({
    resource,
    label: limitLabel(resource),
    used: usage[resource],
    limit: limits[resource],
  }));
}

export function assertPlanLimit(
  db: Database,
  workspace: Workspace,
  resource: keyof PlanLimits,
  extra = 1,
) {
  const usage = workspaceUsage(db, workspace.id);
  const limit = PLANS[workspace.planTier].limits[resource];
  if (usage[resource] + extra <= limit) return;
  const upgradeTo = nextPaidTier(workspace.planTier);
  const label = limitLabel(resource);
  const upgrade = upgradeTo
    ? ` Upgrade to ${PLANS[upgradeTo].name} ($${PLANS[upgradeTo].priceUsd}/month) on the Plans page to add more.`
    : " Remove unused records or contact the platform admin if you need a higher cap.";
  throw new HttpError(
    403,
    `This workspace has reached the ${PLANS[workspace.planTier].name} limit of ${limit} ${label}.${upgrade}`,
    {
      code: "PLAN_LIMIT",
      resource,
      usage: usage[resource],
      limit,
      planTier: workspace.planTier,
      upgradeTo,
      upgradePath: "/settings/plans",
    },
  );
}

export function assertFitsPlan(db: Database, workspace: Workspace, nextTier: PlanTier) {
  const usage = workspaceUsage(db, workspace.id);
  const limits = PLANS[nextTier].limits;
  const overflow = (Object.keys(limits) as (keyof PlanLimits)[]).filter((resource) => usage[resource] > limits[resource]);
  if (overflow.length === 0) return;
  const detail = overflow
    .map((resource) => `${usage[resource]} ${limitLabel(resource)} (limit ${limits[resource]})`)
    .join(", ");
  throw new HttpError(
    403,
    `This workspace cannot move to ${PLANS[nextTier].name} yet. Current usage is above that plan: ${detail}. Reduce usage or choose a higher plan.`,
    {
      code: "PLAN_LIMIT",
      resource: overflow[0],
      planTier: nextTier,
      upgradeTo: workspace.planTier,
      upgradePath: "/settings/plans",
    },
  );
}
