"use client";

import { useEffect, useRef, useState } from "react";
import { useFinance } from "@/context/FinanceContext";
import { useCurrency, CURRENCIES, type Currency } from "@/context/CurrencyContext";
import styles from "./dashboard.module.css";

const SYMBOLS: Record<Currency, string> = {
  INR: "₹",
  USD: "$",
  SGD: "S$",
  EUR: "€",
  GBP: "£",
  AUD: "A$",
  CAD: "C$",
  JPY: "¥",
  AED: "د.إ",
};

export default function GlobalCurrencyPicker() {
  const { currentMonth } = useFinance();
  const { getCurrencyForMonth, setCurrencyForMonth, applyToAllMonths } = useCurrency();
  const cur = getCurrencyForMonth(currentMonth);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onEsc);
    };
  }, [open]);

  function select(code: Currency) {
    setCurrencyForMonth(currentMonth, code);
    applyToAllMonths(code);
    setOpen(false);
  }

  return (
    <div className={styles.curPickWrap} ref={ref}>
      <button
        type="button"
        className={styles.curPickBtn}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        title={`Currency: ${cur} — click to change`}
      >
        <span className={styles.curPickSym}>{SYMBOLS[cur]}</span>
      </button>
      {open && (
        <div className={styles.curPickPop} role="menu">
          <div className={styles.curPickHead}>Pick currency</div>
          <div className={styles.curPickGrid}>
            {CURRENCIES.map((c) => (
              <button
                key={c}
                type="button"
                className={`${styles.curPickItem} ${c === cur ? styles.curPickItemActive : ""}`}
                onClick={() => select(c)}
                role="menuitem"
              >
                <span className={styles.curPickItemSym}>{SYMBOLS[c]}</span>
                <span className={styles.curPickItemCode}>{c}</span>
              </button>
            ))}
          </div>
          <div className={styles.curPickFoot}>Applies to every month</div>
        </div>
      )}
    </div>
  );
}
