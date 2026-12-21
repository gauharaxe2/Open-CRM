import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { PLANS } from "@/lib/plans";
import { PLAN_TIERS } from "@/lib/types";
import { INDUSTRY_ORDER, INDUSTRIES } from "@/lib/templates";
import { PlanLimitList } from "@/components/usage-meters";

const features = [
  { title: "Separate workspaces", body: "Every business keeps its own contacts, pipeline, tasks, and team. One login never sees another workspace." },
  { title: "Industry templates", body: "Start from real estate, a clinic, an agency, retail, education, or a blank sales pipeline. Rename any of it later." },
  { title: "WhatsApp follow-up", body: "Fill a template, copy it, or open WhatsApp. Draft the same note in English, Urdu, or Roman Urdu." },
  { title: "CSV in and out", body: "Bring a spreadsheet of leads into the current workspace, and download the same workspace back out." },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[var(--paper)] text-[var(--ink)]">
      <header className="bg-black text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5">
        <div className="flex min-w-0 items-center gap-3">
          <BrandLogo size={96} />
          <div>
            <p className="whitespace-nowrap font-semibold leading-tight text-white">Open-CRM</p>
            <p className="text-[11px] leading-snug text-slate-400 sm:whitespace-nowrap sm:text-xs">by Axe&apos;s Era Enterprises</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <ThemeToggle tone="header" />
          <Link href="/login" className="hidden whitespace-nowrap rounded-xl px-3 py-2 text-sm font-semibold text-white sm:inline">
            Sign in
          </Link>
          <Link href="/signup" className="rounded-xl bg-[#e11d2e] px-3 py-2 text-sm font-semibold text-white hover:bg-[#ff3b45]">
            <span className="sm:hidden">Create</span>
            <span className="hidden sm:inline">Create a workspace</span>
          </Link>
        </div>
        </div>
      </header>
      <main>
        <section className="mx-auto grid max-w-6xl gap-10 px-4 pb-16 pt-8 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#ff4d57]">Pakistan and international desks</p>
            <h1 className="mt-3 max-w-xl text-4xl font-semibold tracking-tight text-[var(--ink)] sm:text-5xl">
              A CRM that starts from the way your industry already sells.
            </h1>
            <p className="mt-4 max-w-xl text-lg text-[var(--muted)]">
              Open-CRM keeps each business in its own workspace, with a pipeline, contacts, tasks, and WhatsApp follow-up ready on the first day. Every plan starts with 7 days free.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/login" className="rounded-xl bg-[#e11d2e] px-4 py-3 text-sm font-semibold text-white">
                Sign in
              </Link>
              <Link href="/signup" className="rounded-xl border border-[var(--line-strong)] bg-[var(--card)] px-4 py-3 text-sm font-semibold">
                Start a new workspace
              </Link>
            </div>
          </div>
          <div className="hero-grid rounded-3xl bg-[#050505] p-6 text-white shadow-xl" style={{ backgroundImage: "linear-gradient(to right, rgba(225,29,46,.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(225,29,46,.22) 1px, transparent 1px)", backgroundSize: "42px 42px" }}>
            <p className="text-xs uppercase tracking-[0.16em] text-[#e11d2e]">Workspaces</p>
            <div className="mt-4 rounded-2xl bg-white/10 p-4">
              <p className="font-semibold">One workspace per business</p>
              <p className="mt-1 text-sm text-slate-300">Pipeline, contacts, tasks, and team stay inside that workspace.</p>
            </div>
          </div>
        </section>
        <section className="mx-auto max-w-6xl px-4 pb-16">
          <h2 className="text-2xl font-semibold text-[var(--ink)]">Three workspace plans</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">Every workspace starts with a 7-day free trial.</p>
          <div className="mt-5 grid gap-3 md:grid-cols-3">
            {PLAN_TIERS.map((tier) => (
              <article key={tier} className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4">
                <h3 className="font-semibold text-[var(--ink)]">{PLANS[tier].name}</h3>
                <p className="mt-2 text-2xl font-semibold text-[var(--ink)]">
                  ${PLANS[tier].priceUsd}
                  <span className="text-sm font-medium text-[var(--muted)]">/month</span>
                </p>
                <p className="mt-2 text-sm text-[var(--muted)]">{PLANS[tier].fit}</p>
                <PlanLimitList tier={tier} />
              </article>
            ))}
          </div>
        </section>
        <section className="mx-auto max-w-6xl px-4 pb-16">
          <h2 className="text-2xl font-semibold text-[var(--ink)]">Six templates, then make them yours</h2>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {INDUSTRY_ORDER.map((id) => (
              <article key={id} className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-4">
                <h3 className="font-semibold text-[var(--ink)]">{INDUSTRIES[id].label}</h3>
                <p className="mt-1 text-sm text-[var(--muted)]">{INDUSTRIES[id].blurb}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="mx-auto grid max-w-6xl gap-3 px-4 pb-20 sm:grid-cols-2">
          {features.map((feature) => (
            <article key={feature.title} className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-5">
              <h3 className="font-semibold text-[var(--ink)]">{feature.title}</h3>
              <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{feature.body}</p>
            </article>
          ))}
        </section>
      </main>
    </div>
  );
}
