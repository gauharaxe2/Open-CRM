import { NextRequest, NextResponse } from "next/server";
import { parseWhatsAppInbound, parseWhatsAppStatuses, verifyMetaSignature, whatsappVerifyAccepted } from "@/lib/channels";
import { ingestChannelPayloads } from "@/lib/inbox";
import { applyWhatsAppStatuses } from "@/lib/whatsapp";

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token") || "";
  const challenge = url.searchParams.get("hub.challenge") || "";
  if (mode === "subscribe" && (await whatsappVerifyAccepted(token))) {
    return new NextResponse(challenge, { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return NextResponse.json({ error: "Verification failed" }, { status: 403 });
}

export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!verifyMetaSignature(raw, req.headers.get("x-hub-signature-256"))) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }
  let body: unknown = {};
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }
  await applyWhatsAppStatuses(parseWhatsAppStatuses(body));
  await ingestChannelPayloads(parseWhatsAppInbound(body));
  return NextResponse.json({ ok: true });
}
