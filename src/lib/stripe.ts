import Stripe from "stripe";

let cached: Stripe | null = null;

export function stripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}

export function stripe(): Stripe {
  if (cached) return cached;
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is not configured");
  cached = new Stripe(key, { apiVersion: "2025-10-29.clover" as Stripe.LatestApiVersion });
  return cached;
}

export type PlanKey = "free" | "pro_monthly" | "pro_annual";

interface PriceEnv {
  pro_monthly: string | undefined;
  pro_annual: string | undefined;
}

export function priceEnv(): PriceEnv {
  return {
    pro_monthly: process.env.STRIPE_PRICE_MONTHLY,
    pro_annual: process.env.STRIPE_PRICE_ANNUAL,
  };
}

/** Resolve a Stripe Price ID for a selected plan; null for `free`. */
export function priceIdFor(plan: PlanKey): string | null {
  const env = priceEnv();
  if (plan === "pro_monthly") return env.pro_monthly ?? null;
  if (plan === "pro_annual") return env.pro_annual ?? null;
  return null;
}

/** Map a Stripe price id back to our plan key — used by the webhook. */
export function planFromPriceId(priceId: string | null | undefined): PlanKey {
  if (!priceId) return "free";
  const env = priceEnv();
  if (priceId === env.pro_monthly) return "pro_monthly";
  if (priceId === env.pro_annual) return "pro_annual";
  return "free";
}

export function appBaseUrl(): string {
  const explicit = process.env.NEXT_PUBLIC_APP_URL;
  if (explicit) return explicit;
  const vercel = process.env.VERCEL_URL;
  if (vercel) return vercel.startsWith("http") ? vercel : `https://${vercel}`;
  return "http://localhost:3000";
}
