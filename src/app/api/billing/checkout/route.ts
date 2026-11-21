import { NextResponse } from "next/server";
import Stripe from "stripe";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, sql } from "@/lib/db";
import { getHouseholdInitiator } from "@/lib/plans";
import { appBaseUrl, priceIdFor, stripe, stripeConfigured, type PlanKey } from "@/lib/stripe";

/**
 * POST /api/billing/checkout
 * Body: { plan: "pro_monthly" | "pro_annual" }
 * Returns: { url } — Stripe-hosted Checkout Session URL (subscription mode).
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

  let body: { plan?: PlanKey; code?: string } = {};
  try { body = await request.json(); } catch { /* empty */ }
  const plan = body.plan;
  const code = (body.code ?? "").trim();
  if (plan !== "pro_monthly" && plan !== "pro_annual") {
    return NextResponse.json({ error: "Invalid plan", code: "BAD_PLAN" }, { status: 400 });
  }

  const initiator = await getHouseholdInitiator(user.id);
  if (initiator) {
    return NextResponse.json({
      error: "Your plan is included in your household",
      code: "INHERITED_PLAN",
      detail: `${initiator.name} manages the household subscription — you don't pay while linked.`,
    }, { status: 403 });
  }

  const priceId = priceIdFor(plan);
  if (!priceId) {
    return NextResponse.json(
      { error: "Price ID missing", code: "NO_PRICE_ID", detail: `STRIPE_PRICE_${plan === "pro_monthly" ? "MONTHLY" : "ANNUAL"} is not set.` },
      { status: 503 },
    );
  }

  try {
    await ensureSchema();
    const q = sql();
    const [row] = (await q`
      SELECT stripe_customer_id FROM users WHERE id = ${user.id}
    `) as unknown as Array<{ stripe_customer_id: string | null }>;

    const s = stripe();
    const customerId = await resolveCustomerId(s, q, user.id, user.email, user.name, row?.stripe_customer_id ?? null);

    // If the user pre-applied a coupon on our subscribe page, resolve it to a
    // Stripe promotion_code id and attach it. Stripe rejects `discounts` and
    // `allow_promotion_codes` together, so only one is set at a time.
    let discounts: Stripe.Checkout.SessionCreateParams.Discount[] | undefined;
    if (code) {
      const list = await s.promotionCodes.list({ code, active: true, limit: 1 });
      const promo = list.data[0];
      if (!promo) {
        return NextResponse.json(
          { error: "Coupon not found or inactive", code: "INVALID_CODE" },
          { status: 400 },
        );
      }
      discounts = [{ promotion_code: promo.id }];
    }

    const base = appBaseUrl();
    const session = await s.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      ...(discounts ? { discounts } : { allow_promotion_codes: true }),
      success_url: `${base}/dashboard?billing=success`,
      cancel_url: `${base}/dashboard?billing=cancel`,
      client_reference_id: String(user.id),
      metadata: { user_id: String(user.id), plan, ...(code ? { coupon: code } : {}) },
      subscription_data: {
        metadata: { user_id: String(user.id), plan, ...(code ? { coupon: code } : {}) },
      },
    });

    return NextResponse.json({ url: session.url });
  } catch (e) {
    const err = e as Stripe.errors.StripeError & { message?: string };
    return NextResponse.json(
      {
        error: "Could not start checkout",
        code: err.code || "STRIPE_ERROR",
        detail: err.message || "Unknown error",
      },
      { status: 500 },
    );
  }
}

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
