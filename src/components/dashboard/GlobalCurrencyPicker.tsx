"use client";

import { useFinance } from "@/context/FinanceContext";
import { useCurrency, CURRENCIES, type Currency } from "@/context/CurrencyContext";
import ModernSelect from "./ModernSelect";
import styles from "./dashboard.module.css";

export default function GlobalCurrencyPicker() {
  const { currentMonth } = useFinance();
  const { getCurrencyForMonth, setCurrencyForMonth, applyToAllMonths } = useCurrency();
  const cur = getCurrencyForMonth(currentMonth);

  return (
    <div className={styles.currencyPickerWrap} title={`Currency (${cur}) · click "all" to apply to every month`}>
      <ModernSelect<Currency>
        value={cur}
        options={CURRENCIES.map((c) => ({ value: c, label: c }))}
        onChange={(v) => setCurrencyForMonth(currentMonth, v)}
        ariaLabel="Currency"
        compact
      />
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
