import Stripe from "stripe";
import { ensureSchema, sql } from "@/lib/db";
import { planFromPriceId, stripe, stripeConfigured } from "@/lib/stripe";

export interface ReconcileResult {
  skipped: boolean;
  updated?: boolean;
  note?: string;
}

/**
 * Pull the user's latest subscription from Stripe and write it to the DB.
 * Idempotent, safe to call on every /profile load. Covers the common case
 * where the webhook didn't deliver (local dev without `stripe listen`, or
 * a dropped event in prod).
 */
export async function reconcileUserBilling(userId: number): Promise<ReconcileResult> {
  if (!stripeConfigured()) return { skipped: true, note: "stripe-not-configured" };
  await ensureSchema();
  const q = sql();

  const [row] = (await q`
    SELECT stripe_customer_id, stripe_subscription_id, plan, plan_status
    FROM users WHERE id = ${userId}
  `) as unknown as Array<{
    stripe_customer_id: string | null;
    stripe_subscription_id: string | null;
    plan: string;
    plan_status: string | null;
  }>;
  if (!row?.stripe_customer_id) return { skipped: true, note: "no-customer" };

  const s = stripe();
  let sub: Stripe.Subscription | null = null;
  try {
    const list = await s.subscriptions.list({
      customer: row.stripe_customer_id,
      status: "all",
      limit: 5,
    });
    const active = list.data.find((x) => x.status === "active" || x.status === "trialing");
    sub = active ?? list.data[0] ?? null;
  } catch {
    return { skipped: true, note: "stripe-list-failed" };
  }

  if (!sub) {
    if (row.plan !== "free" || row.plan_status !== null || row.stripe_subscription_id !== null) {
      await q`
        UPDATE users SET
          plan = 'free',
          plan_status = NULL,
          plan_period_end = NULL,
          plan_cancel_at_period_end = FALSE,
          stripe_subscription_id = NULL
        WHERE id = ${userId}
      `;
      return { skipped: false, updated: true, note: "cleared" };
    }
    return { skipped: false, updated: false };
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
      plan_cancel_at_period_end = ${Boolean(sub.cancel_at_period_end)},
      stripe_subscription_id = ${sub.id}
    WHERE id = ${userId}
  `;
  return { skipped: false, updated: true };
}
