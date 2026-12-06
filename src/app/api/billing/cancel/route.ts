import { NextResponse } from "next/server";
import { ensureSchema, sql } from "@/lib/db";
import { requireMfaVerifiedApi } from "@/lib/mfa-guard";
import { getHouseholdInitiator } from "@/lib/plans";
import { stripe, stripeConfigured } from "@/lib/stripe";

/**
 * POST /api/billing/cancel
 *
 * In-app "Cancel subscription". Flips `cancel_at_period_end: true` on the
 * user's Stripe subscription so they keep access until the end of the paid
 * period, then auto-downgrades. The local DB is updated inline — the UI
 * reflects the pending-cancel state immediately, without waiting for the
 * Stripe webhook to fire (which may be delayed or unavailable in dev).
 *
 * Returns: { ok: true, endsAt: ISO | null, status: string }
 *
 * Error codes: UNAUTHORIZED, MFA_REQUIRED, NO_STRIPE_KEY, INHERITED_PLAN,
 * NO_SUBSCRIPTION, ALREADY_CANCELING, STRIPE_ERROR.
 */
export async function POST() {
  const gate = await requireMfaVerifiedApi();
  if ("response" in gate) return gate.response;
  const { user } = gate;

  if (!stripeConfigured()) {
    return NextResponse.json(
      { error: "Billing not configured", code: "NO_STRIPE_KEY" },
      { status: 503 },
    );
  }

  // Household partner-side members don't own the subscription — only the
  // initiator can cancel. Mirror the portal route's behaviour.
  const initiator = await getHouseholdInitiator(user.id);
  if (initiator) {
    return NextResponse.json(
      {
        error: "Your plan is included in your household",
        code: "INHERITED_PLAN",
        detail: `${initiator.name} manages the household subscription — only they can cancel it.`,
      },
      { status: 403 },
    );
  }

  await ensureSchema();
  const q = sql();
  const [row] = (await q`
    SELECT stripe_subscription_id, plan_cancel_at_period_end
    FROM users WHERE id = ${user.id}
  `) as unknown as Array<{
    stripe_subscription_id: string | null;
    plan_cancel_at_period_end: boolean | null;
  }>;

  const subId = row?.stripe_subscription_id;
  if (!subId) {
    return NextResponse.json(
      { error: "No active subscription", code: "NO_SUBSCRIPTION" },
      { status: 400 },
    );
  }
  if (row?.plan_cancel_at_period_end) {
    return NextResponse.json(
      { error: "Subscription is already scheduled to cancel", code: "ALREADY_CANCELING" },
      { status: 400 },
    );
  }

  let updated;
  try {
    updated = await stripe().subscriptions.update(subId, {
      cancel_at_period_end: true,
    });
  } catch (e) {
    // Never leak the raw Stripe error — it can include ids / account state.
    console.error("[billing/cancel] stripe update failed:", e);
    return NextResponse.json(
      { error: "Could not cancel with Stripe", code: "STRIPE_ERROR" },
      { status: 502 },
    );
  }

  const periodEndSec = updated.items.data[0]?.current_period_end ?? null;
  const endsAt = periodEndSec ? new Date(periodEndSec * 1000) : null;

  await q`
    UPDATE users SET
      plan_status = ${updated.status},
      plan_period_end = ${endsAt?.toISOString() ?? null},
      plan_cancel_at_period_end = TRUE
    WHERE id = ${user.id}
  `;

  return NextResponse.json({
    ok: true,
    endsAt: endsAt?.toISOString() ?? null,
    status: updated.status,
  });
}
