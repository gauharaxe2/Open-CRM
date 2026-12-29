import { NextRequest, NextResponse } from "next/server";
import { viewDb } from "@/lib/store";
import { logMissedCall } from "@/lib/growth";

export async function POST(req: NextRequest) {
  const secret = process.env.VOICE_WEBHOOK_SECRET?.trim();
  if (!secret || req.headers.get("x-voice-secret") !== secret) {
    return NextResponse.json({ error: "Voice webhook is not connected" }, { status: 401 });
  }
  const body = (await req.json().catch(() => ({}))) as { workspaceId?: string; from?: string };
  const workspaceId = typeof body.workspaceId === "string" ? body.workspaceId : "";
  const from = typeof body.from === "string" ? body.from : "";
  if (!workspaceId || !from) return NextResponse.json({ error: "workspaceId and from are required" }, { status: 400 });
  const exists = await viewDb((db) => db.workspaces.some((item) => item.id === workspaceId));
  if (!exists) return NextResponse.json({ error: "Workspace not found" }, { status: 404 });
  const call = await logMissedCall(workspaceId, "ADMIN", { fromNumber: from, contactId: null });
  return NextResponse.json({ ok: true, textBack: call.note });
}
