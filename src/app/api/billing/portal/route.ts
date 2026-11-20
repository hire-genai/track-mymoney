import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, sql } from "@/lib/db";
import { getHouseholdInitiator } from "@/lib/plans";
import { appBaseUrl, stripe, stripeConfigured } from "@/lib/stripe";

/**
 * POST /api/billing/portal
 * Returns: { url } — Stripe Customer Portal URL for cancel / change / invoice.
 */
export async function POST() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }
  if (!stripeConfigured()) {
    return NextResponse.json({ error: "Billing not configured", code: "NO_STRIPE_KEY" }, { status: 503 });
  }

  const initiator = await getHouseholdInitiator(user.id);
  if (initiator) {
    return NextResponse.json({
      error: "Your plan is included in your household",
      code: "INHERITED_PLAN",
      detail: `${initiator.name} manages the household subscription — only they can open the billing portal.`,
    }, { status: 403 });
  }

  await ensureSchema();
  const q = sql();
  const [row] = (await q`SELECT stripe_customer_id FROM users WHERE id = ${user.id}`) as unknown as Array<{
    stripe_customer_id: string | null;
  }>;
  if (!row?.stripe_customer_id) {
    return NextResponse.json(
      { error: "No Stripe customer", code: "NO_CUSTOMER", detail: "This account has never opened checkout." },
      { status: 400 },
    );
  }

  const s = stripe();
  const session = await s.billingPortal.sessions.create({
    customer: row.stripe_customer_id,
    return_url: `${appBaseUrl()}/dashboard`,
  });
  return NextResponse.json({ url: session.url });
}
