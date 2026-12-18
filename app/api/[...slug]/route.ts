import { dispatch } from "@/lib/api";
import type { NextRequest } from "next/server";

type Context = { params: Promise<{ slug: string[] }> };

async function handle(request: NextRequest, context: Context) {
  const { slug } = await context.params;
  return dispatch(request, slug);
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const DELETE = handle;
