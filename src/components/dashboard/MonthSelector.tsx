"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CURRENT_MONTH } from "@/lib/finance-data";
import styles from "./dashboard.module.css";

interface Props {
  /** Months sorted newest-first, "Mmm YYYY" format. */
  months: string[];
  current: string;
  onChange: (m: string) => void;
}

function monthDate(m: string): Date { return new Date(`1 ${m}`); }

function groupByYear(months: string[]): Array<{ year: number; months: string[] }> {
  const map = new Map<number, string[]>();
  for (const m of months) {
    const y = monthDate(m).getFullYear();
    if (!map.has(y)) map.set(y, []);
    map.get(y)!.push(m);
  }
  return Array.from(map.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([year, months]) => ({ year, months }));
}

export default function MonthSelector({ months, current, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onEsc);
    };
  }, [open]);

  const grouped = useMemo(() => groupByYear(months), [months]);
  const pick = (m: string) => { onChange(m); setOpen(false); };
  const isCurrent = current === CURRENT_MONTH;

  return (
    <div className={styles.monthSelWrap} ref={wrapRef}>
      <button
        type="button"
        className={`${styles.monthSelBtn} ${open ? styles.monthSelBtnOpen : ""}`}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <span className={styles.monthSelCalendarIcon} aria-hidden>📅</span>
        <span className={styles.monthSelLabel}>{current}</span>
        {isCurrent && <span className={styles.monthSelNowBadge} aria-label="Current month">Now</span>}
        <span className={styles.monthSelCaret} aria-hidden>▾</span>
      </button>
      {open && (
        <div role="menu" className={styles.monthSelPop}>
          {grouped.map(({ year, months: ms }) => (
            <div key={year} className={styles.monthSelGroup}>
              <div className={styles.monthSelYear}>{year}</div>
              <div className={styles.monthSelGrid}>
                {ms.map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="menuitemradio"
                    aria-checked={current === m}
                    className={`${styles.monthSelCell} ${current === m ? styles.monthSelCellActive : ""}`}
                    onClick={() => pick(m)}
                  >
                    {m.split(" ")[0]}
                    {m === CURRENT_MONTH && <span className={styles.monthSelCellNow}>Now</span>}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
