import { NextResponse } from "next/server";
import Stripe from "stripe";
import { getSessionUser } from "@/lib/auth";
import { priceIdFor, stripe, stripeConfigured, type PlanKey } from "@/lib/stripe";

/**
 * POST /api/billing/coupon/preview
 * Body: { plan: "pro_monthly" | "pro_annual", code: string }
 * Validates a Stripe promotion code against the selected plan's price and
 * returns the pre- and post-discount amount so the UI can show
 * "You pay X instead of Y".
 */
export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }
  if (!stripeConfigured()) {
    return NextResponse.json(
      { error: "Billing not configured", code: "NO_STRIPE_KEY" },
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
  if (!code) {
    return NextResponse.json({ error: "Enter a coupon code", code: "EMPTY_CODE" }, { status: 400 });
  }

  const priceId = priceIdFor(plan);
  if (!priceId) {
    return NextResponse.json({ error: "Price not configured", code: "NO_PRICE_ID" }, { status: 503 });
  }

  try {
    const s = stripe();

    const price = await s.prices.retrieve(priceId);
    const originalAmount = price.unit_amount ?? 0;
    const currency = price.currency;

    const list = await s.promotionCodes.list({
      code,
      active: true,
      limit: 1,
      expand: ["data.promotion.coupon"],
    });
    const promo = list.data[0];
    if (!promo) {
      return NextResponse.json(
        { error: "Coupon not found or inactive", code: "INVALID_CODE" },
        { status: 404 },
      );
    }

    if (promo.expires_at && promo.expires_at * 1000 < Date.now()) {
      return NextResponse.json({ error: "Coupon expired", code: "EXPIRED" }, { status: 400 });
    }
    if (promo.max_redemptions != null && promo.times_redeemed >= promo.max_redemptions) {
      return NextResponse.json({ error: "Coupon fully redeemed", code: "MAX_REDEEMED" }, { status: 400 });
    }

    const couponField = promo.promotion?.coupon;
    if (!couponField || typeof couponField === "string") {
      return NextResponse.json({ error: "Coupon no longer valid", code: "INVALID_COUPON" }, { status: 400 });
    }
    const coupon = couponField;
    if (!coupon.valid) {
      return NextResponse.json({ error: "Coupon no longer valid", code: "INVALID_COUPON" }, { status: 400 });
    }

    // Enforce product/price restrictions if Stripe-side scope says so.
    const appliesTo = coupon.applies_to?.products;
    const productId = typeof price.product === "string" ? price.product : price.product.id;
    if (appliesTo && appliesTo.length > 0 && !appliesTo.includes(productId)) {
      return NextResponse.json(
        { error: "Coupon not valid for this plan", code: "WRONG_PLAN" },
        { status: 400 },
      );
    }

    let discountedAmount = originalAmount;
    let discountLabel = "";
    if (coupon.percent_off != null) {
      discountedAmount = Math.max(0, Math.round(originalAmount * (1 - coupon.percent_off / 100)));
      discountLabel = `${coupon.percent_off}% off`;
    } else if (coupon.amount_off != null) {
      discountedAmount = Math.max(0, originalAmount - coupon.amount_off);
      const money = (coupon.amount_off / 100).toFixed(2);
      discountLabel = `${money} ${coupon.currency?.toUpperCase() ?? currency.toUpperCase()} off`;
    }

    let durationLabel = "Forever";
    if (coupon.duration === "once") durationLabel = "First payment only";
    else if (coupon.duration === "repeating" && coupon.duration_in_months) {
      durationLabel = `First ${coupon.duration_in_months} month${coupon.duration_in_months > 1 ? "s" : ""}`;
    }

    return NextResponse.json({
      valid: true,
      code: promo.code,
      promoId: promo.id,
      originalAmount,
      discountedAmount,
      currency,
      discountLabel,
      durationLabel,
    });
  } catch (e) {
    const err = e as Stripe.errors.StripeError & { message?: string };
    return NextResponse.json(
      { error: "Could not validate coupon", code: err.code || "STRIPE_ERROR", detail: err.message },
      { status: 500 },
    );
  }
}
