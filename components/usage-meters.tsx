import { PLANS, formatLimit, isUnlimited, type PlanLimits } from "@/lib/plans";
import type { PlanTier } from "@/lib/types";

export type UsageMeter = {
  resource: keyof PlanLimits;
  label: string;
  used: number;
  limit: number;
};

export function UsageMeters({ meters }: { meters: UsageMeter[] }) {
  return (
    <ul className="space-y-3">
      {meters.map((meter) => {
        const unlimited = isUnlimited(meter.limit);
        const pct = unlimited || meter.limit === 0 ? 0 : Math.min(100, Math.round((meter.used / meter.limit) * 100));
        const hot = pct >= 90;
        return (
          <li key={meter.resource}>
            <div className="mb-1 flex items-center justify-between gap-3 text-sm">
              <span className="capitalize text-[var(--ink)]">{meter.label}</span>
              <span className="tabular-nums text-[var(--muted)]">
                {meter.used.toLocaleString()} / {formatLimit(meter.limit)}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[var(--raised)]">
              <div className={`h-full ${hot ? "bg-[#e11d2e]" : "bg-[#ff4d57]"}`} style={{ width: `${unlimited ? 8 : pct}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function PlanLimitList({ tier }: { tier: PlanTier }) {
  const limits = PLANS[tier].limits;
  const rows = [
    [limits.seats === 1 ? "Team seat" : "Team seats", limits.seats],
    [limits.contacts === 1 ? "Contact" : "Contacts", limits.contacts],
    [limits.activeDeals === 1 ? "Active deal" : "Active deals", limits.activeDeals],
    [limits.customFields === 1 ? "Custom field" : "Custom fields", limits.customFields],
    [limits.whatsappTemplates === 1 ? "WhatsApp template" : "WhatsApp templates", limits.whatsappTemplates],
  ] as const;
  return (
    <ul className="mt-3 space-y-1 text-sm text-[var(--muted)]">
      {rows.map(([label, value]) => (
        <li key={label}>
          {label}: {formatLimit(value)}
        </li>
      ))}
    </ul>
  );
}
