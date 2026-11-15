import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, sql } from "@/lib/db";
import { appBaseUrl, priceIdFor, stripe, stripeConfigured, type PlanKey } from "@/lib/stripe";

/**
 * POST /api/billing/checkout
 * Body: { plan: "pro_monthly" | "pro_annual" }
 * Returns: { url } — Stripe-hosted Checkout Session URL.
 *
 * Reuses the user's existing Stripe customer if one exists; otherwise creates
 * one. Success/cancel redirect back to /dashboard with a query flag the UI
 * can surface.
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

  let body: { plan?: PlanKey } = {};
  try { body = await request.json(); } catch { /* empty */ }
  const plan = body.plan;
  if (plan !== "pro_monthly" && plan !== "pro_annual") {
    return NextResponse.json({ error: "Invalid plan", code: "BAD_PLAN" }, { status: 400 });
  }

  const priceId = priceIdFor(plan);
  if (!priceId) {
    return NextResponse.json(
      { error: "Price ID missing", code: "NO_PRICE_ID", detail: `STRIPE_PRICE_${plan === "pro_monthly" ? "MONTHLY" : "ANNUAL"} is not set.` },
      { status: 503 },
    );
  }

  await ensureSchema();
  const q = sql();
  const [row] = (await q`
    SELECT stripe_customer_id FROM users WHERE id = ${user.id}
  `) as unknown as Array<{ stripe_customer_id: string | null }>;

  const s = stripe();
  let customerId = row?.stripe_customer_id ?? null;
  if (!customerId) {
    const c = await s.customers.create({
      email: user.email,
      name: user.name,
      metadata: { user_id: String(user.id) },
    });
    customerId = c.id;
    await q`UPDATE users SET stripe_customer_id = ${customerId} WHERE id = ${user.id}`;
  }

  const base = appBaseUrl();
  const session = await s.checkout.sessions.create({
    mode: "subscription",
    customer: customerId,
    line_items: [{ price: priceId, quantity: 1 }],
    allow_promotion_codes: true,
    success_url: `${base}/dashboard?billing=success`,
    cancel_url: `${base}/dashboard?billing=cancel`,
    client_reference_id: String(user.id),
    metadata: { user_id: String(user.id), plan },
    subscription_data: {
      metadata: { user_id: String(user.id), plan },
    },
  });

  return NextResponse.json({ url: session.url });
}
