"use client";

import { useSyncExternalStore } from "react";

type Theme = "light" | "dark";

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function readTheme(): Theme {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

function serverTheme(): Theme {
  return "dark";
}

export function ThemeToggle({ tone = "body" }: { tone?: "body" | "header" }) {
  const theme = useSyncExternalStore(subscribe, readTheme, serverTheme);

  function toggle() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("oc-theme", next);
    listeners.forEach((listener) => listener());
  }

  const styles =
    tone === "header"
      ? "border-white/20 text-white hover:bg-white/10"
      : "border-[var(--line-strong)] text-[var(--ink)] hover:bg-[var(--raised)]";

  return (
    <button
      type="button"
      onClick={toggle}
      className={`rounded-xl border px-3 py-2 text-sm font-semibold ${styles}`}
      aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
    >
      {theme === "dark" ? "Light" : "Dark"}
    </button>
  );
}
