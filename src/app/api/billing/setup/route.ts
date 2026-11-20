import { NextResponse } from "next/server";
import Stripe from "stripe";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, sql } from "@/lib/db";
import { getHouseholdInitiator } from "@/lib/plans";
import { appBaseUrl, stripe, stripeConfigured, type PlanKey } from "@/lib/stripe";

/**
 * POST /api/billing/setup
 * Body: { nextPlan?: "free" | "pro_monthly" | "pro_annual" }
 * Returns: { url } — Stripe Checkout session in `setup` mode.
 *   free   → lands on /profile after card capture
 *   pro_*  → lands on /subscribe?plan=X&card=ready so the user can confirm
 */
export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }
  if (!stripeConfigured()) {
    return NextResponse.json(
      { error: "Billing not configured", code: "NO_STRIPE_KEY", detail: "STRIPE_SECRET_KEY is not set on the server." },
      { status: 503 },
    );
  }

  const initiator = await getHouseholdInitiator(user.id);
  if (initiator) {
    return NextResponse.json({
      error: "Your plan is included in your household",
      code: "INHERITED_PLAN",
      detail: `${initiator.name} manages the household subscription — you don't need to add a card while linked.`,
    }, { status: 403 });
  }

  let body: { nextPlan?: PlanKey } = {};
  try { body = await request.json(); } catch { /* empty */ }
  const nextPlan: PlanKey = body.nextPlan === "pro_monthly" || body.nextPlan === "pro_annual"
    ? body.nextPlan
    : "free";

  try {
    await ensureSchema();
    const q = sql();
    const [row] = (await q`
      SELECT stripe_customer_id FROM users WHERE id = ${user.id}
    `) as unknown as Array<{ stripe_customer_id: string | null }>;

    const s = stripe();
    const customerId = await resolveCustomerId(s, q, user.id, user.email, user.name, row?.stripe_customer_id ?? null);

    const base = appBaseUrl();
    const successUrl = nextPlan === "free"
      ? `${base}/profile?billing=setup_success`
      : `${base}/subscribe?plan=${nextPlan}&card=ready`;
    const cancelUrl = `${base}/subscribe?plan=${nextPlan}&canceled=1`;

    const session = await s.checkout.sessions.create({
      mode: "setup",
      customer: customerId,
      currency: "usd",
      success_url: successUrl,
      cancel_url: cancelUrl,
      client_reference_id: String(user.id),
      metadata: { user_id: String(user.id), plan: nextPlan },
    });

    return NextResponse.json({ url: session.url });
  } catch (e) {
    const err = e as Stripe.errors.StripeError & { message?: string };
    return NextResponse.json(
      {
        error: "Could not open card form",
        code: err.code || "STRIPE_ERROR",
        detail: err.message || "Unknown error",
      },
      { status: 500 },
    );
  }
}

/**
 * Look up or create a Stripe customer for this user. If the stored customer
 * id belongs to a different Stripe account (common when the test key is
 * rotated), it's cleared and a fresh customer is created.
 */
async function resolveCustomerId(
  s: Stripe,
  q: ReturnType<typeof sql>,
  userId: number,
  email: string,
  name: string,
  stored: string | null,
): Promise<string> {
  if (stored) {
    try {
      const existing = await s.customers.retrieve(stored);
      if (!(existing as Stripe.DeletedCustomer).deleted) return stored;
    } catch (e) {
      const err = e as Stripe.errors.StripeError;
      // "No such customer" → the id is from a different Stripe account or was deleted.
      if (err.code !== "resource_missing") throw e;
    }
  }
  const created = await s.customers.create({
    email,
    name,
    metadata: { user_id: String(userId) },
  });
  await q`UPDATE users SET stripe_customer_id = ${created.id} WHERE id = ${userId}`;
  return created.id;
}
