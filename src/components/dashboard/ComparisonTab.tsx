"use client";

import { useEffect, useMemo, useState } from "react";
import { useFinance } from "@/context/FinanceContext";
import { CURRENT_MONTH } from "@/lib/finance-data";
import { buildMultiMonthInsights } from "@/lib/insights";
import { BucketMeters, HealthCheck, ActionPlanDiagnosis } from "./InsightsSurfaces";
import InsightsTrendStrip from "./InsightsTrendStrip";
import InsightsSimulation from "./InsightsSimulation";
import styles from "./insights.module.css";

const WINDOW = 6;

function monthDate(m: string): Date { return new Date(`1 ${m}`); }

/**
 * Insights tab — spec v5 §3 + "last 6 months by default" + what-if simulation.
 * This is now the app's default landing surface (Dashboard tab was dropped).
 */
export default function ComparisonTab() {
  const { activePerson, txns } = useFinance();
  // Action Plan always anchors to the real current month, not the month the
  // user has selected in Smart Budget.
  const currentMonth = CURRENT_MONTH;

  // Build the 6-month window used as the planning baseline.
  //
  // Seed rule: the most recent COMPLETED month with activity. We skip the
  // current (in-progress) month because a partially-imported statement
  // under-counts income and spend, which skews the baseline averages the Plan
  // uses to size its cuts. If the user only has data in the current month, we
  // fall back to it so a first-time user still sees something.
  const window6 = useMemo(() => {
    const byMonth = txns[activePerson] ?? {};
    const now = new Date();
    const currentStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    const having = Object.keys(byMonth)
      .filter((m) => (byMonth[m] ?? []).length > 0)
      .sort((a, b) => monthDate(b).getTime() - monthDate(a).getTime());
    const completed = having.find((m) => monthDate(m).getTime() < currentStart);
    const seed = completed ?? having[0] ?? currentMonth;
    const out: string[] = [];
    const d = monthDate(seed);
    for (let i = WINDOW - 1; i >= 0; i--) {
      const dd = new Date(d.getFullYear(), d.getMonth() - i, 1);
      const label = dd.toLocaleString("en-US", { month: "short", year: "numeric" });
      out.push(label);
    }
    return out;
  }, [txns, activePerson, currentMonth]);

  const multi = useMemo(
    () => buildMultiMonthInsights(window6, (m) => txns[activePerson]?.[m] ?? []),
    [window6, txns, activePerson],
  );

  // Default focus = most recent month in the window, but let the user pick any.
  const [focusMonth, setFocusMonth] = useState(window6[window6.length - 1]);
  useEffect(() => {
    if (!window6.includes(focusMonth)) setFocusMonth(window6[window6.length - 1]);
  }, [window6, focusMonth]);

  const focusModel = multi.perMonth.find((m) => m.month === focusMonth) ?? multi.latest;

  return (
    <div className={styles.wrap}>
      <div className={styles.hero}>
        <h2 className={styles.heroTitle}>Plan &amp; Progress</h2>
        <p className={styles.heroSub}>
          Four steps — see where you stand, pick a goal, tune the plan, then watch it work.
        </p>
      </div>

      {/* Step 1 — Diagnose */}
      <ActionPlanDiagnosis multi={multi} />

      {/* Steps 2-4 — Set goal / Tune / Commit (and locked-plan tracker when live) */}
      <InsightsSimulation multi={multi} />

      <InsightsTrendStrip multi={multi} activeMonth={focusMonth} onPickMonth={setFocusMonth} />

      <HealthCheck model={focusModel} />

      <BucketMeters model={focusModel} />
    </div>
  );
}
