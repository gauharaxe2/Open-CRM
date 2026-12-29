"use client";

import { usePathname } from "next/navigation";

export function PoweredBy() {
  const pathname = usePathname();
  if (pathname === "/login" || pathname.startsWith("/chat/") || pathname.startsWith("/pay/") || pathname.startsWith("/quote/")) return null;
  return (
    <p className="fixed right-3 bottom-3 z-50 text-xs text-[var(--muted)]">
      <span className="inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--card)]/95 py-1 pr-1 pl-3 shadow-sm">
        Powered by:
        <a
          href="https://www.gauharaxe.org"
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-full bg-[#e11d2e] px-2.5 py-1 font-semibold text-white hover:bg-[#ff3b45]"
        >
          Axe&apos;s Era Enterprises
        </a>
      </span>
    </p>
  );
}
