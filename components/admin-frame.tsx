import { redirect } from "next/navigation";
import { getClientSession } from "@/lib/current";
import { AdminShell } from "./admin-shell";

export async function AdminFrame({ children }: { children: React.ReactNode }) {
  const session = await getClientSession();
  if (!session) redirect("/login");
  if (!session.user.isSuperAdmin) redirect(session.workspace ? "/dashboard" : "/login");
  return <AdminShell session={session}>{children}</AdminShell>;
}
