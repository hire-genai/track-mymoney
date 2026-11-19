"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export const CURRENCIES = ["INR", "USD", "SGD", "EUR", "GBP", "AUD", "CAD", "JPY", "AED"] as const;
export type Currency = typeof CURRENCIES[number];

const KEY_DEFAULT = "tmm.currency.default";
const KEY_PER_MONTH = "tmm.currency.months";

interface CurrencyCtx {
  defaultCurrency: Currency;
  perMonth: Record<string, Currency>;
  getCurrencyForMonth: (month: string) => Currency;
  setCurrencyForMonth: (month: string, c: Currency) => void;
  setDefaultCurrency: (c: Currency) => void;
  /** Apply the given currency to every month (resets per-month overrides). */
  applyToAllMonths: (c: Currency) => void;
  format: (amount: number, month?: string) => string;
}

const Context = createContext<CurrencyCtx | null>(null);

/** Guess a sensible default from the browser locale. Server returns INR as a safe fallback. */
function guessLocaleCurrency(): Currency {
  if (typeof navigator === "undefined") return "INR";
  try {
    const locale = navigator.language || "en-US";
    const fmt = new Intl.NumberFormat(locale, { style: "currency", currency: "USD" });
    const resolved = fmt.resolvedOptions().locale;
    // Simple region → currency map covering common cases.
    const region = resolved.split("-")[1]?.toUpperCase() ?? "US";
    const map: Record<string, Currency> = {
      IN: "INR", US: "USD", SG: "SGD", GB: "GBP", AU: "AUD",
      CA: "CAD", JP: "JPY", AE: "AED", DE: "EUR", FR: "EUR",
      ES: "EUR", IT: "EUR", NL: "EUR", IE: "EUR", PT: "EUR",
    };
    return map[region] ?? "INR";
  } catch {
    return "INR";
  }
}

function readSavedDefault(): Currency | null {
  if (typeof window === "undefined") return null;
  try {
    const saved = localStorage.getItem(KEY_DEFAULT) as Currency | null;
    if (saved && (CURRENCIES as readonly string[]).includes(saved)) return saved;
  } catch { /* noop */ }
  return null;
}

function readSavedPerMonth(): Record<string, Currency> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(KEY_PER_MONTH);
    if (raw) return JSON.parse(raw) as Record<string, Currency>;
  } catch { /* noop */ }
  return {};
}

export function CurrencyProvider({ children }: { children: React.ReactNode }) {
  // IMPORTANT: Both SSR and the first client render must produce the SAME
  // output or React will throw a hydration mismatch wherever a currency symbol
  // is printed. We therefore always start with "INR" (the SSR default) and
  // defer reading localStorage/locale to an effect that runs AFTER hydration.
  const [defaultCurrency, setDefaultCurrencyState] = useState<Currency>("INR");
  const [perMonth, setPerMonth] = useState<Record<string, Currency>>({});
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // Post-hydration: load the user's saved choice (or guess from locale).
    // Any resulting symbol change is a plain client-side update, not an SSR
    // mismatch, so React is happy.
    const saved = readSavedDefault();
    setDefaultCurrencyState(saved ?? guessLocaleCurrency());
    setPerMonth(readSavedPerMonth());
    setReady(true);
  }, []);

  const setDefaultCurrency = useCallback((c: Currency) => {
    setDefaultCurrencyState(c);
    try { localStorage.setItem(KEY_DEFAULT, c); } catch { /* noop */ }
  }, []);

  const setCurrencyForMonth = useCallback((month: string, c: Currency) => {
    setPerMonth((prev) => {
      const next = { ...prev, [month]: c };
      try { localStorage.setItem(KEY_PER_MONTH, JSON.stringify(next)); } catch { /* noop */ }
      return next;
    });
  }, []);

  const applyToAllMonths = useCallback((c: Currency) => {
    setDefaultCurrency(c);
    setPerMonth(() => {
      try { localStorage.setItem(KEY_PER_MONTH, "{}"); } catch { /* noop */ }
      return {};
    });
  }, [setDefaultCurrency]);

  const getCurrencyForMonth = useCallback(
    (month: string): Currency => perMonth[month] ?? defaultCurrency,
    [perMonth, defaultCurrency],
  );

  const format = useCallback((amount: number, month?: string): string => {
    const cur = month ? getCurrencyForMonth(month) : defaultCurrency;
    const safe = Number.isFinite(amount) && amount >= 0 ? amount : 0;
    try {
      return new Intl.NumberFormat("en", {
        style: "currency",
        currency: cur,
        maximumFractionDigits: safe >= 1000 ? 0 : 2,
      }).format(safe);
    } catch {
      return `${cur} ${Math.round(safe).toLocaleString()}`;
    }
  }, [defaultCurrency, getCurrencyForMonth]);

  const value = useMemo<CurrencyCtx>(() => ({
    defaultCurrency,
    perMonth,
    getCurrencyForMonth,
    setCurrencyForMonth,
    setDefaultCurrency,
    applyToAllMonths,
    format,
  }), [defaultCurrency, perMonth, getCurrencyForMonth, setCurrencyForMonth, setDefaultCurrency, applyToAllMonths, format]);

  if (!ready) return <Context.Provider value={value}>{children}</Context.Provider>;
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useCurrency(): CurrencyCtx {
  const ctx = useContext(Context);
  if (!ctx) throw new Error("useCurrency must be used inside <CurrencyProvider>");
  return ctx;
}
