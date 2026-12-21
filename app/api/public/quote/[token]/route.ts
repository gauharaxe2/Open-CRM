import { NextRequest, NextResponse } from "next/server";
import { isHttpError } from "@/lib/errors";
import { payQuote, publicQuote, signQuote } from "@/lib/quotes";

type Context = { params: Promise<{ token: string }> };

function fail(error: unknown) {
  if (isHttpError(error)) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error(error);
  return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
}

export async function GET(_req: NextRequest, context: Context) {
  try {
    const { token } = await context.params;
    return NextResponse.json(await publicQuote(token));
  } catch (error) {
    return fail(error);
  }
}

export async function POST(req: NextRequest, context: Context) {
  try {
    const { token } = await context.params;
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    if (body.action === "sign") {
      return NextResponse.json(
        await signQuote(token, {
          signerName: typeof body.signerName === "string" ? body.signerName : "",
          signatureData: typeof body.signatureData === "string" ? body.signatureData : "",
        }),
      );
    }
    if (body.action === "pay") {
      return NextResponse.json(await payQuote(token, body.source === "safepay" ? "safepay" : "test"));
    }
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (error) {
    return fail(error);
  }
}
