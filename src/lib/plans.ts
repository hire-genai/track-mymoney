import { ensureSchema, sql } from "./db";
import type { PlanKey } from "./stripe";

export interface UserPlan {
  plan: PlanKey;
  status: string | null;
  periodEnd: Date | null;
  /** Stripe `cancel_at_period_end` on the active sub — true when the user has
   *  cancelled but paid access continues until `periodEnd`. */
  cancelAtPeriodEnd: boolean;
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
  receiptsPerPeriod: number | null;   // null = unlimited
  monthlyLlmBudgetUsd: number | null; // null = no $ cap
  maxStatementBytes: number;          // per-file cap for statements
  maxReceiptBytes: number;            // per-file cap for receipts
  periodDays: number | null;          // null = no reset (Free is one-time total)
  features: {
    manualTxns: boolean;
    actionPlan: boolean;
    goals: boolean;
    household: boolean;
    aiAdviser: boolean;
  };
}

const MB = 1024 * 1024;
const KB = 1024;

function numEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw == null || raw === "") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

/**
 * File-size caps. Overridable via env (KB). Also mirrored to
 * NEXT_PUBLIC_* so the client picker can pre-check without a round-trip.
 */
export const MAX_PDF_BYTES =
  Math.round(numEnv("NEXT_PUBLIC_MAX_PDF_KB", 500)) * KB;
// Receipt images are server-side downsized to ≤1000 KB by
// `preprocessReceiptImage` before the vision call, so we accept generous
// phone-camera originals here (default 20 MB). Env still overridable.
export const MAX_IMAGE_BYTES =
  Math.round(numEnv("NEXT_PUBLIC_MAX_IMAGE_KB", 20480)) * KB;

/**
 * Plan limits — overridable via env. Any env var left unset falls back to the
 * literal default below. Env knobs (all optional):
 *   STATEMENTS_FREE, STATEMENTS_PRO_MONTHLY, STATEMENTS_PRO_ANNUAL
 *   RECEIPTS_FREE,   RECEIPTS_PRO_MONTHLY,   RECEIPTS_PRO_ANNUAL
 *   LLM_BUDGET_FREE_USD, LLM_BUDGET_PRO_MONTHLY_USD, LLM_BUDGET_PRO_ANNUAL_USD
 */
export const PLAN_LIMITS: Record<PlanKey, PlanLimits> = {
  free: {
    statementsPerPeriod: numEnv("STATEMENTS_FREE", 1),
    receiptsPerPeriod: numEnv("RECEIPTS_FREE", 10),
    monthlyLlmBudgetUsd: numEnv("LLM_BUDGET_FREE_USD", 0.10),
    maxStatementBytes: 10 * MB,
    maxReceiptBytes: 4 * MB,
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
    statementsPerPeriod: numEnv("STATEMENTS_PRO_MONTHLY", 5),
    receiptsPerPeriod: numEnv("RECEIPTS_PRO_MONTHLY", 60),
    monthlyLlmBudgetUsd: numEnv("LLM_BUDGET_PRO_MONTHLY_USD", 1.00),
    maxStatementBytes: 10 * MB,
    maxReceiptBytes: 4 * MB,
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
    // Pro Annual mirrors monthly caps on a rolling 30-day window — gives 12× pool naturally.
    statementsPerPeriod: numEnv("STATEMENTS_PRO_ANNUAL", 5),
    receiptsPerPeriod: numEnv("RECEIPTS_PRO_ANNUAL", 60),
    monthlyLlmBudgetUsd: numEnv("LLM_BUDGET_PRO_ANNUAL_USD", 1.00),
    maxStatementBytes: 10 * MB,
    maxReceiptBytes: 4 * MB,
    periodDays: 30,
    features: {
      manualTxns: true,
      actionPlan: true,
      goals: true,
      household: true,
      aiAdviser: true,
    },
  },
};

export type DocKind = "statement" | "receipt";

/**
 * `plan_status` values from Stripe that mean the user still has paid access.
 * `trialing` is included so trial subs work if you add them later.
 */
const ACTIVE_STATUSES = new Set(["active", "trialing"]);

interface RawPlanRow {
  plan: string;
  plan_status: string | null;
  plan_period_end: string | null;
  plan_cancel_at_period_end: boolean | null;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
}

function resolvePlan(r: RawPlanRow | undefined): { plan: PlanKey; status: string | null; periodEnd: Date | null; cancelAtPeriodEnd: boolean } {
  if (!r) return { plan: "free", status: null, periodEnd: null, cancelAtPeriodEnd: false };
  const planIsPaid = r.plan === "pro_monthly" || r.plan === "pro_annual";
  const stillActive = planIsPaid && r.plan_status != null && ACTIVE_STATUSES.has(r.plan_status);
  const effective: PlanKey = stillActive
    ? (r.plan as PlanKey)
    : (planIsPaid ? "free" : (r.plan as PlanKey));
  return {
    plan: effective,
    status: r.plan_status,
    periodEnd: r.plan_period_end ? new Date(r.plan_period_end) : null,
    cancelAtPeriodEnd: Boolean(r.plan_cancel_at_period_end),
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
    SELECT plan, plan_status, plan_period_end, plan_cancel_at_period_end, stripe_customer_id, stripe_subscription_id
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
      cancelAtPeriodEnd: ownResolved.cancelAtPeriodEnd,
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
    cancelAtPeriodEnd: init.cancelAtPeriodEnd,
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
  return countDocsForPeriod(userId, plan, "statement");
}

/**
 * Count imports of a given kind in the plan's period window.
 *
 * INVARIANT: this count MUST include soft-deleted rows (no `deleted_at IS NULL`
 * filter). If deleting a document decremented the quota, a free user could
 * delete-then-upload in a loop and never hit the limit. Soft-deleted rows stay
 * on the ledger so the counter is monotonic within a period.
 */
export async function countDocsForPeriod(userId: number, plan: PlanKey, kind: DocKind): Promise<number> {
  await ensureSchema();
  const q = sql();
  const limits = PLAN_LIMITS[plan];
  if (limits.periodDays == null) {
    const rows = (await q`
      SELECT COUNT(*)::int AS n FROM imports
      WHERE user_id = ${userId} AND kind = ${kind}
      -- intentional: no deleted_at filter; deletes must not refund quota
    `) as unknown as Array<{ n: number }>;
    return rows[0]?.n ?? 0;
  }
  const rows = (await q`
    SELECT COUNT(*)::int AS n FROM imports
    WHERE user_id = ${userId}
      AND kind = ${kind}
      AND created_at >= NOW() - (${limits.periodDays} || ' days')::interval
      -- intentional: no deleted_at filter; deletes must not refund quota
  `) as unknown as Array<{ n: number }>;
  return rows[0]?.n ?? 0;
}

/**
 * Sum LLM $ spend for the user over the plan's period window.
 * Pulls from the llm_usage ledger. Free (periodDays=null) sums lifetime.
 */
export async function sumLlmSpendForPeriod(userId: number, plan: PlanKey): Promise<number> {
  await ensureSchema();
  const q = sql();
  const limits = PLAN_LIMITS[plan];
  const rows = limits.periodDays == null
    ? (await q`SELECT COALESCE(SUM(cost_usd), 0)::float AS s FROM llm_usage WHERE user_id = ${userId}`) as unknown as Array<{ s: number }>
    : (await q`
        SELECT COALESCE(SUM(cost_usd), 0)::float AS s FROM llm_usage
        WHERE user_id = ${userId}
          AND created_at >= NOW() - (${limits.periodDays} || ' days')::interval
      `) as unknown as Array<{ s: number }>;
  return Number(rows[0]?.s ?? 0);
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
  const dq = await checkDocQuota(userId, "statement");
  return { used: dq.used, limit: dq.limit, ok: dq.ok, plan: dq.plan };
}

export interface DocQuota {
  used: number;
  limit: number | null;
  ok: boolean;
  plan: PlanKey;
  kind: DocKind;
  resetsAt: string | null;
}

/** Check whether the user can upload one more document of the given kind. */
export async function checkDocQuota(userId: number, kind: DocKind): Promise<DocQuota> {
  const p = await getUserPlan(userId);
  const limits = PLAN_LIMITS[p.plan];
  const limit = kind === "statement" ? limits.statementsPerPeriod : limits.receiptsPerPeriod;
  const resetsAt = computeResetsAt(limits.periodDays);
  if (limit == null) {
    return { used: 0, limit: null, ok: true, plan: p.plan, kind, resetsAt };
  }
  const used = await countDocsForPeriod(userId, p.plan, kind);
  return { used, limit, ok: used < limit, plan: p.plan, kind, resetsAt };
}

export interface LlmBudget {
  usedUsd: number;
  limitUsd: number | null;
  ok: boolean;
  plan: PlanKey;
  resetsAt: string | null;
}

/** Check whether the user is still inside their per-period LLM $ budget. */
export async function checkLlmBudget(userId: number): Promise<LlmBudget> {
  const p = await getUserPlan(userId);
  const limits = PLAN_LIMITS[p.plan];
  const resetsAt = computeResetsAt(limits.periodDays);
  if (limits.monthlyLlmBudgetUsd == null) {
    return { usedUsd: 0, limitUsd: null, ok: true, plan: p.plan, resetsAt };
  }
  const usedUsd = await sumLlmSpendForPeriod(userId, p.plan);
  return {
    usedUsd,
    limitUsd: limits.monthlyLlmBudgetUsd,
    ok: usedUsd < limits.monthlyLlmBudgetUsd,
    plan: p.plan,
    resetsAt,
  };
}

function computeResetsAt(periodDays: number | null): string | null {
  if (periodDays == null) return null;
  return new Date(Date.now() + periodDays * 24 * 60 * 60 * 1000).toISOString();
}
