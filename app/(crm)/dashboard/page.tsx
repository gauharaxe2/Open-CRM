"use client";

import Link from "next/link";
import { hourInZone, money } from "@/lib/format";
import { PLANS } from "@/lib/plans";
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
  radar?: { dealId: string; title: string; contactName: string; score: number; nextAction: string }[];
  trend?: { day: string; deals: number; value: number }[];
  coachEnabled?: boolean;
};

function PipelineGraph({
  stages,
  currency,
}: {
  stages: DashboardData["stages"];
  currency: Currency;
}) {
  const max = Math.max(...stages.map((stage) => stage.value), 1);
  const width = 640;
  const height = 200;
  const pad = { top: 16, right: 12, bottom: 16, left: 12 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const slot = stages.length ? innerW / stages.length : innerW;
  const barW = Math.min(48, slot * 0.62);

  return (
    <>
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="Pipeline value by stage">
      {stages.map((stage, index) => {
        const barH = stage.value === 0 ? 2 : Math.max(6, (stage.value / max) * innerH);
        const x = pad.left + slot * index + (slot - barW) / 2;
        const y = pad.top + innerH - barH;
        return (
          <g key={stage.id}>
            <rect x={x} y={y} width={barW} height={barH} rx="6" fill={stage.color || "#e11d2e"}>
              <title>
                {stage.name}: {stage.count} {stage.count === 1 ? "deal" : "deals"}, {money(stage.value, currency)}
              </title>
            </rect>
          </g>
        );
      })}
    </svg>
    <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs sm:grid-cols-3">
      {stages.map((stage) => (
        <li key={stage.id} className="flex items-center justify-between gap-2">
          <span className="truncate text-[var(--muted)]">{stage.name}</span>
          <span className="tabular-nums font-semibold">{stage.count}</span>
        </li>
      ))}
    </ul>
    </>
  );
}

function TrendGraph({ points, currency }: { points: { day: string; deals: number; value: number }[]; currency: Currency }) {
  const max = Math.max(...points.map((point) => point.deals), 1);
  const width = 640;
  const height = 200;
  const pad = { top: 16, right: 12, bottom: 16, left: 12 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const step = points.length > 1 ? innerW / (points.length - 1) : innerW;
  const coords = points.map((point, index) => {
    const x = pad.left + step * index;
    const y = pad.top + innerH - (point.deals / max) * innerH;
    return { ...point, x, y };
  });
  const line = coords.map((point) => `${point.x},${point.y}`).join(" ");

  return (
    <>
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label="Deals opened in the last 14 days">
      <polyline fill="none" stroke="#e11d2e" strokeWidth="3" points={line} />
      {coords.map((point) => (
        <g key={point.day}>
          <circle cx={point.x} cy={point.y} r="4" fill="#e11d2e">
            <title>
              {point.day}: {point.deals} {point.deals === 1 ? "deal" : "deals"}, {money(point.value, currency)}
            </title>
          </circle>
        </g>
      ))}
    </svg>
    <div className="mt-2 flex justify-between text-xs text-[var(--muted)]">
      <span>{points[0]?.day ?? ""}</span>
      <span>{points[points.length - 1]?.day ?? ""}</span>
    </div>
    </>
  );
}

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
        description={`${workspace.name} · ${workspace.currency} · ${PLANS[workspace.planTier].name}.`}
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {cards.map((card) => (
          <Card key={card.label}>
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">{card.label}</p>
            <p className="mt-2 text-xl font-semibold tabular-nums text-[var(--ink)]">{card.value}</p>
            <p className="mt-1 text-xs text-[var(--muted)]">{card.note}</p>
          </Card>
        ))}
      </div>
      {data.coachEnabled ? (
        <Card className="mt-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Stale-lead radar</h2>
            <Link href="/pipeline" className="text-sm font-semibold text-[#ff4d57]">
              Open pipeline
            </Link>
          </div>
          {data.radar && data.radar.length > 0 ? (
            <ul className="space-y-2">
              {data.radar.map((item) => (
                <li key={item.dealId} className="flex items-center justify-between gap-3 text-sm">
                  <Link href={`/deals/${item.dealId}`} className="font-semibold">
                    {item.title}
                  </Link>
                  <span className="text-[var(--muted)]">
                    {item.contactName} · {item.score}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-[var(--muted)]">No quiet deals right now.</p>
          )}
        </Card>
      ) : null}
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="font-semibold text-[var(--ink)]">Pipeline graph</h2>
            <Link href="/pipeline" className="text-sm font-semibold text-[#ff4d57]">
              Open board
            </Link>
          </div>
          <p className="mb-2 text-xs text-[var(--muted)]">Deal value in each stage. The list under the chart is the deal count.</p>
          {data.stages.length ? <PipelineGraph stages={data.stages} currency={data.currency} /> : <p className="text-sm text-[var(--muted)]">No stages yet.</p>}
        </Card>
        <Card>
          <h2 className="font-semibold text-[var(--ink)]">Deals opened</h2>
          <p className="mb-2 text-xs text-[var(--muted)]">New deals over the last 14 days.</p>
          <TrendGraph points={data.trend ?? []} currency={data.currency} />
        </Card>
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold text-[var(--ink)]">Pipeline</h2>
            <Link href="/pipeline" className="text-sm font-semibold text-[#ff4d57]">
              Open board
            </Link>
          </div>
          <div className="space-y-3">
            {data.stages.map((stage) => (
              <div key={stage.id}>
                <div className="mb-1 flex items-center justify-between text-sm">
                  <span className="font-medium">{stage.name}</span>
                  <span className="tabular-nums text-[var(--muted)]">
                    {stage.count} · {money(stage.value, data.currency)}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-[var(--paper)]">
                  <div className="h-2 rounded-full" style={{ width: `${Math.max(4, (stage.value / max) * 100)}%`, background: stage.color }} />
                </div>
              </div>
            ))}
          </div>
        </Card>
        <Card className="lg:col-span-2">
          <h2 className="font-semibold text-[var(--ink)]">Recent activity</h2>
          <ul className="mt-3 space-y-3">
            {data.activity.map((item) => (
              <li key={item.id} className="border-l-2 border-[#e11d2e] pl-3">
                <p className="text-sm">{item.message}</p>
                <p className="text-xs text-[var(--muted)]">{ago(item.createdAt)}</p>
              </li>
            ))}
          </ul>
          {data.dueToday.length > 0 ? (
            <div className="mt-5 border-t border-[var(--line)] pt-4">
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
