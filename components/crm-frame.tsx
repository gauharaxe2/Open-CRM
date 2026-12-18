import { redirect } from "next/navigation";
import { getClientSession } from "@/lib/current";
import { Shell } from "./shell";

export async function CrmFrame({ children }: { children: React.ReactNode }) {
  const session = await getClientSession();
  if (!session) redirect("/login");
  if (!session.workspace || !session.role) redirect(session.user.isSuperAdmin ? "/admin" : "/login");
  return <Shell session={session}>{children}</Shell>;
}
