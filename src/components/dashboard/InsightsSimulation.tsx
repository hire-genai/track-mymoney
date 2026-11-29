"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useCurrency } from "@/context/CurrencyContext";
import { useHideAmounts } from "@/context/HideAmountsContext";
import { useFinance } from "@/context/FinanceContext";
import { aggregateSubHistory, type MultiMonthInsights, type SubCategoryHistory } from "@/lib/insights";
import { BUCKET_LABELS, BUCKET_RATIOS, CURRENT_MONTH, type BucketKey } from "@/lib/finance-data";
import { useSpendingPlan } from "@/context/SpendingPlanContext";
import type { Goal } from "@/lib/types";
import budget from "./budget.module.css";
import styles from "./insights.module.css";
import ConfirmModal from "./ConfirmModal";
import ModernSelect from "./ModernSelect";

interface Props {
  multi: MultiMonthInsights;
}

const MAX_TRIM_PCT = 60;

type Scope = "current" | "next" | "next3" | "next6";

const SCOPE_LABEL: Record<Scope, string> = {
  current: "Current month only",
  next:    "Next month only",
  next3:   "Next 3 months",
  next6:   "Next 6 months",
};

function monthDate(m: string): Date { return new Date(`1 ${m}`); }
function monthLabel(d: Date): string { return d.toLocaleString("en-US", { month: "short", year: "numeric" }); }
function shiftMonth(m: string, delta: number): string {
  const d = monthDate(m);
  return monthLabel(new Date(d.getFullYear(), d.getMonth() + delta, 1));
}
function scopeMonths(scope: Scope, currentMonth: string): string[] {
  switch (scope) {
    case "current": return [currentMonth];
    case "next":    return [shiftMonth(currentMonth, 1)];
    case "next3":   return [0, 1, 2].map((i) => shiftMonth(currentMonth, i + 1));
    case "next6":   return [0, 1, 2, 3, 4, 5].map((i) => shiftMonth(currentMonth, i + 1));
  }
}
function keyOf(h: SubCategoryHistory): string { return `${h.bucket}::${h.sub}`; }

/**
 * Plan next 6 months — bucket-card layout matching Monthly View exactly.
 * One card per bucket (Savings/Needs/Wants), compact one-liner sub-rows with
 * sliders. Commit locks the plan to the chosen month(s) and creates a goal.
 */
export default function InsightsSimulation({ multi }: Props) {
  const currency = useCurrency();
  const { addGoal, updateGoal, removeGoal, goals, updateGoalStatus, planFeatures } = useFinance();
  // Action Plan always anchors to the real current month — independent of the
  // month the user is browsing in Smart Budget. Switching months there
  // shouldn't retroactively change which month a plan is applied to.
  const currentMonth = CURRENT_MONTH;
  const canLockPlan = planFeatures.actionPlan;
  const { mask } = useHideAmounts();
  const router = useRouter();
  const { setTargetsForMonths, isMonthLocked, unlockMonth, clearMonth, plannedMonths, targets: storedTargets } = useSpendingPlan();
  const fmt = (v: number) => mask(currency.format(v, currentMonth));

  const history = useMemo(() => aggregateSubHistory(multi), [multi]);
  const needsSubs = useMemo(() => history.filter((h) => h.bucket === "needs"), [history]);
  const wantsSubs = useMemo(() => history.filter((h) => h.bucket === "wants"), [history]);
  const hasData = history.length > 0;

  const [trims, setTrims] = useState<Record<string, number>>({});
  const [scope, setScope] = useState<Scope>("next6");
  const [confettiKey, setConfettiKey] = useState(0);
  const [summaryCollapsed, setSummaryCollapsed] = useState(false);
  // Step 2 — which goal-mode card was last clicked (just for the active pill).
  const [goalMode, setGoalMode] = useState<"catchup" | "stretch" | "custom" | null>(null);

  // Only reset on person switch (different `multi.months` key) — NOT on history
  // length changes that happen naturally during re-renders. We want the sliders
  // to survive a lock so the user still sees their plan on unlock.
  const personKey = multi.months.join("|");
  useEffect(() => { setTrims({}); }, [personKey]);

  const projected = useMemo(() => {
    let monthlyCut = 0;
    const perSub = history.map((h) => {
      const pct = trims[keyOf(h)] ?? 0;
      const monthly = h.avg;
      const newTarget = Math.max(0, monthly * (1 - pct / 100));
      const cut = monthly - newTarget;
      monthlyCut += cut;
      return { h, pct, monthly, newTarget, cut };
    });
    const monthlyNewSavings = multi.avgSavings + monthlyCut;
    const newRate = multi.avgIncome > 0 ? monthlyNewSavings / multi.avgIncome : 0;
    return { perSub, monthlyCut, monthlyNewSavings, newRate };
  }, [history, trims, multi.avgSavings, multi.avgIncome]);

  const setOne = (key: string, pct: number) => setTrims((prev) => ({ ...prev, [key]: pct }));
  const resetAll = () => setTrims({});
  const anyTrim = projected.monthlyCut > 0;

  // Validation warnings
  const warnings = useMemo(() => {
    const warns: Array<{ type: "unrealistic" | "savings-exceeds-income"; detail: string }> = [];

    // Check if any sub-category target would be < 90% of historical average (too aggressive)
    for (const { h, pct, monthly } of projected.perSub) {
      if (pct > 0 && monthly > 0) {
        const newTarget = monthly * (1 - pct / 100);
        const minTarget = monthly * 0.9; // Allow 10% reduction max as "realistic"
        if (newTarget < minTarget) {
          warns.push({
            type: "unrealistic",
            detail: `${h.sub} target is ${Math.round((newTarget / monthly) * 100)}% of your average — may be hard to maintain.`,
          });
        }
      }
    }

    // Check if savings target exceeds income
    if (projected.monthlyNewSavings > multi.avgIncome) {
      warns.push({
        type: "savings-exceeds-income",
        detail: `Projected savings (${fmt(projected.monthlyNewSavings)}) exceeds average income (${fmt(multi.avgIncome)}) — plan is unrealistic.`,
      });
    }

    return warns;
  }, [projected, multi.avgIncome, fmt]);

  const months = useMemo(() => scopeMonths(scope, currentMonth), [scope, currentMonth]);

  // Lock semantics (hard): if the user has ANY locked month anywhere, the whole
  // planner is read-only until they unlock. This prevents half-committed plans
  // stacking up across different scopes.
  const allLockedMonths = useMemo(() => plannedMonths.filter((m) => isMonthLocked(m)), [plannedMonths, isMonthLocked]);
  const anyLocked = allLockedMonths.length > 0;
  const scopeLockedMonths = months.filter((m) => isMonthLocked(m));

  // When a plan is locked, back-fill the sliders from the stored targets so
  // the UI shows the committed plan on reload (sliders at the chosen %, not 0).
  useEffect(() => {
    if (!anyLocked || !hasData) return;
    const seedMonth = allLockedMonths[0];
    const seeded: Record<string, number> = {};
    for (const h of history) {
      if (h.avg <= 0) continue;
      const stored = storedTargets[`${h.bucket}::${h.sub}::${seedMonth}`];
      if (!stored || !stored.locked) continue;
      const pct = Math.max(0, Math.min(MAX_TRIM_PCT, Math.round((1 - stored.target / h.avg) * 100 / 5) * 5));
      if (pct > 0) seeded[keyOf(h)] = pct;
    }
    setTrims(seeded);
  // Re-seed when the locked plan changes (unlock clears it, lock sets it).
  }, [anyLocked, hasData, allLockedMonths, history, storedTargets]);

  const commit = () => {
    if (anyLocked) return; // guard — UI should have hidden the button
    const plan = projected.perSub
      .filter((p) => p.pct > 0)
      .map((p) => ({ bucket: p.h.bucket, sub: p.h.sub, target: p.newTarget, locked: true }));
    if (plan.length === 0) return;

    setTargetsForMonths(plan, months);

    if (projected.monthlyCut > 0) {
      const monthly = Math.round(projected.monthlyCut);
      const existingPlanGoal = goals.find((g) => g.sourcePlanId);
      const goalId = existingPlanGoal?.id ?? `goal-plan-${Date.now()}`;
      const goal: Goal = {
        id: goalId,
        name: `Spending-plan savings (${monthly}/mo · ${months.length} mo)`,
        subCat: "Expected plan savings",
        icon: "piggy",
        color: `linear-gradient(135deg, var(--brand), var(--brand-dark))`,
        target: monthly * months.length,
        deadline: months[months.length - 1],
        status: "inprogress",
        monthlyContribution: monthly,
        sourcePlanId: `plan-${currentMonth}`,
        sourceMonths: months,
      };
      if (existingPlanGoal) {
        updateGoal(goalId, goal);
      } else {
        addGoal(goal);
      }
      // NOTE: do NOT auto-credit via recordGoalContributions here — the goal
      // should start at 0 so the user actively tops it up at month-end with
      // whatever they actually saved. Auto-crediting makes it look complete.
    }
    setConfettiKey((k) => k + 1); // single-burst celebration
  };

  // --- Auto-simulate: distribute cuts across subs to close the gap to the target rate.
  // `targetRate` lets Step-2 goal cards request 20% (catch up) vs 25% (stretch). ---
  function simulateFromGap(targetRate: number = BUCKET_RATIOS.savings) {
    if (!hasData) return;
    const gapMonthly = Math.max(0, multi.avgIncome * targetRate - multi.avgSavings);
    if (gapMonthly <= 0) {
      // Already on target — nudge 10% off wants anyway so user sees the effect.
      const nextTrims: Record<string, number> = {};
      for (const h of wantsSubs) if (h.avg > 0) nextTrims[keyOf(h)] = 10;
      setTrims(nextTrims);
      return;
    }
    // Proportional distribution by each sub's avg monthly spend, capped per line.
    const spendPool = history.reduce((s, h) => s + h.avg, 0);
    if (spendPool <= 0) return;
    let remainingNeeded = gapMonthly;
    const pcts: Record<string, number> = {};
    // First pass: proportional.
    for (const h of history) {
      const need = gapMonthly * (h.avg / spendPool);
      const pct = Math.min(MAX_TRIM_PCT, Math.round((need / Math.max(1, h.avg)) * 100 / 5) * 5);
      pcts[keyOf(h)] = pct;
      remainingNeeded -= (h.avg * pct) / 100;
    }
    // Second pass: if we undershot (because of capping), bump uncapped subs by 5% steps.
    if (remainingNeeded > 0) {
      const uncapped = history.filter((h) => (pcts[keyOf(h)] ?? 0) < MAX_TRIM_PCT && h.avg > 0);
      // Sort largest-avg first so impact is highest per bump.
      uncapped.sort((a, b) => b.avg - a.avg);
      let i = 0;
      while (remainingNeeded > 0 && i < uncapped.length * 12) {
        const h = uncapped[i % uncapped.length];
        const k = keyOf(h);
        const cur = pcts[k] ?? 0;
        if (cur < MAX_TRIM_PCT) {
          pcts[k] = cur + 5;
          remainingNeeded -= (h.avg * 5) / 100;
        }
        i++;
      }
    }
    setTrims(pcts);
  }

  const [unlockConfirmOpen, setUnlockConfirmOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [resetGoalChoice, setResetGoalChoice] = useState<"keep" | "delete">("keep");
  const unlockScope = () => { if (anyLocked) setUnlockConfirmOpen(true); };
  const resetScope = () => { if (anyLocked) setResetConfirmOpen(true); };
  const doUnlock = () => {
    setUnlockConfirmOpen(false);
    for (const m of allLockedMonths) unlockMonth(m);
  };
  const doReset = () => {
    setResetConfirmOpen(false);
    for (const m of allLockedMonths) clearMonth(m);
    setTrims({});
    // Handle the linked plan goal based on user choice.
    const planGoal = goals.find((g) => g.sourcePlanId);
    if (planGoal) {
      if (resetGoalChoice === "delete") {
        removeGoal(planGoal.id);
      } else {
        updateGoalStatus(planGoal.id, "cancelled");
      }
    }
  };

  // Build per-bucket data for the BucketCard-shaped simulation cards.
  const savingsBucket = {
    actual: multi.avgSavings,
    target: multi.avgIncome * BUCKET_RATIOS.savings,
    newActual: projected.monthlyNewSavings,
  };
  const needsBucket = bucketSummary("needs", projected, multi);
  const wantsBucket = bucketSummary("wants", projected, multi);

  return (
    <section className={styles.planBlock} data-tour="plan-block">
      <header className={styles.planBlockHead}>
        <div>
          <div className={styles.diagnosisEyebrow}>
            {anyLocked ? "Step 4 · Plan locked" : "Steps 2–4 · Pick a goal, tune, commit"}
          </div>
          <h2 className={styles.planBlockTitle}>Plan next 6 months</h2>
          <p className={styles.planBlockSub}>
            {hasData
              ? <>Pick a goal below — the sliders will auto-fill a realistic cut per sub-category. Tweak any line, then lock it in.</>
              : <>No spend history yet. <a href="/dashboard?tab=months" style={{ color: "var(--brand-dark)", textDecoration: "underline", fontWeight: 600 }}>Upload a statement</a> first and we&apos;ll build the plan from your actual spending.</>}
          </p>
          {hasData && (
            <BaselineStrip
              months={multi.months}
              avgIncome={multi.avgIncome}
              avgSavings={multi.avgSavings}
              avgNeeds={multi.avgNeeds}
              avgWants={multi.avgWants}
              avgSavingsRate={multi.avgSavingsRate}
              fmt={fmt}
            />
          )}
        </div>
        <div className={styles.planBlockHeadRight}>
          <span className={styles.planScopeLabel}>Apply</span>
          <ModernSelect<Scope>
            value={scope}
            options={(["current", "next", "next3", "next6"] as Scope[]).map((s) => ({
              value: s,
              label: SCOPE_LABEL[s],
            }))}
            onChange={setScope}
            ariaLabel="Apply plan to"
            disabled={anyLocked}
            disabledTitle="Unlock earlier plan to set another one"
            compact
          />
          <span className={styles.planScopeChip}>
            {months.length === 1 ? months[0] : `${months[0]} → ${months[months.length - 1]}`}
          </span>
        </div>
      </header>

      {hasData && !anyLocked && (
        <GoalModeCards
          avgIncome={multi.avgIncome}
          avgSavings={multi.avgSavings}
          newRate={projected.newRate}
          activeMode={goalMode}
          fmt={fmt}
          onPick={(mode) => {
            setGoalMode(mode);
            if (mode === "catchup") simulateFromGap(BUCKET_RATIOS.savings);
            else if (mode === "stretch") simulateFromGap(BUCKET_RATIOS.savings + 0.05);
            else setTrims({}); // freestyle: start clean
          }}
        />
      )}

      {hasData && warnings.length > 0 && anyTrim && (
        <div style={{ padding: "12px 14px", background: "#fef3c7", border: "1px solid #fcd34d", borderRadius: 12, fontSize: 13, color: "#92400e" }}>
          <div style={{ fontWeight: 600, marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}>
            ⚠ Plan validation
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {warnings.map((w, i) => (
              <div key={i}>• {w.detail}</div>
            ))}
          </div>
        </div>
      )}

      {hasData && (
        <>
          <div className={budget.buckets}>
            <SavingsPlanCard bucket={savingsBucket} fmt={fmt} newRate={projected.newRate} />
            <SubPlanCard
              bucket="needs"
              data={needsBucket}
              rows={projected.perSub.filter((r) => r.h.bucket === "needs")}
              fmt={fmt}
              onChange={setOne}
              locked={anyLocked}
            />
            <SubPlanCard
              bucket="wants"
              data={wantsBucket}
              rows={projected.perSub.filter((r) => r.h.bucket === "wants")}
              fmt={fmt}
              onChange={setOne}
              locked={anyLocked}
            />
          </div>

          {!anyLocked && anyTrim && (
            <WhatHappensNext
              months={months}
              monthlyCut={projected.monthlyCut}
              newRate={projected.newRate}
              fmt={fmt}
            />
          )}

          <div className={styles.planHeadActions}>
            {anyLocked ? (
              <>
                <button type="button" className={styles.simSecondaryBtn} onClick={() => router.push("/dashboard?tab=months")} title="See the locked targets in Monthly View">
                  View in Monthly →
                </button>
                <button type="button" className={styles.simSecondaryBtn} onClick={unlockScope} title="Open the plan back up for editing (keeps targets)">
                  Unlock & edit
                </button>
                <button type="button" className={styles.simDangerBtn} onClick={resetScope} title="Clear all targets for these months">
                  Reset plan
                </button>
                {goals.some((g) => g.name.startsWith("Spending-plan savings")) && (
                  <button type="button" className={styles.simSecondaryBtn} onClick={() => router.push("/dashboard?tab=goals")} title="Open the linked Savings goal">
                    View goal →
                  </button>
                )}
                <button type="button" className={styles.simCta} disabled aria-disabled="true" title="Unlock earlier plan to set another one">
                  🔒 Plan locked
                </button>
              </>
            ) : (
              <>
                <button type="button" className={styles.simSecondaryBtn} onClick={() => simulateFromGap()} disabled={!hasData} data-tour="simulate" title="Auto-distribute cuts across every sub-category to close the gap to your 20% savings target">
                  ✨ Simulate savings
                </button>
                <button type="button" className={styles.simSecondaryBtn} onClick={resetAll} disabled={!anyTrim} data-tour="reset-sliders" title="Zero out every slider">
                  Reset sliders
                </button>
                <button
                  type="button"
                  className={styles.simCta}
                  onClick={commit}
                  disabled={!anyTrim || !canLockPlan}
                  data-tour="lock-plan"
                  title={
                    !canLockPlan
                      ? "Locking a plan is a Pro feature — upgrade to unlock."
                      : `Lock plan for ${months.length} month${months.length === 1 ? "" : "s"} and create a matching Savings goal`
                  }
                >
                  {canLockPlan
                    ? (anyTrim
                        ? <>🔒 Lock plan · save {fmt(projected.monthlyCut * months.length)} total</>
                        : <>🔒 Lock plan & create Goal</>)
                    : "🔒 Lock plan (Pro)"}
                </button>
              </>
            )}
          </div>

          {(anyLocked || anyTrim) && (
            <div className={styles.planCommitRow}>
              <div className={styles.planCommitSummary}>
                {anyLocked ? (
                  <>
                    🔒 <b>You already have a plan locked</b> for <b>{allLockedMonths.join(", ")}</b>.
                    &nbsp;Use the controls above to edit or reset.
                  </>
                ) : (
                  <>
                    Save <b>{fmt(projected.monthlyCut)}/mo</b> × <b>{months.length}</b> month{months.length === 1 ? "" : "s"} = <b>{fmt(projected.monthlyCut * months.length)}</b>.
                    New rate <b>{Math.round(projected.newRate * 100)}%</b>.
                  </>
                )}
              </div>
            </div>
          )}

          {anyLocked && (
            <LockedPlanSummary
              rows={projected.perSub.filter((r) => r.pct > 0 || r.newTarget < r.monthly)}
              months={allLockedMonths}
              monthlyCut={projected.monthlyCut}
              newRate={projected.newRate}
              fmt={fmt}
              collapsed={summaryCollapsed}
              onToggle={() => setSummaryCollapsed((v) => !v)}
            />
          )}

          <PlanHowItWorks />
        </>
      )}
      {confettiKey > 0 && <ConfettiBurst key={confettiKey} />}

      <ConfirmModal
        open={unlockConfirmOpen}
        tone="primary"
        title={`Unlock plan for ${allLockedMonths.join(", ")}?`}
        body={<>Your slider choices and targets will remain — you&apos;ll just be able to edit and re-lock them.</>}
        confirmLabel="Unlock"
        onConfirm={doUnlock}
        onClose={() => setUnlockConfirmOpen(false)}
      />
      <ConfirmModal
        open={resetConfirmOpen}
        tone="danger"
        title={`Reset plan for ${allLockedMonths.join(", ")}?`}
        body={
          <>
            <p>All Monthly-View target chips for those months will be removed and the sliders will zero out.</p>
            <div style={{ marginTop: "14px", paddingTop: "14px", borderTop: "1px solid var(--border)" }}>
              <p style={{ fontSize: "13px", fontWeight: 600, marginBottom: "8px" }}>What about your Savings goal?</p>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px", cursor: "pointer" }}>
                <input
                  type="radio"
                  name="reset-goal"
                  value="keep"
                  checked={resetGoalChoice === "keep"}
                  onChange={(e) => setResetGoalChoice(e.target.value as "keep" | "delete")}
                />
                <span><b>Keep it</b> (mark as cancelled) — history stays in Goals</span>
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: "8px", cursor: "pointer" }}>
                <input
                  type="radio"
                  name="reset-goal"
                  value="delete"
                  checked={resetGoalChoice === "delete"}
                  onChange={(e) => setResetGoalChoice(e.target.value as "keep" | "delete")}
                />
                <span><b>Delete it</b> entirely — clean slate</span>
              </label>
            </div>
          </>
        }
        confirmLabel="Reset plan"
        onConfirm={doReset}
        onClose={() => setResetConfirmOpen(false)}
      />
    </section>
  );
}

function LockedPlanSummary({ rows, months, monthlyCut, newRate, fmt, collapsed, onToggle }: {
  rows: PerSubRow[];
  months: string[];
  monthlyCut: number;
  newRate: number;
  fmt: (v: number) => string;
  collapsed: boolean;
  onToggle: () => void;
}) {
  const total = monthlyCut * months.length;
  return (
    <div className={styles.lockedSummary}>
      <button type="button" className={styles.lockedSummaryHead} onClick={onToggle} aria-expanded={!collapsed}>
        <div>
          <h4 className={styles.lockedSummaryTitle}>
            🎯 Your locked plan · <span className={styles.lockedSummaryChev}>{collapsed ? "▸ show" : "▾ hide"}</span>
          </h4>
          <p className={styles.lockedSummarySub}>
            {months.length === 1 ? months[0] : `${months.length} months (${months.join(", ")})`} · save <b>{fmt(monthlyCut)}/mo</b> = <b>{fmt(total)}</b> total · new savings rate <b>{Math.round(newRate * 100)}%</b>
          </p>
        </div>
      </button>

      {!collapsed && (
        <>
          <div className={styles.lockedSummaryExplainer}>
            <b>What this means:</b> for each month in this plan, every Needs &amp; Wants sub-category now has a monthly spend ceiling listed below. These ceilings show up in <b>Monthly View</b> as <code>on / over / under · $target</code> chips so you can tell at a glance whether you&apos;re inside the budget you set for yourself. The idea is simple — <i>set the cap once, then let the discipline do the work</i>.
          </div>

          {rows.length === 0 ? (
            <p className={styles.lockedSummaryEmpty}>No sub-category cuts in this plan.</p>
          ) : (
            <ul className={styles.lockedSummaryList}>
              {rows.map((r) => (
                <li key={keyOf(r.h)} className={styles.lockedSummaryRow}>
                  <span className={`${styles.lockedSummaryBucket} ${r.h.bucket === "needs" ? styles.lockedBucketNeeds : styles.lockedBucketWants}`}>
                    {r.h.bucket === "needs" ? "🏠" : "🎉"}
                  </span>
                  <span className={styles.lockedSummaryLabel}>{r.h.sub}</span>
                  <span className={styles.lockedSummaryPct}>−{r.pct}%</span>
                  <span className={styles.lockedSummaryAmt}>
                    {fmt(r.monthly)} → <b>{fmt(r.newTarget)}</b>
                  </span>
                  <span className={styles.lockedSummarySave}>save {fmt(r.cut)}/mo</span>
                </li>
              ))}
            </ul>
          )}
          <p className={styles.lockedSummaryFoot}>
            📌 <b>Goal starts empty on purpose.</b> At each month-end, open the Goals tab and top up the goal with whatever you actually saved — not the plan target. That way the goal reflects real behaviour, not optimistic math.
          </p>
        </>
      )}
    </div>
  );
}

function PlanHowItWorks() {
  const [open, setOpen] = useState(false);
  return (
    <details className={styles.planHelp} open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary className={styles.planHelpSummary}>
        <span>ℹ️ How does the Plan work?</span>
        <span className={styles.planHelpChev}>{open ? "▾" : "▸"}</span>
      </summary>
      <div className={styles.planHelpBody}>
        <ol className={styles.planHelpList}>
          <li><b>Drag any sub-category slider</b> to cut its monthly spend. Savings (left card) updates live.</li>
          <li><b>Pick the months</b> this plan applies to using the <i>Apply to</i> dropdown (current, next, next 3, or next 6).</li>
          <li><b>Lock plan & create Goal</b> does two things at once:
            <ul>
              <li>Writes each slider&apos;s <i>new target</i> as a monthly spending cap into <b>Monthly View</b> for every month in scope. Each sub-category there will show <code>on · $X</code>, <code>over · $X</code>, or <code>under · $X</code> as you spend.</li>
              <li>Creates a <b>Savings goal</b> in the Goals tab worth the total projected savings, credited month-by-month to each locked month.</li>
            </ul>
          </li>
          <li><b>Once locked, the Lock button disappears</b> for those months. Switch the dropdown to a different unlocked range to plan ahead further, or use <i>Unlock & edit</i> here to reopen the current scope.</li>
          <li><b>Reset plan</b> wipes the targets for the locked months. The Goal in the Goals tab is kept — delete it manually if you no longer want it.</li>
        </ol>
        <p className={styles.planHelpFoot}>
          Plans are per-month — locking <i>Dec 2026</i> doesn&apos;t touch <i>Jan 2027</i>. Each month can have its own plan with different sliders.
        </p>
      </div>
    </details>
  );
}

function BaselineStrip({ months, avgIncome, avgSavings, avgNeeds, avgWants, avgSavingsRate, fmt }: {
  months: string[];
  avgIncome: number; avgSavings: number; avgNeeds: number; avgWants: number; avgSavingsRate: number;
  fmt: (v: number) => string;
}) {
  const monthsWithIncome = months.length; // multi.avg* already filters zero-income months
  const target = avgIncome * BUCKET_RATIOS.savings;
  const onTrack = avgSavings >= target;
  const needsTarget = avgIncome * BUCKET_RATIOS.needs;
  const wantsTarget = avgIncome * BUCKET_RATIOS.wants;
  const range = months.length >= 2 ? `${months[0]} → ${months[months.length - 1]}` : months[0] ?? "";
  return (
    <div className={styles.baselineStrip} aria-label="6-month baseline">
      <div className={styles.baselineHead}>
        <span className={styles.baselineLabel}>6-month baseline</span>
        <span className={styles.baselineRange}>{range}</span>
      </div>
      <div className={styles.baselineTiles}>
        <div className={styles.baselineTile} data-tone="income">
          <div className={styles.baselineTileLabel}>Avg income</div>
          <div className={styles.baselineTileValue}>{fmt(avgIncome)}<span className={styles.baselineTileUnit}>/mo</span></div>
          <div className={styles.baselineTileMeta}>{monthsWithIncome} mo window</div>
        </div>
        <div className={styles.baselineTile} data-tone={onTrack ? "ok" : "warn"}>
          <div className={styles.baselineTileLabel}>Avg savings</div>
          <div className={styles.baselineTileValue}>{fmt(avgSavings)}<span className={styles.baselineTileUnit}>/mo</span></div>
          <div className={styles.baselineTileMeta}>
            {Math.round(avgSavingsRate * 100)}% rate · target {Math.round(BUCKET_RATIOS.savings * 100)}%
          </div>
        </div>
        <div className={styles.baselineTile} data-tone={avgNeeds <= needsTarget ? "ok" : "over"}>
          <div className={styles.baselineTileLabel}>Avg needs</div>
          <div className={styles.baselineTileValue}>{fmt(avgNeeds)}<span className={styles.baselineTileUnit}>/mo</span></div>
          <div className={styles.baselineTileMeta}>target {fmt(needsTarget)}</div>
        </div>
        <div className={styles.baselineTile} data-tone={avgWants <= wantsTarget ? "ok" : "over"}>
          <div className={styles.baselineTileLabel}>Avg wants</div>
          <div className={styles.baselineTileValue}>{fmt(avgWants)}<span className={styles.baselineTileUnit}>/mo</span></div>
          <div className={styles.baselineTileMeta}>target {fmt(wantsTarget)}</div>
        </div>
      </div>
    </div>
  );
}

function ConfettiBurst() {
  // Pure CSS confetti via a swarm of absolutely-positioned spans; auto-cleanup on parent re-render.
  const pieces = Array.from({ length: 80 }, (_, i) => i);
  const colors = ["#f43f5e", "#f59e0b", "#10b981", "#0ea5e9", "#8b5cf6", "#ec4899", "#eab308"];
  return (
    <div className={styles.confettiLayer} aria-hidden>
      {pieces.map((i) => {
        const left = Math.random() * 100;
        const dx = (Math.random() * 80 - 40).toFixed(1);
        const dy = (Math.random() * 60 + 60).toFixed(1);
        const rot = (Math.random() * 720 - 360).toFixed(0);
        const delay = (Math.random() * 180).toFixed(0);
        const dur = (1200 + Math.random() * 1200).toFixed(0);
        const bg = colors[i % colors.length];
        const style: React.CSSProperties = {
          left: `${left}%`,
          background: bg,
          animationDelay: `${delay}ms`,
          animationDuration: `${dur}ms`,
          ['--dx' as string]: `${dx}vw`,
          ['--dy' as string]: `${dy}vh`,
          ['--rot' as string]: `${rot}deg`,
        };
        return <span key={i} className={styles.confettiPiece} style={style} />;
      })}
    </div>
  );
}

interface PerSubRow { h: SubCategoryHistory; pct: number; monthly: number; newTarget: number; cut: number }
interface Projection { perSub: PerSubRow[]; monthlyCut: number; monthlyNewSavings: number; newRate: number }

function bucketSummary(bucket: BucketKey, projected: Projection, multi: MultiMonthInsights) {
  const actual = bucket === "needs" ? multi.avgNeeds : bucket === "wants" ? multi.avgWants : multi.avgSavings;
  const target = multi.avgIncome * BUCKET_RATIOS[bucket];
  const cut = projected.perSub.filter((p) => p.h.bucket === bucket).reduce((s, p) => s + p.cut, 0);
  return { actual, target, cut, newActual: actual - cut };
}

function SavingsPlanCard({ bucket, fmt, newRate }: {
  bucket: { actual: number; target: number; newActual: number };
  fmt: (v: number) => string;
  newRate: number;
}) {
  const meta = BUCKET_LABELS.savings;
  const delta = Math.max(0, bucket.newActual - bucket.actual);
  const over = bucket.newActual >= bucket.target;
  return (
    <div className={budget.bucket} data-bucket="savings">
      <div className={budget.bucketHead}>
        <div className={budget.bucketTitle}>
          <span className={budget.bucketEmoji}>{meta.emoji}</span>
          <h2>{meta.label} <span className={budget.pct}>{meta.pct}</span></h2>
        </div>
      </div>
      <div className={budget.bucketTagline}>{meta.tagline}</div>
      <div className={budget.bucketActual}>{fmt(bucket.newActual)}</div>
      <div className={budget.bucketSubline}>
        <span className={budget.bucketTargetInline}>Target <b>{fmt(bucket.target)}</b></span>
        <span className={`${budget.bucketChip} ${over ? budget.chipOk : budget.chipUnder}`}>
          {over ? `ON TARGET · ${Math.round(newRate * 100)}%` : `${Math.round(newRate * 100)}% RATE`}
        </span>
      </div>
      <div className={styles.planSavingsMeta}>
        was <b>{fmt(bucket.actual)}</b>
        {delta > 0 && <> · <span className={styles.planDeltaPos}>+{fmt(delta)}</span> from cuts below</>}
      </div>
    </div>
  );
}

function SubPlanCard({ bucket, data, rows, fmt, onChange, locked }: {
  bucket: "needs" | "wants";
  data: { actual: number; target: number; cut: number; newActual: number };
  rows: Array<{ h: SubCategoryHistory; pct: number; monthly: number; newTarget: number; cut: number }>;
  fmt: (v: number) => string;
  onChange: (key: string, pct: number) => void;
  locked?: boolean;
}) {
  const meta = BUCKET_LABELS[bucket];
  const chipClass = data.newActual <= data.target ? budget.chipOk : budget.chipOver;
  const chipText = data.newActual <= data.target
    ? `UNDER TARGET`
    : `OVER ${fmt(data.newActual - data.target)}`;
  return (
    <div className={budget.bucket} data-bucket={bucket}>
      <div className={budget.bucketHead}>
        <div className={budget.bucketTitle}>
          <span className={budget.bucketEmoji}>{meta.emoji}</span>
          <h2>{meta.label} <span className={budget.pct}>{meta.pct}</span></h2>
        </div>
      </div>
      <div className={budget.bucketTagline}>{meta.tagline}</div>
      <div className={budget.bucketActual}>{fmt(data.newActual)}</div>
      <div className={budget.bucketSubline}>
        <span className={budget.bucketTargetInline}>Target <b>{fmt(data.target)}</b></span>
        <span className={`${budget.bucketChip} ${chipClass}`}>{chipText}</span>
      </div>
      {data.cut > 0 && (
        <div className={styles.planSavingsMeta}>
          trimming <span className={styles.planDeltaPos}>{fmt(data.cut)}/mo</span> from {rows.filter((r) => r.pct > 0).length} line{rows.filter((r) => r.pct > 0).length === 1 ? "" : "s"}
        </div>
      )}

      <div className={budget.subitems}>
        {rows.length === 0 && <div className={styles.simEmptyRow}>No {bucket} spend yet.</div>}
        {rows.map((r) => (
          <PlanSubRow key={keyOf(r.h)} row={r} fmt={fmt} onChange={onChange} locked={locked} />
        ))}
      </div>
    </div>
  );
}

function PlanSubRow({ row, fmt, onChange, locked }: {
  row: { h: SubCategoryHistory; pct: number; monthly: number; newTarget: number; cut: number };
  fmt: (v: number) => string;
  onChange: (key: string, pct: number) => void;
  locked?: boolean;
}) {
  const key = keyOf(row.h);
  const partial = row.h.activeMonths > 0 && row.h.windowLen > 0 && row.h.activeMonths < row.h.windowLen;
  return (
    <div className={budget.subcat}>
      <div className={budget.subcatHead} role="group" aria-label={`Plan for ${row.h.sub}`}>
        <span className={budget.scLabel} title={row.h.sub}>
          {row.h.sub}
          {partial && (
            <span className={styles.planSubCoverage} title={`Spent in ${row.h.activeMonths} of the last ${row.h.windowLen} months — average smoothed across the full window.`}>
              {" "}· in {row.h.activeMonths}/{row.h.windowLen} mo
            </span>
          )}
        </span>
        <span className={budget.scCount}>{fmt(row.monthly)}</span>
        <span className={`${budget.scTotal} ${row.pct > 0 ? styles.planNewTargetChanged : ""}`}>
          {fmt(row.newTarget)}
        </span>
      </div>
      <div className={styles.planSliderRow}>
        <input
          type="range"
          className={styles.planSlider}
          min={0}
          max={MAX_TRIM_PCT}
          step={5}
          value={row.pct}
          onChange={(e) => onChange(key, Number(e.target.value))}
          aria-label={`Trim ${row.h.sub} by percentage`}
          style={{ ['--fill' as string]: `${(row.pct / MAX_TRIM_PCT) * 100}%` }}
          disabled={locked}
          title={locked ? "Unlock earlier plan to set another one" : undefined}
        />
        <span className={styles.planSliderPct}>{row.pct}%</span>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────────
 * Step 2 — GoalModeCards
 *
 * Three big choice cards that replace the "Simulate savings" button as the
 * primary first interaction. Picking a card auto-fills the sliders via
 * simulateFromGap() using the target rate implied by that mode.
 * ───────────────────────────────────────────────────────────────────────────── */
function GoalModeCards({
  avgIncome,
  avgSavings,
  newRate,
  activeMode,
  fmt,
  onPick,
}: {
  avgIncome: number;
  avgSavings: number;
  newRate: number;
  activeMode: "catchup" | "stretch" | "custom" | null;
  fmt: (v: number) => string;
  onPick: (mode: "catchup" | "stretch" | "custom") => void;
}) {
  const target20 = Math.max(0, avgIncome * BUCKET_RATIOS.savings - avgSavings);
  const target25 = Math.max(0, avgIncome * (BUCKET_RATIOS.savings + 0.05) - avgSavings);
  const already20 = target20 <= 0;
  const cards: Array<{
    mode: "catchup" | "stretch" | "custom";
    kicker: string;
    name: string;
    hint: string;
    impact: ReactNode;
    disabled?: boolean;
  }> = [
    {
      mode: "catchup",
      kicker: "Recommended",
      name: "Catch up",
      hint: `Hit the ${Math.round(BUCKET_RATIOS.savings * 100)}% savings target.`,
      impact: already20 ? <span className={styles.goalCardImpactMuted}>Already on target</span> : <>+{fmt(target20)}/mo</>,
      disabled: already20,
    },
    {
      mode: "stretch",
      kicker: "Push harder",
      name: "Stretch",
      hint: `Push for ${Math.round((BUCKET_RATIOS.savings + 0.05) * 100)}% in 6 months.`,
      impact: <>+{fmt(target25)}/mo</>,
    },
    {
      mode: "custom",
      kicker: "Your call",
      name: "Freestyle",
      hint: "Clear the sliders and pick the cuts yourself.",
      impact: activeMode === "custom" && newRate > 0 ? <>at <b>{Math.round(newRate * 100)}%</b></> : <span className={styles.goalCardImpactMuted}>—</span>,
    },
  ];

  return (
    <div className={styles.goalCards} role="radiogroup" aria-label="Plan goal mode">
      {cards.map((c) => (
        <button
          key={c.mode}
          type="button"
          role="radio"
          aria-checked={activeMode === c.mode}
          disabled={c.disabled}
          className={`${styles.goalCard} ${activeMode === c.mode ? styles.goalCardActive : ""}`}
          onClick={() => onPick(c.mode)}
        >
          <span className={styles.goalCardKicker}>{c.kicker}</span>
          <span className={styles.goalCardName}>{c.name}</span>
          <span className={styles.goalCardHint}>{c.hint}</span>
          <span className={typeof c.impact === "string" ? styles.goalCardImpactMuted : styles.goalCardImpact}>
            {c.impact}
          </span>
        </button>
      ))}
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────────
 * Step 4 — WhatHappensNext
 *
 * Shows BEFORE the user clicks Lock. Makes the three non-obvious consequences
 * explicit: Monthly View will inherit the targets, a goal will appear, and
 * the goal starts at $0 by design (user tops up at month-end with actual).
 * ───────────────────────────────────────────────────────────────────────────── */
function WhatHappensNext({
  months,
  monthlyCut,
  newRate,
  fmt,
}: {
  months: string[];
  monthlyCut: number;
  newRate: number;
  fmt: (v: number) => string;
}) {
  const monthRange = months.length === 1 ? months[0] : `${months[0]} → ${months[months.length - 1]}`;
  const total = monthlyCut * months.length;
  const monthly = Math.round(monthlyCut);
  return (
    <aside className={styles.whatNext} aria-label="What locking this plan will do">
      <div className={styles.whatNextHead}>
        <span aria-hidden="true">👉</span>
        <span>Here&apos;s what happens when you lock:</span>
      </div>
      <ul className={styles.whatNextList}>
        <li className={styles.whatNextItem}>
          <span className={`${styles.whatNextIcon} ${styles.whatNextOk}`} aria-hidden="true">✓</span>
          <span>Your <b>Monthly View targets</b> update for <b>{monthRange}</b> ({months.length} month{months.length === 1 ? "" : "s"}) — every sub-category you trimmed above gets a cap.</span>
        </li>
        <li className={styles.whatNextItem}>
          <span className={`${styles.whatNextIcon} ${styles.whatNextOk}`} aria-hidden="true">✓</span>
          <span>A new <b>Savings goal</b> appears under Goals worth <b>{fmt(total)}</b> (<b>{fmt(monthly)}</b>/mo × {months.length}). New rate: <b>{Math.round(newRate * 100)}%</b>.</span>
        </li>
        <li className={styles.whatNextItem}>
          <span className={`${styles.whatNextIcon} ${styles.whatNextWarn}`} aria-hidden="true">!</span>
          <span>The goal <b>starts at ₹0 on purpose</b>. At each month-end, open Goals and top it up with what you <i>actually</i> saved — not the plan target. Keeps your savings rate honest.</span>
        </li>
        <li className={styles.whatNextItem}>
          <span className={`${styles.whatNextIcon} ${styles.whatNextInfo}`} aria-hidden="true">i</span>
          <span>You can <b>unlock any time</b> to re-plan — actual savings stay credited.</span>
        </li>
      </ul>
    </aside>
  );
}
