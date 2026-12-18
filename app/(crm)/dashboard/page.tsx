"use client";

import Link from "next/link";
import { hourInZone, money } from "@/lib/format";
import type { Currency } from "@/lib/types";
import { useSession } from "@/components/session";
import { useLoad } from "@/components/use-load";
import { Badge, Card, ErrorNote, Loading, PageHeader } from "@/components/ui";

type DashboardData = {
  currency: Currency;
  timezone: string;
  kpis: { contacts: number; openPipeline: number; wonRevenue: number; tasksDueToday: number; conversionRate: number };
  stages: { id: string; name: string; kind: string; color: string; count: number; value: number }[];
  dueToday: { id: string; title: string; priority: string; dueAt: string; contactName: string }[];
  activity: { id: string; message: string; createdAt: string }[];
};

function ago(iso: string) {
  const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

export default function DashboardPage() {
  const session = useSession();
  const workspace = session.workspace!;
  const { data, error, loading } = useLoad<DashboardData>("/api/dashboard");
  const hour = hourInZone(workspace.timezone);
  const hello = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  if (loading) return <Loading label="Loading the desk" />;
  if (error || !data) return <ErrorNote message={error || "Could not load"} />;
  const max = Math.max(...data.stages.map((stage) => stage.value), 1);

  const cards = [
    { label: "Total contacts", value: String(data.kpis.contacts), note: "People in this workspace" },
    { label: "Open pipeline", value: money(data.kpis.openPipeline, data.currency), note: "Deals not yet won or lost" },
    { label: "Won revenue", value: money(data.kpis.wonRevenue, data.currency), note: "Sum of won stages" },
    { label: "Tasks due today", value: String(data.kpis.tasksDueToday), note: workspace.timezone },
    { label: "Conversion", value: `${data.kpis.conversionRate}%`, note: "Won deals divided by all deals" },
  ];

  return (
    <div>
      <PageHeader
        eyebrow={workspace.industryLabel}
        title={`${hello}, ${session.user.name.split(" ")[0]}`}
        description={`${workspace.name} · ${workspace.currency} · ${workspace.planTier.toLowerCase()} label, all features open.`}
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {cards.map((card) => (
          <Card key={card.label}>
            <p className="text-xs font-semibold uppercase tracking-wide text-[#5c6b7a]">{card.label}</p>
            <p className="mt-2 text-xl font-semibold tabular-nums text-[#0f172a]">{card.value}</p>
            <p className="mt-1 text-xs text-[#5c6b7a]">{card.note}</p>
          </Card>
        ))}
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold text-[#0f172a]">Pipeline</h2>
            <Link href="/pipeline" className="text-sm font-semibold text-[#9a7b22]">
              Open board
            </Link>
          </div>
          <div className="space-y-3">
            {data.stages.map((stage) => (
              <div key={stage.id}>
                <div className="mb-1 flex items-center justify-between text-sm">
                  <span className="font-medium">{stage.name}</span>
                  <span className="tabular-nums text-[#5c6b7a]">
                    {stage.count} · {money(stage.value, data.currency)}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[#f4f1ea]">
                  <div className="h-2 rounded-full" style={{ width: `${Math.max(4, (stage.value / max) * 100)}%`, background: stage.color }} />
                </div>
              </div>
            ))}
          </div>
        </Card>
        <Card className="lg:col-span-2">
          <h2 className="font-semibold text-[#0f172a]">Recent activity</h2>
          <ul className="mt-3 space-y-3">
            {data.activity.map((item) => (
              <li key={item.id} className="border-l-2 border-[#d4af37] pl-3">
                <p className="text-sm">{item.message}</p>
                <p className="text-xs text-[#5c6b7a]">{ago(item.createdAt)}</p>
              </li>
            ))}
          </ul>
          {data.dueToday.length > 0 ? (
            <div className="mt-5 border-t border-[#e6dfd2] pt-4">
              <h3 className="text-sm font-semibold">Due today</h3>
              <ul className="mt-2 space-y-2">
                {data.dueToday.map((task) => (
                  <li key={task.id} className="flex items-center justify-between gap-2 text-sm">
                    <span>{task.title}</span>
                    <Badge tone={task.priority === "HIGH" ? "rose" : "slate"}>{task.priority}</Badge>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </Card>
      </div>
    </div>
  );
}
