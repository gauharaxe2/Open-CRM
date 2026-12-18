import { Suspense } from "react";
import { AdminFrame } from "@/components/admin-frame";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f4f1ea]" />}>
      <AdminFrame>{children}</AdminFrame>
    </Suspense>
  );
}
