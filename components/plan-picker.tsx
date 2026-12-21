"use client";

import { useState } from "react";
import { Badge, Button } from "@/components/ui";
import { PLAN_CATEGORY_META, PLANS, formatLimit, plansInCategory } from "@/lib/plans";
import { PLAN_CATEGORIES, type PlanCategory, type PlanTier } from "@/lib/types";

export function PlanPicker({
  value,
  onChange,
  currentTier,
  pendingTier,
  onChoose,
  chooseDisabled,
}: {
  value?: PlanTier;
  onChange?: (tier: PlanTier) => void;
  currentTier?: PlanTier;
  pendingTier?: PlanTier | null;
  onChoose?: (tier: PlanTier) => void;
  chooseDisabled?: boolean;
}) {
  const initial = value ? PLANS[value].category : currentTier ? PLANS[currentTier].category : "PERSONAL";
  const [category, setCategory] = useState<PlanCategory>(initial);
  const tiers = plansInCategory(category);

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {PLAN_CATEGORIES.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setCategory(item)}
            className={`rounded-full px-3 py-1.5 text-sm font-semibold ${category === item ? "bg-[#e11d2e] text-white" : "bg-[var(--raised)] text-[var(--ink)]"}`}
          >
            {PLAN_CATEGORY_META[item].label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-sm text-[var(--muted)]">{PLAN_CATEGORY_META[category].blurb}</p>
      <div className="mt-4 grid gap-3 md:grid-cols-3">
        {tiers.map((tier) => {
          const plan = PLANS[tier];
          const selected = value === tier;
          const current = currentTier === tier && !pendingTier;
          const pending = pendingTier === tier;
          return (
            <article
              key={tier}
              className={`rounded-2xl border p-4 ${selected || plan.recommended ? "border-[#e11d2e] bg-[var(--accent-soft)]" : "border-[var(--line)] bg-[var(--card)]"}`}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-[var(--ink)]">{plan.name}</h3>
                {plan.recommended ? <Badge tone="gold">Recommended</Badge> : null}
                {current ? <Badge tone="gold">Current</Badge> : null}
                {pending ? <Badge tone="sky">Pending</Badge> : null}
              </div>
              <p className="mt-2 text-2xl font-semibold text-[var(--ink)]">
                ${plan.priceUsd}
                <span className="text-sm font-medium text-[var(--muted)]">/month</span>
              </p>
              <p className="mt-2 text-sm text-[var(--muted)]">{plan.fit}</p>
              <ul className="mt-3 space-y-1 text-sm text-[var(--muted)]">
                <li>{formatLimit(plan.limits.seats)} {plan.limits.seats === 1 ? "seat" : "seats"}</li>
                <li>{formatLimit(plan.limits.contacts)} contacts</li>
                <li>{formatLimit(plan.limits.activeDeals)} active deals</li>
                <li>{formatLimit(plan.limits.customFields)} custom fields</li>
                <li>{formatLimit(plan.limits.whatsappTemplates)} WhatsApp templates</li>
              </ul>
              <ul className="mt-3 space-y-1 text-sm text-[var(--ink)]">
                {plan.matrix.map((item) => (
                  <li key={item.label}>
                    {item.label}
                    {item.status === "rolling" ? <span className="text-[var(--muted)]"> — Included, rolling out</span> : null}
                  </li>
                ))}
              </ul>
              {onChange ? (
                <Button className="mt-4" variant={selected ? "primary" : "ghost"} onClick={() => onChange(tier)}>
                  {selected ? "Selected" : "Choose"}
                </Button>
              ) : null}
              {onChoose && !current ? (
                <Button className="mt-4" disabled={chooseDisabled} onClick={() => onChoose(tier)}>
                  {currentTier && PLANS[tier].priceUsd > PLANS[currentTier].priceUsd ? "Upgrade" : "Switch plan"}
                </Button>
              ) : null}
            </article>
          );
        })}
      </div>
    </div>
  );
}
