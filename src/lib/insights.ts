import { BUCKET_RATIOS, toBudgetBucket, type BucketKey } from "@/lib/finance-data";
import type { Transaction } from "@/lib/types";

export interface CategoryCut {
  /** Sub-category name, e.g. "Subscriptions & apps". */
  sub: string;
  /** Spend this month, in the active month currency. */
  amount: number;
  /** Share of the bucket's total spend (0-1). */
  share: number;
  /** Transaction count. */
  count: number;
}

export interface BucketInsight {
  bucket: BucketKey;
  actual: number;
  target: number;
  pct: number;
  /** "ok" = within tolerance; "over" / "under" = outside it. */
  status: "ok" | "over" | "under";
  topCuts: CategoryCut[];
}

export type HealthBand = "excellent" | "good" | "fair" | "attention";

export interface HealthCheck {
  score: number;
  band: HealthBand;
  savingsRate: number;
  savingsTargetRate: number;
  /** Short one-line summary of the month. */
  headline: string;
  /** Up to 4 actionable advice points, already ordered by impact. */
  actions: Array<{ id: string; text: string; bucket: BucketKey | "savings-goal"; impact: number }>;
}

export interface InsightsModel {
  month: string;
  income: number;
  totalSpend: number;
  buckets: Record<BucketKey, BucketInsight>;
  /** Flat convenience lists. */
  fixedCut: CategoryCut[];
  wantsCut: CategoryCut[];
  health: HealthCheck;
}

/**
 * Compact structured JSON that the (future) Insights-scoped advisor will send
 * to the LLM. Capped and pre-aggregated so it never includes raw transactions.
 */
export interface InsightsContext {
  month: string;
  income: number;
  savingsRate: number;
  savingsTargetRate: number;
  healthBand: HealthBand;
  buckets: Array<{ bucket: BucketKey; actual: number; target: number; status: BucketInsight["status"] }>;
  topFixedCuts: Array<{ sub: string; amount: number; share: number }>;
  topWantsCuts: Array<{ sub: string; amount: number; share: number }>;
  topActions: HealthCheck["actions"];
}

function bandFromScore(score: number): HealthBand {
  if (score >= 85) return "excellent";
  if (score >= 70) return "good";
  if (score >= 50) return "fair";
  return "attention";
}

function aggregate(txns: Transaction[]): {
  income: number;
  buckets: Record<BucketKey, { actual: number; subs: Map<string, { amount: number; count: number }> }>;
} {
  const buckets: Record<BucketKey, { actual: number; subs: Map<string, { amount: number; count: number }> }> = {
    savings: { actual: 0, subs: new Map() },
    needs:   { actual: 0, subs: new Map() },
    wants:   { actual: 0, subs: new Map() },
  };
  let income = 0;
  for (const t of txns) {
    if (t.type === "credit") { income += t.amount; continue; }
    const mapped = toBudgetBucket(t.category);
    if (!mapped) continue;
    const b = buckets[mapped.bucket];
    b.actual += t.amount;
    const cur = b.subs.get(mapped.sub) ?? { amount: 0, count: 0 };
    b.subs.set(mapped.sub, { amount: cur.amount + t.amount, count: cur.count + 1 });
  }
  return { income, buckets };
}

function toCuts(subs: Map<string, { amount: number; count: number }>, total: number): CategoryCut[] {
  const arr: CategoryCut[] = [];
  for (const [sub, v] of subs) {
    arr.push({ sub, amount: v.amount, count: v.count, share: total > 0 ? v.amount / total : 0 });
  }
  arr.sort((a, b) => b.amount - a.amount);
  return arr;
}

function statusFor(actual: number, target: number, income: number): "ok" | "over" | "under" {
  const tol = Math.max(income * 0.02, target * 0.05);
  const diff = actual - target;
  if (Math.abs(diff) <= tol) return "ok";
  return diff > 0 ? "over" : "under";
}

/**
 * Build the full Insights model for one month of transactions.
 * Pure: no React, no context, no fetches.
 */
export function buildInsights(month: string, txns: Transaction[]): InsightsModel {
  const { income, buckets: raw } = aggregate(txns);
  const totalSpend = raw.savings.actual + raw.needs.actual + raw.wants.actual;

  const bucketOut = {} as Record<BucketKey, BucketInsight>;
  for (const key of ["savings", "needs", "wants"] as BucketKey[]) {
    const r = raw[key];
    const target = income * BUCKET_RATIOS[key];
    const pct = income > 0 ? r.actual / income : 0;
    bucketOut[key] = {
      bucket: key,
      actual: r.actual,
      target,
      pct,
      status: statusFor(r.actual, target, income),
      // Full list — the UI can slice to top-N. Keeping all so downstream
      // aggregators (e.g. 6-month sub-category simulation) don't lose tail data.
      topCuts: toCuts(r.subs, r.actual),
    };
  }

  const savingsRate = income > 0 ? raw.savings.actual / income : 0;
  const savingsTargetRate = BUCKET_RATIOS.savings;

  // Score: savings rate hits target gives 50pts; needs/wants within band give 25pts each.
  // Guard: with no income, nothing to score — return 0 rather than crediting empty buckets.
  let score = 0;
  if (income > 0) {
    score += Math.round(Math.min(1, savingsRate / savingsTargetRate) * 50);
    score += bucketOut.needs.status === "ok" || bucketOut.needs.status === "under" ? 25 : 0;
    score += bucketOut.wants.status === "ok" || bucketOut.wants.status === "under" ? 25 : 0;
  }
  const band = bandFromScore(score);

  const actions: HealthCheck["actions"] = [];
  if (bucketOut.wants.status === "over") {
    const top = bucketOut.wants.topCuts[0];
    if (top) actions.push({
      id: "trim-wants",
      text: `Trim ${top.sub.toLowerCase()} — it's your biggest Wants line this month.`,
      bucket: "wants",
      impact: Math.round(top.amount * 0.3),
    });
  }
  if (bucketOut.needs.status === "over") {
    const top = bucketOut.needs.topCuts[0];
    if (top) actions.push({
      id: "trim-needs",
      text: `Renegotiate ${top.sub.toLowerCase()} — the largest Needs item eating your 60%.`,
      bucket: "needs",
      impact: Math.round(top.amount * 0.15),
    });
  }
  if (savingsRate < savingsTargetRate) {
    const gap = Math.max(0, income * savingsTargetRate - raw.savings.actual);
    actions.push({
      id: "goal-ref",
      text: `You're ${Math.round((savingsTargetRate - savingsRate) * 100)}% short of the 20% savings band. Open the Goals tab to park this amount into a savings or investment goal.`,
      bucket: "savings-goal",
      impact: Math.round(gap),
    });
  } else {
    actions.push({
      id: "goal-ref-ok",
      text: "Savings rate is on track — pick a named goal in the Goals tab so this money has a job (FD, mutual fund, joint savings — your call).",
      bucket: "savings-goal",
      impact: 0,
    });
  }
  if (bucketOut.wants.status === "ok" && bucketOut.needs.status === "ok" && savingsRate >= savingsTargetRate) {
    actions.unshift({
      id: "celebrate",
      text: "All three buckets are in band this month. Lock in the discipline by auto-transferring the savings on payday.",
      bucket: "savings-goal",
      impact: 0,
    });
  }

  const headline = income <= 0
    ? "No income detected for this month — upload a statement to get a real health check."
    : score >= 85 ? "Strong month — savings rate is above target and spending is in band."
    : score >= 70 ? "Healthy month — one or two small adjustments and you're in the ideal band."
    : score >= 50 ? "Room to tighten — your biggest Wants or Needs line is pulling savings down."
    : "Attention — savings is well below the 20% band this month.";

  return {
    month,
    income,
    totalSpend,
    buckets: bucketOut,
    fixedCut: bucketOut.needs.topCuts,
    wantsCut: bucketOut.wants.topCuts,
    health: {
      score,
      band,
      savingsRate,
      savingsTargetRate,
      headline,
      actions: actions.slice(0, 4),
    },
  };
}

export interface MonthlyTrendPoint {
  month: string;
  income: number;
  savings: number;
  needs: number;
  wants: number;
  savingsRate: number;
}

export interface MultiMonthInsights {
  /** Months included, oldest → newest. */
  months: string[];
  perMonth: InsightsModel[];
  trend: MonthlyTrendPoint[];
  /** Simple averages across non-zero-income months. */
  avgIncome: number;
  avgSpend: number;
  avgSavingsRate: number;
  avgNeeds: number;
  avgWants: number;
  avgSavings: number;
  /** The most recent model (same as perMonth[perMonth.length - 1]). */
  latest: InsightsModel;
}

/**
 * Build the Insights model for a window of months. Caller passes the month
 * list (oldest → newest) plus a lookup fn.
 */
export function buildMultiMonthInsights(
  months: string[],
  getTxns: (month: string) => Transaction[],
): MultiMonthInsights {
  const perMonth = months.map((m) => buildInsights(m, getTxns(m)));
  const trend: MonthlyTrendPoint[] = perMonth.map((m) => ({
    month: m.month,
    income: m.income,
    savings: m.buckets.savings.actual,
    needs: m.buckets.needs.actual,
    wants: m.buckets.wants.actual,
    savingsRate: m.health.savingsRate,
  }));
  const withIncome = perMonth.filter((m) => m.income > 0);
  const n = Math.max(1, withIncome.length);
  const sum = (sel: (m: InsightsModel) => number) => withIncome.reduce((s, m) => s + sel(m), 0);
  return {
    months,
    perMonth,
    trend,
    avgIncome: sum((m) => m.income) / n,
    avgSpend: sum((m) => m.totalSpend) / n,
    avgSavingsRate: sum((m) => m.health.savingsRate) / n,
    avgNeeds: sum((m) => m.buckets.needs.actual) / n,
    avgWants: sum((m) => m.buckets.wants.actual) / n,
    avgSavings: sum((m) => m.buckets.savings.actual) / n,
    latest: perMonth[perMonth.length - 1] ?? buildInsights(months[months.length - 1] ?? "", []),
  };
}

export interface SubCategoryHistory {
  bucket: "needs" | "wants";
  sub: string;
  /** Total spend across the window. */
  total: number;
  /** Monthly average across the window (window length, not non-zero months). */
  avg: number;
  /** Number of txns across the window. */
  count: number;
  /** How many months in the window had any spend in this sub (0..windowLen). */
  activeMonths: number;
  /** Window length used for averaging. Mirrors multi.months.length. */
  windowLen: number;
}

/**
 * Flatten per-sub-category spend across the Needs + Wants buckets over the full
 * multi-month window. Returned sorted by total desc. Zero-spend subs are dropped.
 */
export function aggregateSubHistory(multi: MultiMonthInsights): SubCategoryHistory[] {
  const windowLen = Math.max(1, multi.months.length);
  const tally = new Map<string, SubCategoryHistory>();
  for (const m of multi.perMonth) {
    for (const bucket of ["needs", "wants"] as const) {
      for (const cut of m.buckets[bucket].topCuts) {
        if (cut.amount <= 0) continue;
        const key = `${bucket}::${cut.sub}`;
        const cur = tally.get(key) ?? { bucket, sub: cut.sub, total: 0, avg: 0, count: 0, activeMonths: 0, windowLen };
        cur.total += cut.amount;
        cur.count += cut.count;
        cur.activeMonths += 1;
        tally.set(key, cur);
      }
    }
  }
  const out = Array.from(tally.values());
  for (const row of out) row.avg = row.total / windowLen;
  out.sort((a, b) => b.total - a.total);
  return out;
}

/** Compact JSON for the future Insights-scoped advisor. */
export function toInsightsContext(m: InsightsModel): InsightsContext {
  return {
    month: m.month,
    income: Math.round(m.income),
    savingsRate: Number(m.health.savingsRate.toFixed(4)),
    savingsTargetRate: m.health.savingsTargetRate,
    healthBand: m.health.band,
    buckets: (["savings", "needs", "wants"] as BucketKey[]).map((k) => ({
      bucket: k,
      actual: Math.round(m.buckets[k].actual),
      target: Math.round(m.buckets[k].target),
      status: m.buckets[k].status,
    })),
    topFixedCuts: m.fixedCut.slice(0, 5).map((c) => ({ sub: c.sub, amount: Math.round(c.amount), share: Number(c.share.toFixed(3)) })),
    topWantsCuts: m.wantsCut.slice(0, 5).map((c) => ({ sub: c.sub, amount: Math.round(c.amount), share: Number(c.share.toFixed(3)) })),
    topActions: m.health.actions,
  };
}
