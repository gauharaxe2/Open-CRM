"use client";

import Link from "next/link";
import { BrandLogo } from "./brand-logo";
import { ThemeToggle } from "./theme-toggle";
import { go } from "@/lib/client";
import type { ClientSession } from "@/lib/types";

export function AdminShell({ session, children }: { session: ClientSession; children: React.ReactNode }) {
  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    go("/login");
  }

  return (
    <div className="min-h-screen bg-[var(--paper)]">
      <header className="border-b border-white/10 bg-[#050505] text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4">
          <div className="flex items-center gap-3">
            <BrandLogo size={128} />
            <div>
              <p className="text-xs uppercase tracking-[0.16em] text-[#e11d2e]">Platform</p>
              <p className="text-lg font-semibold">AI CRM SPACE admin</p>
            </div>
          </div>
          <div className="flex items-center gap-4 text-sm">
            <span className="hidden text-slate-300 sm:inline">{session.user.email}</span>
            <ThemeToggle tone="header" />
            <Link href="/login" className="text-slate-300" onClick={(event) => { event.preventDefault(); void logout(); }}>
              Sign out
            </Link>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
