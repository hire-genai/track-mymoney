import { test } from "node:test";
import assert from "node:assert/strict";
import { aggregateSubHistory, buildInsights, buildMultiMonthInsights, toInsightsContext } from "../src/lib/insights";
import type { Transaction } from "../src/lib/types";

function tx(overrides: Partial<Transaction>): Transaction {
  return {
    id: "t1",
    date: "01-10",
    particulars: "x",
    amount: 0,
    type: "debit",
    category: "Groceries & market",
    ...overrides,
  };
}

test("buildInsights: empty month yields zero income and attention band", () => {
  const m = buildInsights("Nov 2026", []);
  assert.equal(m.income, 0);
  assert.equal(m.totalSpend, 0);
  assert.equal(m.health.score, 0);
  assert.equal(m.health.band, "attention");
  assert.equal(m.buckets.savings.target, 0);
});

test("buildInsights: on-band month with 20/60/20 split scores excellent", () => {
  const txns: Transaction[] = [
    tx({ id: "inc", type: "credit", category: "Net monthly income", amount: 10000 }),
    tx({ id: "s", amount: 2000, category: "Emergency fund" }),
    tx({ id: "n", amount: 6000, category: "Housing loan / rent" }),
    tx({ id: "w", amount: 2000, category: "Eating out & cafes" }),
  ];
  const m = buildInsights("Nov 2026", txns);
  assert.equal(m.income, 10000);
  assert.equal(m.buckets.savings.actual, 2000);
  assert.equal(m.buckets.needs.actual, 6000);
  assert.equal(m.buckets.wants.actual, 2000);
  assert.equal(m.buckets.savings.status, "ok");
  assert.equal(m.buckets.needs.status, "ok");
  assert.equal(m.buckets.wants.status, "ok");
  assert.equal(m.health.band, "excellent");
});

test("buildInsights: Wants over target produces a 'trim' action with impact", () => {
  const txns: Transaction[] = [
    tx({ id: "inc", type: "credit", category: "Net monthly income", amount: 10000 }),
    tx({ id: "w1", amount: 3000, category: "Eating out & cafes" }),
    tx({ id: "w2", amount: 2000, category: "Shopping & clothes" }),
    tx({ id: "n", amount: 3000, category: "Groceries & market" }),
  ];
  const m = buildInsights("Nov 2026", txns);
  assert.equal(m.buckets.wants.status, "over");
  const trim = m.health.actions.find((a) => a.id === "trim-wants");
  assert.ok(trim, "trim-wants action should exist");
  assert.ok(trim!.impact > 0, "impact should be positive");
});

test("buildInsights: savings gap triggers goal referral action", () => {
  const txns: Transaction[] = [
    tx({ id: "inc", type: "credit", category: "Net monthly income", amount: 10000 }),
    tx({ id: "n", amount: 6000, category: "Housing loan / rent" }),
    tx({ id: "w", amount: 2000, category: "Eating out & cafes" }),
  ];
  const m = buildInsights("Nov 2026", txns);
  const goal = m.health.actions.find((a) => a.id === "goal-ref");
  assert.ok(goal, "goal referral should fire when savings < 20%");
  assert.equal(goal!.bucket, "savings-goal");
});

test("buildMultiMonthInsights: builds a trend and averages excluding zero-income months", () => {
  const months = ["Sep 2026", "Oct 2026", "Nov 2026"];
  const data: Record<string, Transaction[]> = {
    "Sep 2026": [
      tx({ id: "a", type: "credit", category: "Net monthly income", amount: 10000 }),
      tx({ id: "b", amount: 2000, category: "Emergency fund" }),
    ],
    "Oct 2026": [], // empty — should be excluded from averages
    "Nov 2026": [
      tx({ id: "c", type: "credit", category: "Net monthly income", amount: 12000 }),
      tx({ id: "d", amount: 3000, category: "Emergency fund" }),
    ],
  };
  const multi = buildMultiMonthInsights(months, (m) => data[m] ?? []);
  assert.equal(multi.months.length, 3);
  assert.equal(multi.perMonth.length, 3);
  assert.equal(multi.trend.length, 3);
  assert.equal(Math.round(multi.avgIncome), 11000); // (10000 + 12000) / 2
  assert.equal(multi.latest.month, "Nov 2026");
  assert.ok(multi.avgSavingsRate > 0);
});

test("aggregateSubHistory: sums sub-category spend across months, sorted desc", () => {
  const months = ["Sep 2026", "Oct 2026", "Nov 2026"];
  const data: Record<string, Transaction[]> = {
    "Sep 2026": [
      tx({ id: "a", type: "credit", category: "Net monthly income", amount: 10000 }),
      tx({ id: "b", amount: 500, category: "Eating out & cafes" }),
      tx({ id: "c", amount: 6000, category: "Housing loan / rent" }),
    ],
    "Oct 2026": [
      tx({ id: "d", type: "credit", category: "Net monthly income", amount: 10000 }),
      tx({ id: "e", amount: 300, category: "Eating out & cafes" }),
      tx({ id: "f", amount: 400, category: "Shopping & clothes" }),
    ],
    "Nov 2026": [
      tx({ id: "g", type: "credit", category: "Net monthly income", amount: 10000 }),
      tx({ id: "h", amount: 200, category: "Eating out & cafes" }),
      tx({ id: "i", amount: 6000, category: "Housing loan / rent" }),
    ],
  };
  const multi = buildMultiMonthInsights(months, (m) => data[m] ?? []);
  const subs = aggregateSubHistory(multi);
  // Sorted desc by total: Housing (12000) > Eating out (1000) > Shopping (400).
  // Inputs use the legacy sub names on purpose — the taxonomy aliases them to
  // the new short labels via LEGACY_CATEGORY_MAP before aggregation.
  assert.equal(subs.length, 3);
  assert.equal(subs[0].sub, "Housing");
  assert.equal(subs[0].total, 12000);
  assert.equal(subs[0].bucket, "needs");
  assert.equal(subs[1].sub, "Eating out");
  assert.equal(subs[1].total, 1000);
  assert.equal(subs[1].bucket, "wants");
  // Monthly average uses window length (3), not non-zero months.
  assert.equal(Math.round(subs[0].avg), 4000);
});

test("toInsightsContext: produces a compact JSON with capped lists", () => {
  const txns: Transaction[] = [
    tx({ id: "inc", type: "credit", category: "Net monthly income", amount: 10000 }),
    tx({ id: "w1", amount: 800, category: "Eating out & cafes" }),
    tx({ id: "w2", amount: 400, category: "Shopping & clothes" }),
  ];
  const ctx = toInsightsContext(buildInsights("Nov 2026", txns));
  assert.equal(ctx.month, "Nov 2026");
  assert.equal(ctx.buckets.length, 3);
  assert.ok(ctx.topWantsCuts.length <= 5);
  // No raw transaction fields leak.
  const json = JSON.stringify(ctx);
  assert.ok(!json.includes("particulars"));
  assert.ok(!json.includes("date"));
});
