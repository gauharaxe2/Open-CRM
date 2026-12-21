import { Suspense } from "react";
import { AdminFrame } from "@/components/admin-frame";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[var(--paper)]" />}>
      <AdminFrame>{children}</AdminFrame>
    </Suspense>
  );
}
