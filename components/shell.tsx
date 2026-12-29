"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { go } from "@/lib/client";
import { BrandLogo } from "./brand-logo";
import { ThemeToggle } from "./theme-toggle";
import { InstallButton } from "./install-button";
import { SessionProvider } from "./session";
import type { ClientSession } from "@/lib/types";

const NAV = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/inbox", label: "Inbox" },
  { href: "/ai-agent", label: "AI Agent" },
  { href: "/automations", label: "Automations" },
  { href: "/quotes", label: "Quotes" },
  { href: "/leads", label: "Leads" },
  { href: "/contacts", label: "Contacts" },
  { href: "/pipeline", label: "Pipeline" },
  { href: "/tasks", label: "Tasks" },
  { href: "/whatsapp", label: "WhatsApp" },
  { href: "/growth", label: "Growth" },
  { href: "/team", label: "Team" },
  { href: "/settings", label: "Settings" },
];

function active(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function Shell({ session, children }: { session: ClientSession; children: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const workspace = session.workspace;
  const pastDue = workspace?.planStatus === "PAST_DUE";

  useEffect(() => {
    if (pastDue && pathname !== "/settings/plans") go("/settings/plans");
  }, [pastDue, pathname]);

  useEffect(() => {
    let active = true;
    function loadUnread() {
      fetch("/api/inbox/summary")
        .then((response) => (response.ok ? response.json() : null))
        .then((data: { unread?: number } | null) => {
          if (active && data && typeof data.unread === "number") setUnread(data.unread);
        })
        .catch(() => undefined);
    }
    loadUnread();
    const timer = window.setInterval(loadUnread, 5000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [pathname]);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    go("/login");
  }

  const nav = (
    <div className="flex h-full flex-col">
      <div className="border-b border-white/10 px-4 py-5">
        <Link href="/dashboard" onClick={() => setOpen(false)} className="flex items-center gap-3">
          <BrandLogo size={140} />
          <span>
            <span className="block text-sm font-semibold leading-tight text-white">AI CRM SPACE</span>
            <span className="block text-[11px] leading-snug text-[#e11d2e]">by Axe&apos;s Era Enterprises</span>
          </span>
        </Link>
        {workspace ? (
          <div className="mt-4 rounded-xl bg-white/5 px-3 py-2">
            <p className="truncate text-sm font-medium text-white">{workspace.name}</p>
            <p className="text-xs text-slate-300">
              {workspace.industryLabel} · {workspace.currency}
            </p>
          </div>
        ) : null}
      </div>
      <nav className="flex-1 space-y-1 px-3 py-4">
        {NAV.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setOpen(false)}
            className={`block rounded-xl px-3 py-2.5 text-sm font-medium ${
              active(pathname, item.href) ? "bg-white/10 text-white shadow-[inset_3px_0_0_#e11d2e]" : "text-slate-300 hover:bg-white/5 hover:text-white"
            }`}
          >
            <span className="flex items-center justify-between gap-2">
              {item.label}
              {item.href === "/inbox" && unread > 0 ? (
                <span className="rounded-full bg-[#e11d2e] px-2 py-0.5 text-[11px] font-semibold text-white">{unread}</span>
              ) : null}
            </span>
          </Link>
        ))}
        {session.user.isSuperAdmin ? (
          <Link href="/admin" onClick={() => setOpen(false)} className="block rounded-xl px-3 py-2.5 text-sm font-medium text-[#e11d2e] hover:bg-white/5">
            Platform admin
          </Link>
        ) : null}
      </nav>
      <div className="border-t border-white/10 p-4">
        <p className="truncate text-sm font-medium text-white">{session.user.name}</p>
        <p className="truncate text-xs text-slate-400">{session.role}</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <ThemeToggle tone="header" />
          <InstallButton tone="header" />
        </div>
        <button className="mt-3 text-sm text-slate-300 hover:text-white" onClick={() => void logout()}>
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <SessionProvider value={session}>
      <div className="min-h-screen bg-[var(--paper)] text-[var(--ink)] md:grid md:grid-cols-[248px_1fr]">
        <aside className="hidden bg-[#050505] md:block">{nav}</aside>
        {open ? (
          <div className="fixed inset-0 z-40 md:hidden">
            <button className="absolute inset-0 bg-black/50" aria-label="Close menu" onClick={() => setOpen(false)} />
            <aside className="relative h-full w-[248px] bg-[#050505]">{nav}</aside>
          </div>
        ) : null}
        <div className="min-w-0">
          <header className="flex items-center justify-between gap-3 border-b border-white/10 bg-black px-4 py-3 text-white md:hidden">
            <button className="rounded-lg border border-white/20 px-3 py-1.5 text-sm" onClick={() => setOpen(true)}>
              Menu
            </button>
            <p className="truncate text-sm font-semibold">{workspace?.name}</p>
            <div className="flex items-center gap-2">
              <InstallButton tone="header" />
              <ThemeToggle tone="header" />
            </div>
          </header>
          {workspace?.planStatus === "SUSPENDED" ? (
            <div className="border-b border-[#fecdd3] bg-[#fff1f2] px-4 py-2 text-sm text-[#9f1239]">
              This workspace is suspended. Records stay visible, and changes are paused until a platform admin sets the status back to active.
            </div>
          ) : null}
          {workspace?.planStatus === "TRIAL" ? (
            <div className="border-b border-[var(--line)] bg-[var(--card)] px-4 py-2 text-sm text-[var(--ink)]">
              Free trial ends {new Date(workspace.trialEndsAt).toLocaleString()}.{" "}
              {workspace.subscriptionStatus === "active" ? (
                <span>Safepay subscription is active.</span>
              ) : (
                <Link href="/settings/plans" className="font-semibold text-[#ff4d57]">
                  Pay with Safepay
                </Link>
              )}
            </div>
          ) : null}
          {pastDue ? (
            <div className="border-b border-[#fecdd3] bg-[#fff1f2] px-4 py-2 text-sm text-[#9f1239]">
              The 7-day free trial has ended. Pay with Safepay to keep making changes.
            </div>
          ) : null}
          <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6">{children}</main>
        </div>
      </div>
    </SessionProvider>
  );
}
