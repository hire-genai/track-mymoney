"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

interface Ctx {
  hidden: boolean;
  toggle: () => void;
  /** Mask any formatted monetary string. Pass-through when `hidden=false`. */
  mask: (formatted: string) => string;
}

const HideAmountsCtx = createContext<Ctx | null>(null);

const STORAGE_KEY = "tmm.hideAmounts";

export function HideAmountsProvider({ children }: { children: React.ReactNode }) {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    try {
      const v = window.localStorage.getItem(STORAGE_KEY);
      if (v === "1") setHidden(true);
    } catch { /* noop */ }
  }, []);

  const toggle = useCallback(() => {
    setHidden((prev) => {
      const next = !prev;
      try { window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0"); } catch { /* noop */ }
      return next;
    });
  }, []);

  const mask = useCallback((formatted: string): string => {
    if (!hidden) return formatted;
    // Preserve any leading currency symbol and sign, replace digits with dots so
    // widths line up with tabular-nums. Any group separators collapse to dots too.
    return formatted.replace(/[\d.,]+/g, (match) => "•".repeat(Math.max(4, Math.min(match.length, 8))));
  }, [hidden]);

  const value = useMemo<Ctx>(() => ({ hidden, toggle, mask }), [hidden, toggle, mask]);
  return <HideAmountsCtx.Provider value={value}>{children}</HideAmountsCtx.Provider>;
}

export function useHideAmounts(): Ctx {
  const v = useContext(HideAmountsCtx);
  if (!v) throw new Error("useHideAmounts must be used inside HideAmountsProvider");
  return v;
}
