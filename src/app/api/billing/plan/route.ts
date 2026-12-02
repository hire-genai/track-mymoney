import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, sql } from "@/lib/db";
import { checkUploadQuota, getUserPlan, PLAN_LIMITS } from "@/lib/plans";
import { planFromPriceId, stripe, stripeConfigured } from "@/lib/stripe";

/**
 * GET /api/billing/plan
 * Returns the current user's effective plan, status, period end, and the
 * remaining statement upload quota for the current billing period.
 *
 * Self-heal: if the user is showing Free but the webhook may not have arrived
 * (common on localhost without the Stripe CLI listener), we quietly query
 * Stripe for their latest subscription and write it back before responding.
 */
export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  let plan = await getUserPlan(user.id);

  // Self-heal — only when Stripe is configured and the local row looks like
  // it might be stale (user says they paid but we still see Free). Skip when
  // the plan is inherited from a household initiator — self-heal targets the
  // user's own Stripe customer, not the initiator's.
  if (plan.plan === "free" && plan.inheritedFromUserId == null && stripeConfigured()) {
    try {
      await ensureSchema();
      const q = sql();
      const s = stripe();
      let customerId = plan.stripeCustomerId;
      if (!customerId) {
        const list = await s.customers.list({ email: user.email.toLowerCase(), limit: 1 });
        customerId = list.data[0]?.id ?? null;
      }
      if (customerId) {
        const subs = await s.subscriptions.list({ customer: customerId, status: "all", limit: 5 });
        const sub = subs.data.find((x) => x.status === "active" || x.status === "trialing");
        if (sub) {
          const priceId = sub.items.data[0]?.price?.id ?? null;
          const newPlan = planFromPriceId(priceId);
          const periodEnd = sub.items.data[0]?.current_period_end
            ? new Date(sub.items.data[0].current_period_end * 1000)
            : null;
          await q`
            UPDATE users SET
              plan = ${newPlan},
              plan_status = ${sub.status},
              plan_period_end = ${periodEnd?.toISOString() ?? null},
              plan_cancel_at_period_end = ${Boolean(sub.cancel_at_period_end)},
              stripe_customer_id = ${customerId},
              stripe_subscription_id = ${sub.id}
            WHERE id = ${user.id}
          `;
          plan = await getUserPlan(user.id);
        }
      }
    } catch (e) {
      console.error("[billing/plan] self-heal failed", (e as Error).message);
      // Fall through — original plan response still goes out.
    }
  }

  const quota = await checkUploadQuota(user.id);
  const features = PLAN_LIMITS[plan.plan].features;
  return NextResponse.json({
    plan: plan.plan,
    status: plan.status,
    periodEnd: plan.periodEnd?.toISOString() ?? null,
    cancelAtPeriodEnd: plan.cancelAtPeriodEnd,
    hasCustomer: Boolean(plan.stripeCustomerId),
    hasSubscription: Boolean(plan.stripeSubscriptionId),
    uploads: { used: quota.used, limit: quota.limit, remaining: quota.limit == null ? null : Math.max(0, quota.limit - quota.used) },
    features,
    inheritedFrom: plan.inheritedFromUserId
      ? { userId: plan.inheritedFromUserId, name: plan.inheritedFromName }
      : null,
    hasOwnSubscription: Boolean(plan.ownStripeSubscriptionId),
  });
}
