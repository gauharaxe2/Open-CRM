import { NextRequest, NextResponse } from "next/server";
import { applySafepayEvent } from "@/lib/store";
import { verifySafepaySignature, type SafepayEvent } from "@/lib/safepay";

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const signature = req.headers.get("x-sfpy-signature");
  if (!verifySafepaySignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }
  let event: SafepayEvent;
  try {
    event = JSON.parse(rawBody) as SafepayEvent;
  } catch {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }
  await applySafepayEvent(event);
  return NextResponse.json({ ok: true });
}
