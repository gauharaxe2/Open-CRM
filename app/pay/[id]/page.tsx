import { Suspense } from "react";
import { PayClient } from "./pay-client";

export default function PayPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-[var(--muted)]">Loading payment link…</p>}>
      <PayClient />
    </Suspense>
  );
}
