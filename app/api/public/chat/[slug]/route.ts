import { NextRequest, NextResponse } from "next/server";
import { isHttpError } from "@/lib/errors";
import { publicChatBootstrap, publicChatHistory, publicChatSend } from "@/lib/inbox";

type Context = { params: Promise<{ slug: string }> };

function fail(error: unknown) {
  if (isHttpError(error)) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error(error);
  return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
}

export async function GET(req: NextRequest, context: Context) {
  try {
    const { slug } = await context.params;
    const visitorId = new URL(req.url).searchParams.get("visitorId") || "";
    const boot = await publicChatBootstrap(slug);
    const history = visitorId ? await publicChatHistory(slug, visitorId) : { conversationId: null, messages: [] };
    return NextResponse.json({ ...boot, ...history });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(req: NextRequest, context: Context) {
  try {
    const { slug } = await context.params;
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const visitorId = typeof body.visitorId === "string" ? body.visitorId.slice(0, 80) : "";
    const message = typeof body.body === "string" ? body.body.trim().slice(0, 4000) : "";
    if (!visitorId || !message) return NextResponse.json({ error: "Write a message" }, { status: 400 });
    await publicChatSend(slug, {
      visitorId,
      name: typeof body.name === "string" ? body.name.slice(0, 120) : "Website visitor",
      email: typeof body.email === "string" ? body.email.slice(0, 160).toLowerCase() : "",
      body: message,
    });
    const history = await publicChatHistory(slug, visitorId);
    return NextResponse.json(history);
  } catch (error) {
    return fail(error);
  }
}
