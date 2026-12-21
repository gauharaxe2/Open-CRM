"use client";

import Link from "next/link";
import { useSession } from "@/components/session";
import { Badge, Card, PageHeader } from "@/components/ui";

const TIERS = [
  {
    name: "Starter",
    fit: "A small desk putting its first pipeline in order.",
  },
  {
    name: "Growth",
    fit: "A growing team that needs more agents and more follow-up.",
  },
  {
    name: "Enterprise",
    fit: "A group that wants several brands or cities under one account.",
  },
];

export default function PlansPage() {
  const { workspace } = useSession();
  if (!workspace) return null;

  return (
    <div>
      <PageHeader
        eyebrow="Billing later"
        title="Plans"
        description="Pricing is not connected. Every workspace can use the full product while the three packages are prepared."
        actions={
          <Link href="/settings" className="text-sm font-semibold text-[#ff4d57]">
            Back to settings
          </Link>
        }
      />
      <p className="mb-4 text-sm text-[var(--muted)]">
        This workspace is marked {workspace.planTier.toLowerCase()} and {workspace.planStatus.toLowerCase()}. The label does not lock any feature.
      </p>
      <div className="grid gap-3 md:grid-cols-3">
        {TIERS.map((tier) => (
          <Card key={tier.name}>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-[var(--ink)]">{tier.name}</h2>
              <Badge tone="gold">Pricing coming soon</Badge>
            </div>
            <p className="mt-3 text-sm text-[var(--muted)]">{tier.fit}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}
