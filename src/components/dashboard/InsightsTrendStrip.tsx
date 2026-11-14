"use client";

import { useState } from "react";
import { useCurrency } from "@/context/CurrencyContext";
import { useHideAmounts } from "@/context/HideAmountsContext";
import { useFinance } from "@/context/FinanceContext";
import type { MultiMonthInsights } from "@/lib/insights";
import styles from "./insights.module.css";

interface Props {
  multi: MultiMonthInsights;
  activeMonth: string;
  onPickMonth: (month: string) => void;
}

type SeriesKey = "income" | "savings" | "needs" | "wants";

interface Bar {
  key: SeriesKey;
  label: string;
  value: number;
  pctOfIncome: number;
  colorClass: string;
}

export default function InsightsTrendStrip({ multi, activeMonth, onPickMonth }: Props) {
  const currency = useCurrency();
  const { currentMonth } = useFinance();
  const { mask } = useHideAmounts();
  const fmt = (v: number) => mask(currency.format(v, currentMonth));

  // Shared Y-scale across the window so bars are comparable month-to-month.
  const peak = Math.max(
    1,
    ...multi.trend.map((p) => Math.max(p.income, p.savings, p.needs, p.wants)),
  );

  const [hover, setHover] = useState<null | {
    month: string; key: SeriesKey; label: string; value: number; pctOfIncome: number;
  }>(null);

  return (
    <div className={styles.trendCard}>
      <div className={styles.trendHead}>
        <div>
          <h3 className={styles.trendTitle}>Last {multi.months.length} months</h3>
          <p className={styles.trendSub}>
            Four bars per month — <b>Income</b>, <b>Savings</b>, <b>Needs</b>, <b>Wants</b>. Hover any bar for the rupee amount.
          </p>
        </div>
        <div className={styles.trendLegend}>
          <span><span className={`${styles.trendSwatch} ${styles.swatchIncome}`} />Income</span>
          <span><span className={`${styles.trendSwatch} ${styles.swatchSavings}`} />Savings</span>
          <span><span className={`${styles.trendSwatch} ${styles.swatchNeeds}`} />Needs</span>
          <span><span className={`${styles.trendSwatch} ${styles.swatchWants}`} />Wants</span>
        </div>
      </div>

      <div className={styles.groupBarRow} role="group" aria-label="Month-by-month 4-bar breakdown">
        {multi.trend.map((p) => {
          const active = p.month === activeMonth;
          const denom = Math.max(1, p.income);
          const bars: Bar[] = [
            { key: "income",  label: "Income",  value: Math.max(0, p.income),   pctOfIncome: 1,                      colorClass: styles.barFillIncome },
            { key: "savings", label: "Savings", value: Math.max(0, p.savings),  pctOfIncome: Math.max(0, p.savings) / denom, colorClass: styles.barFillSavings },
            { key: "needs",   label: "Needs",   value: Math.max(0, p.needs),    pctOfIncome: Math.max(0, p.needs)   / denom, colorClass: styles.barFillNeeds },
            { key: "wants",   label: "Wants",   value: Math.max(0, p.wants),    pctOfIncome: Math.max(0, p.wants)   / denom, colorClass: styles.barFillWants },
          ];
          return (
            <div
              key={p.month}
              className={`${styles.monthGroup} ${active ? styles.monthGroupActive : ""}`}
              onClick={() => onPickMonth(p.month)}
              role="button"
              tabIndex={0}
              aria-pressed={active}
              aria-label={`${p.month} — income ${fmt(p.income)}`}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPickMonth(p.month); } }}
            >
              <div className={styles.monthBars}>
                {bars.map((b) => {
                  const h = Math.max(2, (b.value / peak) * 100); // min 2% so empty bars are visible
                  const isHover = hover?.month === p.month && hover?.key === b.key;
                  return (
                    <div
                      key={b.key}
                      className={styles.barColumn}
                      onMouseEnter={() => setHover({ month: p.month, key: b.key, label: b.label, value: b.value, pctOfIncome: b.pctOfIncome })}
                      onMouseLeave={() => setHover(null)}
                      title={`${b.label}: ${fmt(b.value)}${b.key === "income" || p.income < 1 || b.pctOfIncome > 3 ? "" : ` · ${Math.round(b.pctOfIncome * 100)}% of income`}`}
                    >
                      {isHover && (
                        <div className={styles.barTooltip} role="tooltip">
                          <div className={styles.barTooltipLabel}>{b.label}</div>
                          <div className={styles.barTooltipValue}>{fmt(b.value)}</div>
                          {b.key !== "income" && p.income >= 1 && b.pctOfIncome <= 3 && (
                            <div className={styles.barTooltipMeta}>{Math.round(b.pctOfIncome * 100)}% of income</div>
                          )}
                        </div>
                      )}
                      <div
                        className={`${styles.barFill} ${b.colorClass} ${isHover ? styles.barFillHover : ""}`}
                        style={{ height: `${h}%` }}
                        aria-hidden
                      >
                        {b.key === "income"
                          ? p.income >= 1 && h >= 12 && <span className={styles.barInnerLabel}>100%</span>
                          : p.income >= 1 && h >= 12 && b.pctOfIncome >= 0.04 && b.pctOfIncome <= 3 && (
                              <span className={styles.barInnerLabel}>{Math.round(b.pctOfIncome * 100)}%</span>
                            )
                        }
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className={styles.monthFoot}>
                <div className={styles.monthLabel}>{p.month.split(" ")[0]}</div>
                <div className={styles.monthIncome}>{fmt(p.income)}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Hidden a11y table so the chart is readable without hover. */}
      <table className={styles.trendSrOnly}>
        <thead>
          <tr><th>Month</th><th>Income</th><th>Savings</th><th>Needs</th><th>Wants</th></tr>
        </thead>
        <tbody>
          {multi.trend.map((p) => (
            <tr key={p.month}>
              <th scope="row">{p.month}</th>
              <td>{fmt(p.income)}</td>
              <td>{fmt(p.savings)}</td>
              <td>{fmt(p.needs)}</td>
              <td>{fmt(p.wants)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
