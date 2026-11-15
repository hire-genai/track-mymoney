import { ensureSchema, sql } from "./db";
import type { PlanKey } from "./stripe";

export interface UserPlan {
  plan: PlanKey;
  status: string | null;
  periodEnd: Date | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
}

export interface PlanLimits {
  statementsPerPeriod: number | null; // null = unlimited
  periodDays: number | null;          // null = no reset (Free is one-time total)
  features: {
    manualTxns: boolean;
    actionPlan: boolean;
    goals: boolean;
    household: boolean;
    aiAdviser: boolean;
  };
}

export const PLAN_LIMITS: Record<PlanKey, PlanLimits> = {
  free: {
    statementsPerPeriod: 1,
    periodDays: null, // one-time total, no reset
    features: {
      manualTxns: false,
      actionPlan: false,
      goals: false,
      household: false,
      aiAdviser: false,
    },
  },
  pro_monthly: {
    statementsPerPeriod: 5,
    periodDays: 30,
    features: {
      manualTxns: true,
      actionPlan: true,
      goals: true,
      household: true,
      aiAdviser: false,
    },
  },
  pro_annual: {
    statementsPerPeriod: null, // unlimited
    periodDays: null,
    features: {
      manualTxns: true,
      actionPlan: true,
      goals: true,
      household: true,
      aiAdviser: true,
    },
  },
};

/**
 * `plan_status` values from Stripe that mean the user still has paid access.
 * `trialing` is included so trial subs work if you add them later.
 */
const ACTIVE_STATUSES = new Set(["active", "trialing"]);

/** Read the raw subscription row for a user. Returns Free defaults if columns are NULL. */
export async function getUserPlan(userId: number): Promise<UserPlan> {
  await ensureSchema();
  const q = sql();
  const rows = (await q`
    SELECT plan, plan_status, plan_period_end, stripe_customer_id, stripe_subscription_id
    FROM users WHERE id = ${userId}
  `) as unknown as Array<{
    plan: string;
    plan_status: string | null;
    plan_period_end: string | null;
    stripe_customer_id: string | null;
    stripe_subscription_id: string | null;
  }>;
  const r = rows[0];
  if (!r) {
    return { plan: "free", status: null, periodEnd: null, stripeCustomerId: null, stripeSubscriptionId: null };
  }
  // If Stripe says the sub is not active, the user effectively has Free access
  // even if the `plan` column still says pro — we don't downgrade the column
  // automatically (the webhook does), but we gate features defensively here.
  const planIsPaid = r.plan === "pro_monthly" || r.plan === "pro_annual";
  const stillActive = planIsPaid && r.plan_status != null && ACTIVE_STATUSES.has(r.plan_status);
  const effectivePlan: PlanKey = stillActive
    ? (r.plan as PlanKey)
    : (planIsPaid ? "free" : (r.plan as PlanKey));
  return {
    plan: effectivePlan,
    status: r.plan_status,
    periodEnd: r.plan_period_end ? new Date(r.plan_period_end) : null,
    stripeCustomerId: r.stripe_customer_id,
    stripeSubscriptionId: r.stripe_subscription_id,
  };
}

/**
 * Count statement imports the user has created for the current billing period.
 * - Free: lifetime count (periodDays is null).
 * - Pro Monthly: trailing 30 days.
 */
export async function countStatementsForPeriod(userId: number, plan: PlanKey): Promise<number> {
  await ensureSchema();
  const q = sql();
  const limits = PLAN_LIMITS[plan];
  if (limits.periodDays == null) {
    const rows = (await q`SELECT COUNT(*)::int AS n FROM imports WHERE user_id = ${userId}`) as unknown as Array<{ n: number }>;
    return rows[0]?.n ?? 0;
  }
  const rows = (await q`
    SELECT COUNT(*)::int AS n FROM imports
    WHERE user_id = ${userId}
      AND created_at >= NOW() - (${limits.periodDays} || ' days')::interval
  `) as unknown as Array<{ n: number }>;
  return rows[0]?.n ?? 0;
}

export interface UploadQuota {
  used: number;
  limit: number | null; // null = unlimited
  ok: boolean;
  plan: PlanKey;
}

/** Check whether the user can upload one more statement right now. */
export async function checkUploadQuota(userId: number): Promise<UploadQuota> {
  const p = await getUserPlan(userId);
  const limits = PLAN_LIMITS[p.plan];
  if (limits.statementsPerPeriod == null) {
    return { used: 0, limit: null, ok: true, plan: p.plan };
  }
  const used = await countStatementsForPeriod(userId, p.plan);
  return {
    used,
    limit: limits.statementsPerPeriod,
    ok: used < limits.statementsPerPeriod,
    plan: p.plan,
  };
}
