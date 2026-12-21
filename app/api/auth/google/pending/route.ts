import { NextRequest, NextResponse } from "next/server";
import { GOOGLE_PENDING_COOKIE, readPending } from "@/lib/google-auth";

export async function GET(req: NextRequest) {
  const pending = readPending(req.cookies.get(GOOGLE_PENDING_COOKIE)?.value);
  if (!pending) return NextResponse.json({ error: "Google sign-in expired. Continue with Google again." }, { status: 401 });
  return NextResponse.json({ email: pending.email, name: pending.name });
}
