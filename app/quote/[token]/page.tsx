import { Suspense } from "react";
import { QuoteClient } from "./quote-client";

export default function PublicQuotePage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-[var(--muted)]">Loading quote…</p>}>
      <QuoteClient />
    </Suspense>
  );
}
