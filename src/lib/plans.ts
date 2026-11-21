import { ensureSchema, sql } from "./db";
import type { PlanKey } from "./stripe";

export interface UserPlan {
  plan: PlanKey;
  status: string | null;
  periodEnd: Date | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  /** Set when the plan is inherited from a household initiator. */
  inheritedFromUserId: number | null;
  inheritedFromName: string | null;
  /** The user's own paid-sub status (independent of inheritance) — used to
   *  warn partner-side users who still have a personal sub billing them. */
  ownStripeSubscriptionId: string | null;
  ownPlan: PlanKey;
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

interface RawPlanRow {
  plan: string;
  plan_status: string | null;
  plan_period_end: string | null;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
}

function resolvePlan(r: RawPlanRow | undefined): { plan: PlanKey; status: string | null; periodEnd: Date | null } {
  if (!r) return { plan: "free", status: null, periodEnd: null };
  const planIsPaid = r.plan === "pro_monthly" || r.plan === "pro_annual";
  const stillActive = planIsPaid && r.plan_status != null && ACTIVE_STATUSES.has(r.plan_status);
  const effective: PlanKey = stillActive
    ? (r.plan as PlanKey)
    : (planIsPaid ? "free" : (r.plan as PlanKey));
  return {
    plan: effective,
    status: r.plan_status,
    periodEnd: r.plan_period_end ? new Date(r.plan_period_end) : null,
  };
}

/**
 * If this user is on the partner-side of an active household (they accepted
 * an invite that hasn't been revoked), return the initiator's id + name.
 * Otherwise null.
 */
export async function getHouseholdInitiator(userId: number): Promise<{ id: number; name: string } | null> {
  await ensureSchema();
  const q = sql();
  const rows = (await q`
    SELECT i.from_user_id AS id, u.name
    FROM users me
    JOIN partner_invites i ON LOWER(i.to_email) = LOWER(me.email)
    JOIN users u ON u.id = i.from_user_id
    WHERE me.id = ${userId}
      AND me.partner_user_id = i.from_user_id
      AND i.accepted_at IS NOT NULL
      AND i.revoked_at IS NULL
    ORDER BY i.accepted_at DESC
    LIMIT 1
  `) as unknown as Array<{ id: number; name: string }>;
  return rows[0] ?? null;
}

/**
 * Read the effective subscription for a user. If the user is partner-side of
 * a household, the effective plan is inherited from the initiator; the user's
 * own plan/stripe fields are returned separately so the UI can warn about a
 * legacy personal subscription that is still billing.
 */
export async function getUserPlan(userId: number): Promise<UserPlan> {
  await ensureSchema();
  const q = sql();
  const rows = (await q`
    SELECT plan, plan_status, plan_period_end, stripe_customer_id, stripe_subscription_id
    FROM users WHERE id = ${userId}
  `) as unknown as Array<RawPlanRow>;
  const own = rows[0];
  const ownResolved = resolvePlan(own);

  const initiator = await getHouseholdInitiator(userId);
  if (!initiator) {
    return {
      plan: ownResolved.plan,
      status: ownResolved.status,
      periodEnd: ownResolved.periodEnd,
      stripeCustomerId: own?.stripe_customer_id ?? null,
      stripeSubscriptionId: own?.stripe_subscription_id ?? null,
      inheritedFromUserId: null,
      inheritedFromName: null,
      ownStripeSubscriptionId: own?.stripe_subscription_id ?? null,
      ownPlan: ownResolved.plan,
    };
  }

  const initRows = (await q`
    SELECT plan, plan_status, plan_period_end, stripe_customer_id, stripe_subscription_id
    FROM users WHERE id = ${initiator.id}
  `) as unknown as Array<RawPlanRow>;
  const init = resolvePlan(initRows[0]);
  return {
    plan: init.plan,
    status: init.status,
    periodEnd: init.periodEnd,
    stripeCustomerId: own?.stripe_customer_id ?? null,
    stripeSubscriptionId: own?.stripe_subscription_id ?? null,
    inheritedFromUserId: initiator.id,
    inheritedFromName: initiator.name,
    ownStripeSubscriptionId: own?.stripe_subscription_id ?? null,
    ownPlan: ownResolved.plan,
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

export type FeatureKey = keyof PlanLimits["features"];

/**
 * Check whether the user's effective plan unlocks a given feature. Honors
 * household inheritance — a member of a household on a pro initiator's plan
 * gets the initiator's features.
 */
export async function hasFeature(userId: number, feature: FeatureKey): Promise<boolean> {
  const p = await getUserPlan(userId);
  return PLAN_LIMITS[p.plan].features[feature];
}

/**
 * Guard for API routes — returns the effective plan if the feature is on,
 * or a human label of the plan that's blocking (for the error detail).
 */
export async function requireFeature(
  userId: number,
  feature: FeatureKey,
): Promise<{ ok: true; plan: PlanKey } | { ok: false; plan: PlanKey; required: "pro_monthly" | "pro_annual" }> {
  const p = await getUserPlan(userId);
  if (PLAN_LIMITS[p.plan].features[feature]) return { ok: true, plan: p.plan };
  // AI Adviser requires Annual; everything else is on from Pro Monthly.
  const required: "pro_monthly" | "pro_annual" = feature === "aiAdviser" ? "pro_annual" : "pro_monthly";
  return { ok: false, plan: p.plan, required };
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
