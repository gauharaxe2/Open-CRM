"use client";

import { useEffect, useState } from "react";

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export function InstallButton({ tone = "header" }: { tone?: "header" | "body" }) {
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
    const timer = window.setTimeout(() => setInstalled(standalone), 0);
    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstallEvent(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed || !installEvent) return null;

  return (
    <button
      className={
        tone === "header"
          ? "rounded-xl border border-white/20 px-3 py-2 text-sm font-semibold text-white hover:bg-white/10"
          : "rounded-xl border border-[var(--line-strong)] bg-[var(--card)] px-3 py-2 text-sm font-semibold"
      }
      onClick={() => {
        void installEvent.prompt().then(() => installEvent.userChoice).then((choice) => {
          if (choice.outcome === "accepted") setInstalled(true);
          setInstallEvent(null);
        });
      }}
    >
      Install app
    </button>
  );
}
