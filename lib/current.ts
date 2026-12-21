import { cookies } from "next/headers";
import { COOKIE_NAME, verifyToken } from "./session-token";
import { readSessionContext } from "./store";
import { effectiveStatus, publicPaymentMethod } from "./plans";
import { INDUSTRIES } from "./templates";
import type { ClientSession } from "./types";

export async function getClientSession(): Promise<ClientSession | null> {
  const jar = await cookies();
  const session = await verifyToken(jar.get(COOKIE_NAME)?.value);
  if (!session) return null;
  const ctx = await readSessionContext(session.uid, session.wid);
  if (!ctx) return null;
  return {
    user: {
      id: ctx.user.id,
      email: ctx.user.email,
      name: ctx.user.name,
      isSuperAdmin: ctx.user.isSuperAdmin,
    },
    workspace: ctx.workspace
      ? {
          id: ctx.workspace.id,
          slug: ctx.workspace.slug,
          name: ctx.workspace.name,
          industryTemplate: ctx.workspace.industryTemplate,
          industryLabel: INDUSTRIES[ctx.workspace.industryTemplate].label,
          currency: ctx.workspace.currency,
          timezone: ctx.workspace.timezone,
          planTier: ctx.workspace.planTier,
          planStatus: effectiveStatus(ctx.workspace),
          trialEndsAt: ctx.workspace.trialEndsAt,
          paymentMethod: publicPaymentMethod(ctx.workspace.paymentMethod),
          paidUntil: ctx.workspace.paidUntil,
          subscriptionStatus: ctx.workspace.subscriptionStatus,
        }
      : null,
    role: ctx.membership?.role ?? null,
  };
}
