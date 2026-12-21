import { NextRequest, NextResponse } from "next/server";
import { acceptInboundHook } from "@/lib/automations";
import { isHttpError } from "@/lib/errors";

type Context = { params: Promise<{ slug: string }> };

export async function POST(req: NextRequest, context: Context) {
  try {
    const { slug } = await context.params;
    const key = req.headers.get("x-opencrm-key") || "";
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    return NextResponse.json(await acceptInboundHook(slug, key, body));
  } catch (error) {
    if (isHttpError(error)) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error(error);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}
