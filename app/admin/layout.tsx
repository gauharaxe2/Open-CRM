import { Suspense } from "react";
import { AdminFrame } from "@/components/admin-frame";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#070707]" />}>
      <AdminFrame>{children}</AdminFrame>
    </Suspense>
  );
}
