"use client";

import { useFinance } from "@/context/FinanceContext";
import { useCurrency, CURRENCIES, type Currency } from "@/context/CurrencyContext";
import styles from "./dashboard.module.css";

export default function GlobalCurrencyPicker() {
  const { currentMonth } = useFinance();
  const { getCurrencyForMonth, setCurrencyForMonth, applyToAllMonths } = useCurrency();
  const cur = getCurrencyForMonth(currentMonth);

  return (
    <div className={styles.currencyPickerWrap} title={`Currency (${cur}) · click "all" to apply to every month`}>
      <select
        className={styles.currencyPickerSelect}
        value={cur}
        aria-label="Currency"
        onChange={(e) => setCurrencyForMonth(currentMonth, e.target.value as Currency)}
      >
        {CURRENCIES.map((c) => (
          <option key={c} value={c}>{c}</option>
        ))}
      </select>
      <button
        type="button"
        className={styles.currencyPickerAll}
        onClick={() => applyToAllMonths(cur)}
        title={`Apply ${cur} to every month`}
      >
        all
      </button>
    </div>
  );
}
