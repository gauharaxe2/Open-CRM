import Link from "next/link";
import { INDUSTRY_ORDER, INDUSTRIES } from "@/lib/templates";

const features = [
  { title: "Separate workspaces", body: "Every business keeps its own contacts, pipeline, tasks, and team. One login never sees another workspace." },
  { title: "Industry templates", body: "Start from real estate, a clinic, an agency, retail, education, or a blank sales pipeline. Rename any of it later." },
  { title: "WhatsApp follow-up", body: "Fill a template, copy it, or open WhatsApp. Draft the same note in English, Urdu, or Roman Urdu." },
  { title: "CSV in and out", body: "Bring a spreadsheet of leads into the current workspace, and download the same workspace back out." },
];

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#f4f1ea] text-[#142033]">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-[#0f172a] text-sm font-bold text-[#d4af37]">Ox</span>
          <div>
            <p className="font-semibold text-[#0f172a]">Open-CRM</p>
            <p className="text-xs text-[#5c6b7a]">{"Axe's Era Enterprises"}</p>
          </div>
        </div>
        <div className="flex gap-2">
          <Link href="/login" className="rounded-xl px-3 py-2 text-sm font-semibold text-[#0f172a]">
            Sign in
          </Link>
          <Link href="/signup" className="rounded-xl bg-[#0f172a] px-3 py-2 text-sm font-semibold text-white">
            Create a workspace
          </Link>
        </div>
      </header>
      <main>
        <section className="mx-auto grid max-w-6xl gap-10 px-4 pb-16 pt-8 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#9a7b22]">Pakistan and international desks</p>
            <h1 className="mt-3 max-w-xl text-4xl font-semibold tracking-tight text-[#0f172a] sm:text-5xl">
              A CRM that starts from the way your industry already sells.
            </h1>
            <p className="mt-4 max-w-xl text-lg text-[#5c6b7a]">
              Open-CRM keeps each business in its own workspace, with a pipeline, contacts, tasks, and WhatsApp follow-up ready on the first day. Billing and a hosted database come later. This version is fully usable now.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/login" className="rounded-xl bg-[#d4af37] px-4 py-3 text-sm font-semibold text-[#0f172a]">
                Open the demo
              </Link>
              <Link href="/signup" className="rounded-xl border border-[#e4dccb] bg-white px-4 py-3 text-sm font-semibold">
                Start a new workspace
              </Link>
            </div>
          </div>
          <div className="hero-grid rounded-3xl bg-[#0f172a] p-6 text-white shadow-xl" style={{ backgroundImage: "linear-gradient(to right, rgba(212,175,55,.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(212,175,55,.16) 1px, transparent 1px)", backgroundSize: "42px 42px" }}>
            <p className="text-xs uppercase tracking-[0.16em] text-[#d4af37]">Two live demos</p>
            <div className="mt-4 space-y-3">
              <div className="rounded-2xl bg-white/10 p-4">
                <p className="font-semibold">Multan Prime Properties</p>
                <p className="text-sm text-slate-300">Real estate · PKR · Asia/Karachi</p>
              </div>
              <div className="rounded-2xl bg-white/10 p-4">
                <p className="font-semibold">Apex Digital Solutions</p>
                <p className="text-sm text-slate-300">Agency · USD · New York</p>
              </div>
            </div>
          </div>
        </section>
        <section className="mx-auto max-w-6xl px-4 pb-16">
          <h2 className="text-2xl font-semibold text-[#0f172a]">Six templates, then make them yours</h2>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {INDUSTRY_ORDER.map((id) => (
              <article key={id} className="rounded-2xl border border-[#e6dfd2] bg-white p-4">
                <h3 className="font-semibold text-[#0f172a]">{INDUSTRIES[id].label}</h3>
                <p className="mt-1 text-sm text-[#5c6b7a]">{INDUSTRIES[id].blurb}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="mx-auto grid max-w-6xl gap-3 px-4 pb-20 sm:grid-cols-2">
          {features.map((feature) => (
            <article key={feature.title} className="rounded-2xl border border-[#e6dfd2] bg-white p-5">
              <h3 className="font-semibold text-[#0f172a]">{feature.title}</h3>
              <p className="mt-2 text-sm leading-6 text-[#5c6b7a]">{feature.body}</p>
            </article>
          ))}
        </section>
      </main>
      <footer className="border-t border-[#e6dfd2] px-4 py-6 text-center text-sm text-[#5c6b7a]">
        Open-CRM for {"Axe's Era Enterprises"}. Pricing is not connected yet.
      </footer>
    </div>
  );
}
