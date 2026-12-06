import { NextResponse } from "next/server";
import { ensureSchema, sql } from "@/lib/db";
import { requireMfaVerifiedApi } from "@/lib/mfa-guard";
import { getHouseholdInitiator } from "@/lib/plans";
import { stripe, stripeConfigured } from "@/lib/stripe";

/**
 * POST /api/billing/resume
 *
 * Undo a pending cancellation: flips `cancel_at_period_end: false` on the
 * user's Stripe subscription so auto-renewal is restored. DB is updated
 * inline so the UI drops the "Cancels soon" badge immediately.
 *
 * Returns: { ok: true, status: string }
 *
 * Error codes: UNAUTHORIZED, MFA_REQUIRED, NO_STRIPE_KEY, INHERITED_PLAN,
 * NO_SUBSCRIPTION, NOT_CANCELING, STRIPE_ERROR.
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

  const initiator = await getHouseholdInitiator(user.id);
  if (initiator) {
    return NextResponse.json(
      {
        error: "Your plan is included in your household",
        code: "INHERITED_PLAN",
        detail: `${initiator.name} manages the household subscription — only they can resume it.`,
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
  if (!row?.plan_cancel_at_period_end) {
    return NextResponse.json(
      { error: "Subscription is not scheduled to cancel", code: "NOT_CANCELING" },
      { status: 400 },
    );
  }

  let updated;
  try {
    updated = await stripe().subscriptions.update(subId, {
      cancel_at_period_end: false,
    });
  } catch (e) {
    console.error("[billing/resume] stripe update failed:", e);
    return NextResponse.json(
      { error: "Could not resume with Stripe", code: "STRIPE_ERROR" },
      { status: 502 },
    );
  }

  const periodEndSec = updated.items.data[0]?.current_period_end ?? null;
  const endsAt = periodEndSec ? new Date(periodEndSec * 1000) : null;

  await q`
    UPDATE users SET
      plan_status = ${updated.status},
      plan_period_end = ${endsAt?.toISOString() ?? null},
      plan_cancel_at_period_end = FALSE
    WHERE id = ${user.id}
  `;

  return NextResponse.json({ ok: true, status: updated.status });
}
