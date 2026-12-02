import { NextResponse } from "next/server";
import Stripe from "stripe";
import { ensureSchema, sql } from "@/lib/db";
import { planFromPriceId, stripe, stripeConfigured, type PlanKey } from "@/lib/stripe";

/**
 * POST /api/billing/webhook
 * Stripe → server webhook. MUST verify the signature with STRIPE_WEBHOOK_SECRET
 * because the body is sensitive state that authorizes plan upgrades.
 *
 * Events handled:
 *  - checkout.session.completed    → promote the user (fallback — the sub events
 *                                     already cover this, kept for safety)
 *  - customer.subscription.created / .updated → write current plan + status
 *  - customer.subscription.deleted → downgrade to free
 *  - invoice.payment_failed        → mark plan_status = past_due (gating kicks in)
 */
export async function POST(request: Request) {
  if (!stripeConfigured()) {
    return NextResponse.json({ error: "Billing not configured" }, { status: 503 });
  }
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "Webhook secret missing" }, { status: 503 });
  }

  const sig = request.headers.get("stripe-signature");
  if (!sig) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  const raw = await request.text();
  const s = stripe();
  let event: Stripe.Event;
  try {
    event = s.webhooks.constructEvent(raw, sig, secret);
  } catch (e) {
    return NextResponse.json({ error: `Signature verification failed: ${(e as Error).message}` }, { status: 400 });
  }

  await ensureSchema();
  const q = sql();

  async function applySubscription(sub: Stripe.Subscription) {
    const priceId = sub.items.data[0]?.price?.id ?? null;
    const plan: PlanKey = planFromPriceId(priceId);
    const periodEnd = sub.items.data[0]?.current_period_end
      ? new Date(sub.items.data[0].current_period_end * 1000)
      : null;
    const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
    const userId = sub.metadata?.user_id ? Number(sub.metadata.user_id) : null;
    const cancelAtPeriodEnd = Boolean(sub.cancel_at_period_end);

    if (userId) {
      await q`
        UPDATE users SET
          plan = ${plan},
          plan_status = ${sub.status},
          plan_period_end = ${periodEnd?.toISOString() ?? null},
          plan_cancel_at_period_end = ${cancelAtPeriodEnd},
          stripe_customer_id = ${customerId},
          stripe_subscription_id = ${sub.id}
        WHERE id = ${userId}
      `;
    } else {
      // No user_id in metadata — fall back to matching on customer_id.
      await q`
        UPDATE users SET
          plan = ${plan},
          plan_status = ${sub.status},
          plan_period_end = ${periodEnd?.toISOString() ?? null},
          plan_cancel_at_period_end = ${cancelAtPeriodEnd},
          stripe_subscription_id = ${sub.id}
        WHERE stripe_customer_id = ${customerId}
      `;
    }
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.mode === "subscription" && typeof session.subscription === "string") {
          const sub = await s.subscriptions.retrieve(session.subscription);
          await applySubscription(sub);
        }
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated": {
        await applySubscription(event.data.object as Stripe.Subscription);
        break;
      }
      case "customer.subscription.deleted": {
        const sub = event.data.object as Stripe.Subscription;
        const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
        await q`
          UPDATE users SET
            plan = 'free',
            plan_status = ${sub.status},
            plan_period_end = NULL,
            plan_cancel_at_period_end = FALSE,
            stripe_subscription_id = NULL
          WHERE stripe_customer_id = ${customerId}
        `;
        break;
      }
      case "invoice.payment_failed": {
        const inv = event.data.object as Stripe.Invoice;
        const customerId = typeof inv.customer === "string" ? inv.customer : inv.customer?.id;
        if (customerId) {
          await q`
            UPDATE users SET plan_status = 'past_due'
            WHERE stripe_customer_id = ${customerId}
          `;
        }
        break;
      }
      default:
        // Unhandled events are fine — Stripe just needs a 200.
        break;
    }
  } catch (e) {
    // Never leak the raw error to Stripe (or any third party replaying this
    // webhook URL) — it can expose DB schema, table names, env state. Log
    // server-side only; respond with a generic message so Stripe will retry.
    console.error("[billing/webhook] processing failed:", e);
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
