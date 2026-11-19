import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, sql } from "@/lib/db";
import { planFromPriceId, stripe, stripeConfigured } from "@/lib/stripe";

/**
 * POST /api/billing/sync
 *
 * Self-heal endpoint. Finds the signed-in user's latest subscription on Stripe
 * and writes `plan` / `plan_status` / `plan_period_end` / `stripe_subscription_id`
 * back to the users row. This is a safety net for environments where the
 * Stripe webhook can't reach the app (e.g. localhost without `stripe listen`).
 *
 * Also works as a manual "force-refresh" button for the user in production.
 */
export async function POST() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }
  if (!stripeConfigured()) {
    return NextResponse.json({ error: "Billing not configured", code: "STRIPE_UNCONFIGURED" }, { status: 503 });
  }

  await ensureSchema();
  const q = sql();

  const [row] = (await q`
    SELECT stripe_customer_id, email FROM users WHERE id = ${user.id}
  `) as unknown as Array<{ stripe_customer_id: string | null; email: string }>;

  const s = stripe();
  let customerId = row?.stripe_customer_id ?? null;

  // If the user has no stripe_customer_id yet, try to look it up by email —
  // covers the case where the checkout session completed but even the
  // customer-id write never made it back.
  if (!customerId) {
    const list = await s.customers.list({ email: row.email.toLowerCase(), limit: 1 });
    customerId = list.data[0]?.id ?? null;
    if (customerId) {
      await q`UPDATE users SET stripe_customer_id = ${customerId} WHERE id = ${user.id}`;
    }
  }

  if (!customerId) {
    return NextResponse.json({
      ok: true,
      plan: "free",
      detail: "No Stripe customer found for this email. If you just paid, try again in a few seconds.",
    });
  }

  // Grab the most recent subscription for the customer, any status. Prefer an
  // active/trialing one if present, otherwise fall back to the most recent so
  // we can still write past_due / canceled state.
  const subs = await s.subscriptions.list({ customer: customerId, status: "all", limit: 5 });
  const active = subs.data.find((x) => x.status === "active" || x.status === "trialing");
  const sub = active ?? subs.data[0] ?? null;

  if (!sub) {
    await q`
      UPDATE users SET plan = 'free', plan_status = NULL, plan_period_end = NULL,
             stripe_subscription_id = NULL
      WHERE id = ${user.id}
    `;
    return NextResponse.json({ ok: true, plan: "free", detail: "No Stripe subscription found for this customer." });
  }

  const priceId = sub.items.data[0]?.price?.id ?? null;
  const plan = planFromPriceId(priceId);
  const periodEnd = sub.items.data[0]?.current_period_end
    ? new Date(sub.items.data[0].current_period_end * 1000)
    : null;

  await q`
    UPDATE users SET
      plan = ${plan},
      plan_status = ${sub.status},
      plan_period_end = ${periodEnd?.toISOString() ?? null},
      stripe_customer_id = ${customerId},
      stripe_subscription_id = ${sub.id}
    WHERE id = ${user.id}
  `;

  return NextResponse.json({
    ok: true,
    plan,
    status: sub.status,
    periodEnd: periodEnd?.toISOString() ?? null,
    subscriptionId: sub.id,
  });
}
