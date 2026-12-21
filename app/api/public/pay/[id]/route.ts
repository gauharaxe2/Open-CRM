import { NextResponse } from "next/server";
import { isHttpError } from "@/lib/errors";
import { getPaymentLink } from "@/lib/inbox";

type Context = { params: Promise<{ id: string }> };

export async function GET(_req: Request, context: Context) {
  try {
    const { id } = await context.params;
    return NextResponse.json(await getPaymentLink(id));
  } catch (error) {
    if (isHttpError(error)) return NextResponse.json({ error: error.message }, { status: error.status });
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}
