import { Suspense } from "react";
import { InviteForm } from "@/components/invite-form";

export default function InvitePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--paper)]" />}>
      <InviteForm />
    </Suspense>
  );
}
