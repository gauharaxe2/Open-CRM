"use client";

import { useEffect, useState } from "react";

const MIN_MS = 700;
const FADE_MS = 280;

export function Preloader() {
  const [phase, setPhase] = useState<"show" | "hide" | "gone">("show");

  useEffect(() => {
    const started = Date.now();
    let hideTimer = 0;
    let goneTimer = 0;

    const finish = () => {
      const wait = Math.max(0, MIN_MS - (Date.now() - started));
      hideTimer = window.setTimeout(() => setPhase("hide"), wait);
      goneTimer = window.setTimeout(() => setPhase("gone"), wait + FADE_MS);
    };

    if (document.readyState === "complete") finish();
    else window.addEventListener("load", finish, { once: true });

    return () => {
      window.removeEventListener("load", finish);
      window.clearTimeout(hideTimer);
      window.clearTimeout(goneTimer);
    };
  }, []);

  if (phase === "gone") return null;

  return (
    <>
      <noscript>
        <style>{`.preloader{display:none}`}</style>
      </noscript>
      <div className={phase === "hide" ? "preloader preloader-hide" : "preloader"} role="status" aria-live="polite" aria-label="Loading AI CRM SPACE">
        {/* The mark is a local file, so a plain image avoids the image optimizer. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.png" alt="" width={200} height={200} />
      </div>
    </>
  );
}
