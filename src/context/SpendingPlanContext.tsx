"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

export type SpendingPlanBucket = "needs" | "wants";

export interface SpendingTarget {
  bucket: SpendingPlanBucket;
  sub: string;
  /** Target MONTHLY spend in the user's base currency. */
  target: number;
  /** "Mmm YYYY" — month this target applies to. */
  month: string;
  /** Locked plans are shown with a 🔒 in the UI and intended as commitments. */
  locked?: boolean;
  /**
   * "Mmm YYYY" — the last month the lock covers. When today's month is past
   * this, the target auto-unlocks on next load. Null = no auto-unlock.
   */
  lockedUntil?: string | null;
  createdAt?: number;
}

interface Ctx {
  /** Raw map keyed by `${bucket}::${sub}::${month}`. */
  targets: Record<string, SpendingTarget>;
  /** Locked flag per month; read via `isMonthLocked(month)`. */
  monthLocks: Record<string, true>;
  /** Target for a specific month; falls back to nearest previous month that has one. */
  getTarget: (bucket: SpendingPlanBucket, sub: string, month: string) => number | null;
  /** True if the user has committed any locked targets for this month. */
  isMonthLocked: (month: string) => boolean;
  /** List of months (newest first) that have any targets. */
  plannedMonths: string[];
  /** Apply `plan` to each month in `months`. Partial — doesn't touch other months. */
  setTargetsForMonths: (plan: Array<Omit<SpendingTarget, "month" | "createdAt" | "lockedUntil">>, months: string[]) => void;
  /** Unlock a specific month (keeps the targets). */
  unlockMonth: (month: string) => void;
  /** Wipe all targets for a month. */
  clearMonth: (month: string) => void;
  /** Wipe everything. */
  clearAll: () => void;
  updatedAt: number | null;
}

const SpendingPlanCtx = createContext<Ctx | null>(null);
const STORAGE_KEY = "tmm.spendingPlan.v2";
const STORAGE_META = "tmm.spendingPlan.updatedAt.v2";

function keyOf(bucket: SpendingPlanBucket, sub: string, month: string): string {
  return `${bucket}::${sub}::${month}`;
}

function monthTime(m: string): number { return new Date(`1 ${m}`).getTime(); }

/** Current month in "Mmm YYYY" — first-of-month at local midnight. */
function currentMonthLabel(): string {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).toLocaleString("en-US", { month: "short", year: "numeric" });
}

/**
 * Walk the map and auto-unlock any target whose lockedUntil month is strictly
 * earlier than the current month. Returns the (possibly same) map and a flag
 * indicating whether anything changed, so callers can skip a redundant write.
 */
function applyAutoUnlock(map: Record<string, SpendingTarget>): { next: Record<string, SpendingTarget>; changed: boolean } {
  const now = monthTime(currentMonthLabel());
  let changed = false;
  const next: Record<string, SpendingTarget> = {};
  for (const [k, t] of Object.entries(map)) {
    if (t.locked && t.lockedUntil && monthTime(t.lockedUntil) < now) {
      next[k] = { ...t, locked: false };
      changed = true;
    } else {
      next[k] = t;
    }
  }
  return { next, changed };
}

export function SpendingPlanProvider({ children }: { children: React.ReactNode }) {
  const [targets, setTargetsState] = useState<Record<string, SpendingTarget>>({});
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const hydratedFromDb = useRef(false);

  // 1. Fast local hydration so the UI doesn't flicker.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SpendingTarget[];
        const map: Record<string, SpendingTarget> = {};
        for (const t of parsed) map[keyOf(t.bucket, t.sub, t.month)] = t;
        const { next } = applyAutoUnlock(map);
        setTargetsState(next);
      }
      const ts = window.localStorage.getItem(STORAGE_META);
      if (ts) setUpdatedAt(Number(ts) || null);
    } catch { /* noop */ }
  }, []);

  // 2. Authoritative hydration from DB. Overwrites local when server has data.
  // On a 401 (unauth) we silently keep localStorage only.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/spending-plan", { cache: "no-store" });
        if (cancelled) return;
        if (res.status === 401) { hydratedFromDb.current = true; return; }
        if (!res.ok) { hydratedFromDb.current = true; return; }
        const data = await res.json() as { targets: SpendingTarget[]; updatedAt: number | null };
        const map: Record<string, SpendingTarget> = {};
        for (const t of data.targets ?? []) map[keyOf(t.bucket, t.sub, t.month)] = t;
        const { next, changed } = applyAutoUnlock(map);
        if (cancelled) return;
        setTargetsState(next);
        setUpdatedAt(data.updatedAt);
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.values(next)));
          if (data.updatedAt) window.localStorage.setItem(STORAGE_META, String(data.updatedAt));
        } catch { /* noop */ }
        hydratedFromDb.current = true;
        // If auto-unlock changed anything, persist the cleaned state back.
        if (changed) void saveToDb(Object.values(next));
      } catch {
        hydratedFromDb.current = true;
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const saveToDb = useCallback(async (list: SpendingTarget[]) => {
    if (!hydratedFromDb.current) return; // don't overwrite server with pre-hydration state
    try {
      await fetch("/api/spending-plan", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ targets: list }),
      });
    } catch { /* noop — localStorage still has it */ }
  }, []);

  const persist = useCallback((next: Record<string, SpendingTarget>) => {
    setTargetsState(next);
    const now = Date.now();
    setUpdatedAt(now);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.values(next)));
      window.localStorage.setItem(STORAGE_META, String(now));
    } catch { /* noop */ }
    void saveToDb(Object.values(next));
  }, [saveToDb]);

  const setTargetsForMonths = useCallback((plan: Array<Omit<SpendingTarget, "month" | "createdAt" | "lockedUntil">>, months: string[]) => {
    const now = Date.now();
    // Lock horizon = last month in the scope. Auto-unlock trips when today
    // moves past this month.
    const sorted = [...months].sort((a, b) => monthTime(a) - monthTime(b));
    const lockedUntil = sorted[sorted.length - 1] ?? null;
    setTargetsState((prev) => {
      const next = { ...prev };
      for (const m of months) {
        for (const p of plan) {
          next[keyOf(p.bucket, p.sub, m)] = {
            ...p,
            month: m,
            locked: p.locked ?? true,
            lockedUntil: (p.locked ?? true) ? lockedUntil : null,
            createdAt: now,
          };
        }
      }
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.values(next)));
        window.localStorage.setItem(STORAGE_META, String(now));
      } catch { /* noop */ }
      void saveToDb(Object.values(next));
      return next;
    });
    setUpdatedAt(now);
  }, [saveToDb]);

  const unlockMonth = useCallback((month: string) => {
    setTargetsState((prev) => {
      const next = { ...prev };
      for (const [k, t] of Object.entries(next)) {
        if (t.month === month) next[k] = { ...t, locked: false, lockedUntil: null };
      }
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.values(next)));
      } catch { /* noop */ }
      void saveToDb(Object.values(next));
      return next;
    });
  }, [saveToDb]);

  const clearMonth = useCallback((month: string) => {
    setTargetsState((prev) => {
      const next: Record<string, SpendingTarget> = {};
      for (const [k, t] of Object.entries(prev)) if (t.month !== month) next[k] = t;
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.values(next)));
      } catch { /* noop */ }
      void saveToDb(Object.values(next));
      return next;
    });
  }, [saveToDb]);

  const clearAll = useCallback(() => {
    persist({});
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.removeItem(STORAGE_META);
    } catch { /* noop */ }
  }, [persist]);

  const getTarget = useCallback((bucket: SpendingPlanBucket, sub: string, month: string): number | null => {
    const direct = targets[keyOf(bucket, sub, month)];
    if (direct) return direct.target;
    // Fallback: use the most recent earlier month that has a target for this sub.
    const wanted = monthTime(month);
    let best: SpendingTarget | null = null;
    let bestTime = -Infinity;
    for (const t of Object.values(targets)) {
      if (t.bucket !== bucket || t.sub !== sub) continue;
      const tt = monthTime(t.month);
      if (tt > wanted) continue;
      if (tt > bestTime) { bestTime = tt; best = t; }
    }
    return best ? best.target : null;
  }, [targets]);

  const monthLocks = useMemo(() => {
    const out: Record<string, true> = {};
    for (const t of Object.values(targets)) if (t.locked) out[t.month] = true;
    return out;
  }, [targets]);

  const isMonthLocked = useCallback((month: string) => !!monthLocks[month], [monthLocks]);

  const plannedMonths = useMemo(() => {
    const s = new Set<string>();
    for (const t of Object.values(targets)) s.add(t.month);
    return Array.from(s).sort((a, b) => monthTime(b) - monthTime(a));
  }, [targets]);

  const value = useMemo<Ctx>(() => ({
    targets, monthLocks, getTarget, isMonthLocked, plannedMonths,
    setTargetsForMonths, unlockMonth, clearMonth, clearAll, updatedAt,
  }), [targets, monthLocks, getTarget, isMonthLocked, plannedMonths,
      setTargetsForMonths, unlockMonth, clearMonth, clearAll, updatedAt]);

  return <SpendingPlanCtx.Provider value={value}>{children}</SpendingPlanCtx.Provider>;
}

export function useSpendingPlan(): Ctx {
  const v = useContext(SpendingPlanCtx);
  if (!v) throw new Error("useSpendingPlan must be used inside SpendingPlanProvider");
  return v;
}
