import { logActivity } from "./activity";
import { newId, nowIso } from "./ids";
import { slugify } from "./slug";
import { INDUSTRIES } from "./templates";
import { trialEndsAt } from "./plans";
import type { Currency, Database, IndustryTemplate, PlanStatus, PlanTier, Stage, Workspace } from "./types";

const PALETTE = ["#64748b", "#0284c7", "#d97706", "#7c3aed", "#059669", "#e11d48", "#0f766e", "#b45309"];

export function uniqueSlug(db: Database, name: string, preferred?: string) {
  const base = slugify(preferred || name) || "workspace";
  let slug = base;
  let n = 2;
  while (db.workspaces.some((workspace) => workspace.slug === slug)) {
    slug = `${base}-${n}`;
    n += 1;
  }
  return slug;
}

export function provisionWorkspace(
  db: Database,
  input: {
    name: string;
    slug?: string;
    industry: IndustryTemplate;
    currency: Currency;
    timezone: string;
    ownerId: string;
    planTier: PlanTier;
    planStatus: PlanStatus;
  },
) {
  const pack = INDUSTRIES[input.industry];
  const createdAt = nowIso();
  const workspace: Workspace = {
    id: newId(),
    slug: uniqueSlug(db, input.name, input.slug),
    name: input.name,
    industryTemplate: input.industry,
    currency: input.currency,
    timezone: input.timezone,
    planTier: input.planTier,
    planStatus: input.planStatus,
    trialEndsAt: trialEndsAt(createdAt),
    paymentMethod: null,
    paidUntil: null,
    safepayReference: null,
    safepaySubscriptionId: null,
    subscriptionStatus: null,
    cancelAtPeriodEnd: false,
    cancelledAt: null,
    pendingPlanTier: null,
    createdAt,
  };
  db.workspaces.push(workspace);
  db.memberships.push({
    id: newId(),
    workspaceId: workspace.id,
    userId: input.ownerId,
    role: "OWNER",
    createdAt,
  });
  const stages: Stage[] = pack.stages.map((stage, order) => {
    const row: Stage = {
      id: newId(),
      workspaceId: workspace.id,
      name: stage.name,
      kind: stage.kind,
      color: stage.color,
      order,
    };
    db.stages.push(row);
    return row;
  });
  pack.fields.forEach((field, order) => {
    db.fields.push({
      id: newId(),
      workspaceId: workspace.id,
      key: field.key,
      label: field.label,
      type: field.type,
      order,
    });
  });
  pack.templates.forEach((template) => {
    db.templates.push({
      id: newId(),
      workspaceId: workspace.id,
      name: template.name,
      body: template.body,
      language: template.language,
      metaName: "",
      metaLanguage: template.language === "ur" ? "ur" : "en",
      metaStatus: "LOCAL",
      category: "UTILITY",
      createdAt,
    });
  });
  logActivity(db, workspace.id, `Workspace opened with the ${pack.label} template.`);
  return { workspace, stages };
}

export function nextColor(db: Database, workspaceId: string) {
  const count = db.stages.filter((stage) => stage.workspaceId === workspaceId).length;
  return PALETTE[count % PALETTE.length];
}
