"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useFinance } from "@/context/FinanceContext";
import {
  computeGoalFunded,
  computeGoalMonthlySplit,
  fmtShort,
} from "@/lib/finance-calc";
import { MONTHS, PEOPLE } from "@/lib/finance-data";
import Icon, { type IconName } from "@/components/Icon";
import type { Goal, GoalStatus } from "@/lib/types";
import styles from "./dashboard.module.css";
import GoalStatusMenu from "./GoalStatusMenu";
import NewGoalModal from "./NewGoalModal";
import ConfirmModal from "./ConfirmModal";

const STATUS_LABELS: Record<GoalStatus, string> = {
  inprogress: "In Progress",
  onhold: "On Hold",
  completed: "Completed",
  cancelled: "Cancelled",
};

const STATUS_ICON: Record<GoalStatus, IconName> = {
  inprogress: "play",
  onhold: "pause",
  completed: "check",
  cancelled: "stop",
};

export default function GoalsTab() {
  const {
    goals,
    txns,
    goalHistory,
    goalPartnerSplit,
    updateGoalStatus,
    removeGoal,
    currentMonth,
    planFeatures,
  } = useFinance();

  const [modalOpen, setModalOpen] = useState(false);
  const [prefill, setPrefill] = useState<{ name: string; target: number; monthly: number } | null>(null);
  const [menuGoalId, setMenuGoalId] = useState<string | null>(null);
  const [menuAnchor, setMenuAnchor] = useState<HTMLElement | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleteGoalId, setDeleteGoalId] = useState<string | null>(null);
  const menuBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Detect pre-fill query from Insights simulation and auto-open modal.
  const searchParams = useSearchParams();
  const router = useRouter();
  useEffect(() => {
    if (searchParams.get("prefill") !== "1") return;
    const name = searchParams.get("name") ?? "";
    const target = Number(searchParams.get("target") ?? "");
    const monthly = Number(searchParams.get("monthly") ?? "");
    if (!name || !Number.isFinite(target) || target <= 0) return;
    setPrefill({ name, target, monthly: Number.isFinite(monthly) ? monthly : 0 });
    setModalOpen(true);
    // Strip the prefill params so a refresh doesn't re-open the modal.
    const next = new URLSearchParams(searchParams.toString());
    for (const k of ["prefill", "name", "target", "monthly"]) next.delete(k);
    router.replace(next.toString() ? `/dashboard?${next.toString()}` : "/dashboard?tab=goals", { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const computed = useMemo(() => {
    return goals.map((g) => {
      const { funded, statusAfter } = computeGoalFunded(g, txns, goalHistory);
      return { ...g, funded, effectiveStatus: statusAfter };
    });
  }, [goals, txns, goalHistory]);

  useEffect(() => {
    computed.forEach((item) => {
      if (item.effectiveStatus !== item.status) {
        updateGoalStatus(item.id, item.effectiveStatus);
      }
    });
  }, [computed, updateGoalStatus]);

  function openMenu(goalId: string) {
    const btn = menuBtnRefs.current[goalId];
    if (!btn) return;
    setMenuGoalId(goalId);
    setMenuAnchor(btn);
  }

  function closeMenu() {
    setMenuGoalId(null);
    setMenuAnchor(null);
  }

  return (
    <div>
      <div className={styles.goalsHeader}>
        <h2>
          <Icon name="target" size={18} /> Your savings goals
        </h2>
        <button
          type="button"
          className={styles.btnPrimary}
          onClick={() => setModalOpen(true)}
          disabled={!planFeatures.goals}
          data-tour="new-goal"
          title={planFeatures.goals ? "Create a new goal" : "Creating goals is a Pro feature — upgrade to unlock."}
        >
          <Icon name="plus" size={14} /> {planFeatures.goals ? "New goal" : "New goal (Pro)"}
        </button>
      </div>

      <div className={styles.infoNote} data-tour="goals-purpose">
        <Icon name="info" size={14} />
        <span>
          Goals auto-complete when the target is reached. You can <strong>Cancel</strong>,{" "}
          <strong>Pause</strong>, or <strong>Mark Complete</strong> from the three-dot menu.
        </span>
      </div>

      {computed.length === 0 ? (
        <div className={styles.infoNote} style={{ justifyContent: "center", padding: "1.5rem" }}>
          <Icon name="target" size={16} />
          <span>No goals yet. Set one from <strong>Plan & Progress</strong>, or press <strong>+ New goal</strong>.</span>
        </div>
      ) : (
        <div className={styles.goalsGrid}>
          {computed.map((g) => (
            <GoalCard
              key={g.id}
              goal={g}
              funded={g.funded}
              currentMonth={currentMonth}
              onMenu={() => openMenu(g.id)}
              registerRef={(el) => {
                menuBtnRefs.current[g.id] = el;
              }}
              historyFor={(goal) =>
                computeGoalMonthlySplit(goal, txns, goalHistory, goalPartnerSplit)
              }
            />
          ))}
        </div>
      )}

      <SavingSuggestions goalCount={computed.length} />

      {menuAnchor && menuGoalId && (
        <GoalStatusMenu
          anchor={menuAnchor}
          current={goals.find((g) => g.id === menuGoalId)?.status ?? "inprogress"}
          onPick={(s) => updateGoalStatus(menuGoalId, s)}
          onDelete={() => {
            setDeleteGoalId(menuGoalId);
            setDeleteConfirmOpen(true);
            closeMenu();
          }}
          onClose={closeMenu}
        />
      )}

      {modalOpen && (
        <NewGoalModal
          onClose={() => { setModalOpen(false); setPrefill(null); }}
          prefill={prefill}
        />
      )}

      <ConfirmModal
        open={deleteConfirmOpen}
        tone="danger"
        title="Delete goal?"
        body="All history and progress will be lost. This action cannot be undone."
        confirmLabel="Delete"
        onConfirm={() => {
          setDeleteConfirmOpen(false);
          if (deleteGoalId) removeGoal(deleteGoalId);
          setDeleteGoalId(null);
        }}
        onClose={() => setDeleteConfirmOpen(false)}
      />
    </div>
  );
}

interface Suggestion {
  icon: string;
  title: string;
  horizon: string;
  risk: "Low" | "Very Low" | "Low-Med";
  blurb: string;
  how: string;
}

const SUGGESTIONS: Suggestion[] = [
  {
    icon: "🏦",
    title: "Fixed Deposit (FD)",
    horizon: "6 months – 5 years",
    risk: "Very Low",
    blurb: "Lock a one-time lump sum at a guaranteed interest rate for a fixed term.",
    how: "Open an FD at your bank for the exact amount your goal needs; the bank withholds it until the maturity date you pick. Zero temptation to spend.",
  },
  {
    icon: "📆",
    title: "Recurring Deposit (RD)",
    horizon: "6 months – 5 years",
    risk: "Very Low",
    blurb: "Auto-debit a fixed amount into a locked deposit every month.",
    how: "Great for goals with a monthly plan — the bank pulls, say, $200 on the 1st of every month into the RD. No action needed, and you can’t accidentally spend it.",
  },
  {
    icon: "🔁",
    title: "Standing instruction to a separate savings a/c",
    horizon: "Any",
    risk: "Very Low",
    blurb: "Automatic monthly transfer to a sister savings account used only for this goal.",
    how: "Set a standing instruction with your bank: on payday, move the goal amount to a secondary account. Out of sight = out of spending.",
  },
  {
    icon: "🌊",
    title: "Auto-sweep / Liquid account",
    horizon: "Any",
    risk: "Very Low",
    blurb: "Sweep idle balance above a threshold into a higher-interest liquid account.",
    how: "Most banks let you set a sweep rule — balance above your spending buffer auto-moves to a higher-yield pocket. You still get instant access when the goal matures.",
  },
  {
    icon: "📜",
    title: "Government bonds (SGB / T-bills)",
    horizon: "1 – 8 years",
    risk: "Very Low",
    blurb: "Sovereign-backed bonds with fixed payouts; ideal for long-horizon goals.",
    how: "Buy once through your bank or broker. Interest credits straight into your account on a schedule, principal returns at maturity — fully automated.",
  },
  {
    icon: "📈",
    title: "Short-term debt mutual fund (SIP)",
    horizon: "1 – 3 years",
    risk: "Low",
    blurb: "Monthly SIP into a short-duration or liquid debt fund — better yield than savings a/c.",
    how: "Start a SIP equal to your goal’s monthly set-aside. The amount auto-debits every month, and you redeem at maturity. Avoid equity for short-horizon goals.",
  },
  {
    icon: "🛡",
    title: "Emergency buffer first",
    horizon: "Always",
    risk: "Very Low",
    blurb: "Before locking money, keep 3–6 months of expenses in a liquid savings account.",
    how: "Goals shouldn’t compete with emergencies. If your emergency fund isn’t full, send the monthly set-aside there first, then start the FD/RD once it’s built.",
  },
  {
    icon: "💸",
    title: "Pay yourself first",
    horizon: "Any",
    risk: "Very Low",
    blurb: "Move the goal amount the day salary lands, not at month-end.",
    how: "Schedule the auto-transfer for payday + 1. Budgeting from what’s left (instead of saving what’s left) is the single biggest behavioural win.",
  },
];

function SavingSuggestions({ goalCount }: { goalCount: number }) {
  const [expanded, setExpanded] = useState(goalCount === 0);
  return (
    <section className={styles.suggestionsBlock}>
      <header className={styles.suggestionsHead} onClick={() => setExpanded((v) => !v)} role="button" aria-expanded={expanded}>
        <div>
          <h3 className={styles.suggestionsTitle}>
            <Icon name="target" size={16} /> Smart ways to actually save for these goals
          </h3>
          <p className={styles.suggestionsSub}>
            Hand-picked automation ideas so money moves to your goal <b>without</b> you having to remember each month.
          </p>
        </div>
        <span className={styles.suggestionsCaret} aria-hidden>{expanded ? "▴" : "▾"}</span>
      </header>
      {expanded && (
        <div className={styles.suggestionsGrid}>
          {SUGGESTIONS.map((s) => (
            <div key={s.title} className={styles.suggestionCard}>
              <div className={styles.suggestionTop}>
                <span className={styles.suggestionIcon} aria-hidden>{s.icon}</span>
                <div className={styles.suggestionTitle}>{s.title}</div>
              </div>
              <div className={styles.suggestionMeta}>
                <span className={styles.suggestionChip}>⏱ {s.horizon}</span>
                <span className={`${styles.suggestionChip} ${styles.suggestionChipRisk}`}>⚖ {s.risk} risk</span>
              </div>
              <p className={styles.suggestionBlurb}>{s.blurb}</p>
              <p className={styles.suggestionHow}><b>How:</b> {s.how}</p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

interface GoalCardProps {
  goal: Goal;
  funded: number;
  currentMonth: string;
  onMenu: () => void;
  registerRef: (el: HTMLButtonElement | null) => void;
  historyFor: (goal: Goal) => { A: Record<string, number>; B: Record<string, number> };
}

function GoalCard({ goal, funded, currentMonth, onMenu, registerRef, historyFor }: GoalCardProps) {
  const pct = Math.min(100, Math.round((funded / goal.target) * 100));
  const remaining = Math.max(0, goal.target - funded);
  const split = historyFor(goal);
  const maxMonthly = Math.max(
    ...MONTHS.map((m) => Math.max(split.A[m] || 0, split.B[m] || 0)),
    1,
  );
  const statusLabel = STATUS_LABELS[goal.status];
  const statusIcon = STATUS_ICON[goal.status];
  const statusCls =
    goal.status === "inprogress"
      ? styles.goalStatusInprogress
      : goal.status === "onhold"
        ? styles.goalStatusOnhold
        : goal.status === "completed"
          ? styles.goalStatusCompleted
          : styles.goalStatusCancelled;

  // Use the rolling MONTHS window (newest → oldest) in ascending order so the
  // "funded per month" bars line up with the rest of the dashboard.
  const monthsAsc = [...MONTHS].reverse();

  return (
    <div
      className={styles.goalCard}
      style={{ ["--goal-color" as string]: goal.color }}
      data-status={goal.status}
    >
      <div className={styles.goalTop}>
        <div className={styles.goalIconWrap}>
          <Icon name={goal.icon as IconName} size={18} />
        </div>
        <div className={styles.goalTopRight}>
          <span className={`${styles.goalStatusBadge} ${statusCls}`}>
            <Icon name={statusIcon} size={10} /> {statusLabel}
          </span>
          <button
            ref={registerRef}
            type="button"
            className={styles.goalMenuBtn}
            title="Change status"
            onClick={(e) => {
              e.stopPropagation();
              onMenu();
            }}
          >
            <Icon name="more" size={14} />
          </button>
        </div>
      </div>
      <h3>{goal.name}</h3>
      {goal.sourcePlanId && (
        <div style={{ marginBottom: "8px" }}>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent("tour:switch-tab", { detail: { tab: "comparison" } }))}
            style={{
              background: "var(--brand-light)",
              color: "var(--brand-dark)",
              border: "none",
              padding: "4px 8px",
              borderRadius: "4px",
              fontSize: "12px",
              fontWeight: 600,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
            }}
          >
            🔗 Linked to your Plan
          </button>
        </div>
      )}
      <div className={styles.goalDeadline}>
        <Icon name="calendar" size={11} /> Target: {goal.deadline}
      </div>
      <div className={styles.goalAmounts}>
        <span className={styles.gaCurrent}>{fmtShort(funded)}</span>
        <span className={styles.gaTarget}>of {fmtShort(goal.target)}</span>
      </div>
      <div className={styles.goalBar}>
        <div className={styles.goalBarFill} style={{ width: `${pct}%` }} />
      </div>
      <div className={styles.goalMeta}>
        <span className={styles.gpPct}>{pct}% funded</span>
        <span className={styles.gpRemain}>
          {goal.status === "completed"
            ? "Completed"
            : goal.status === "cancelled"
              ? "Cancelled"
              : goal.status === "onhold"
                ? "On hold"
                : remaining > 0
                  ? `${fmtShort(remaining)} to go`
                  : "Reached!"}
        </span>
      </div>

      <div className={styles.goalHistory}>
        <div className={styles.ghTitle}>
          <Icon name="bar-chart" size={11} /> Funded per month
          <span className={styles.ghLegend}>
            <span>
              <span className={styles.ghLegendDot} style={{ background: PEOPLE.A.color }} />
              You
            </span>
            <span>
              <span className={styles.ghLegendDot} style={{ background: PEOPLE.B.color }} />
              Partner
            </span>
          </span>
        </div>
        <div className={styles.ghBars}>
          {monthsAsc.map((m) => {
            const aAmt = split.A[m] || 0;
            const bAmt = split.B[m] || 0;
            const hA = aAmt > 0 ? Math.max(4, (aAmt / maxMonthly) * 50) : 0;
            const hB = bAmt > 0 ? Math.max(4, (bAmt / maxMonthly) * 50) : 0;
            const isCurrent = m === currentMonth;
            return (
              <div key={m} className={styles.ghCol}>
                <div className={styles.ghAmt}>
                  {aAmt > 0 ? fmtShort(aAmt) : ""}
                  {bAmt > 0 ? `${aAmt > 0 ? " / " : ""}${fmtShort(bAmt)}` : ""}
                  {aAmt === 0 && bAmt === 0 ? "—" : ""}
                </div>
                <div className={styles.ghStack}>
                  <div
                    className={`${styles.ghBar} ${isCurrent ? styles.ghBarCurrent : ""}`}
                    style={{ height: hA, background: PEOPLE.A.color }}
                  />
                  <div
                    className={`${styles.ghBar} ${
                      isCurrent ? styles.ghBarCurrentPartner : ""
                    }`}
                    style={{ height: hB, background: PEOPLE.B.color }}
                  />
                </div>
                <div className={styles.ghM}>{m.split(" ")[0]}</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
