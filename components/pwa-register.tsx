"use client";

import { useEffect, useState } from "react";

type InstallEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
}

function isIos() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) && !(window as Window & { MSStream?: unknown }).MSStream;
}

export function PwaRegister() {
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null);
  const [iosHint, setIosHint] = useState(false);
  const [hidden, setHidden] = useState(true);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js", { scope: "/" });
    }
    if (isStandalone()) return;
    const timer = window.setTimeout(() => {
      setHidden(false);
      if (isIos()) setIosHint(true);
    }, 0);

    const onPrompt = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallEvent);
      setIosHint(false);
    };
    const onInstalled = () => {
      setInstallEvent(null);
      setHidden(true);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function install() {
    if (!installEvent) return;
    await installEvent.prompt();
    const choice = await installEvent.userChoice;
    if (choice.outcome === "accepted") setHidden(true);
    setInstallEvent(null);
  }

  if (hidden) return null;
  if (!installEvent && !iosHint) return null;

  return (
    <div className="fixed bottom-14 left-3 z-50 max-w-[min(22rem,calc(100vw-1.5rem))] rounded-2xl border border-[var(--line)] bg-[var(--card)] p-3 shadow-lg">
      <p className="text-sm font-semibold text-[var(--ink)]">Install AI CRM SPACE</p>
      {iosHint ? (
        <p className="mt-1 text-xs text-[var(--muted)]">On iPhone or iPad, tap Share, then Add to Home Screen.</p>
      ) : (
        <p className="mt-1 text-xs text-[var(--muted)]">Install the app on this phone or computer. Chrome and Edge also show an install icon in the address bar.</p>
      )}
      <div className="mt-2 flex gap-2">
        {installEvent ? (
          <button className="rounded-xl bg-[#e11d2e] px-3 py-1.5 text-sm font-semibold text-white" onClick={() => void install()}>
            Install
          </button>
        ) : null}
        <button className="rounded-xl border border-[var(--line-strong)] px-3 py-1.5 text-sm" onClick={() => setHidden(true)}>
          Not now
        </button>
      </div>
    </div>
  );
}
