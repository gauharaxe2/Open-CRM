import { Suspense } from "react";
import { CrmFrame } from "@/components/crm-frame";

export default function CrmLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0f172a]" />}>
      <CrmFrame>{children}</CrmFrame>
    </Suspense>
  );
}
