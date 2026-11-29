"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  CURRENT_MONTH,
  INITIAL_GOALS,
  INITIAL_GOAL_HISTORY,
  INITIAL_GOAL_PARTNER_SPLIT,
  INCOME_SUBS,
  MONTHS,
  monthsBetween,
  parseMonthLabel,
  personA_SepTransactions,
  personB_SepTransactions,
} from "@/lib/finance-data";
import type { Goal, GoalStatus, PersonId, Transaction } from "@/lib/types";
import { getPrimaryCategory } from "@/lib/finance-data";

export type TxnStore = Record<PersonId, Record<string, Transaction[]>>;
export interface UnparsedEntry {
  importId: number;
  index: number;
  isoDate: string;
  rawText: string;
  reason: string;
  month: string;
}
export type UnparsedStore = Record<PersonId, Record<string, UnparsedEntry[]>>;
type UploadMap = Record<PersonId, boolean>;

interface FinanceCtx {
  activePerson: PersonId;
  setActivePerson: (id: PersonId) => void;
  currentMonth: string;
  setCurrentMonth: (m: string) => void;
  txns: TxnStore;
  unparsed: UnparsedStore;
  moveTransaction: (txId: string, newCat: string, month: string, personId: PersonId) => void;
  openCategories: Set<string>;
  toggleCategory: (key: string) => void;
  openCoupleGroups: Set<string>;
  toggleCoupleGroup: (key: string) => void;
  taggedIds: Set<string>;
  toggleTag: (id: string) => void;
  /** Insert a manual (user-entered) transaction into the current store. Persists to DB when authenticated. */
  addManualTransaction: (input: {
    person: PersonId; month: string; isoDate: string; category: string;
    type: "credit" | "debit"; amount: number; particulars: string;
  }) => Promise<void>;
  /** Delete a manual transaction. Only ids with the `manual-` prefix are allowed. */
  deleteManualTransaction: (id: string, person: PersonId, month: string) => Promise<void>;
  goals: Goal[];
  addGoal: (g: Goal) => void;
  /** Patch an existing goal and rewrite its Savings reminder transactions to
   *  match the new target / deadline / sourceMonths. Called by Plan re-lock
   *  so an unlock→tweak→re-lock cycle doesn't create duplicate goals. */
  updateGoal: (id: string, patch: Partial<Goal>) => void;
  /** Hard-delete a goal AND wipe the manual-goal-* reminder transactions that
   *  addGoal wrote into Savings. Called from the Goals menu and from Plan reset. */
  removeGoal: (id: string) => void;
  /** Credit a goal for a set of months at once — used by the spending-plan lock. */
  recordGoalContributions: (goalId: string, perMonth: Record<string, number>) => void;
  updateGoalStatus: (id: string, status: GoalStatus) => void;
  updateGoalFunded: (id: string) => void;
  goalHistory: Record<string, Record<string, number>>;
  goalPartnerSplit: Record<string, number>;
  setGoalPartnerSplit: (id: string, value: number) => void;
  uploadedPersons: UploadMap;
  simulateUpload: (id: PersonId) => void;
  bothUploaded: boolean;
  authenticated: boolean;
  importsCount: number;
  importsByPerson: Record<PersonId, number>;
  pendingImportFile: File | null;
  setPendingImportFile: (f: File | null) => void;
  /** UploadSection registers an opener here; CoupleTab calls it to open the native file picker. */
  registerImportPicker: (fn: ((id: PersonId) => void) | null) => void;
  requestImportFor: (id: PersonId) => void;
  /** Signed-in user id, or null in demo/unauthenticated mode. */
  userId: number | null;
  /** Effective plan (honors household inheritance). Null in demo/unauth. */
  plan: "free" | "pro_monthly" | "pro_annual" | null;
  /** Feature flags derived from the effective plan. In demo/unauth the full
   *  feature set is unlocked so the public demo stays usable. */
  planFeatures: { manualTxns: boolean; actionPlan: boolean; goals: boolean; household: boolean; aiAdviser: boolean };
}

const Context = createContext<FinanceCtx | null>(null);

function buildDemoTxns(): TxnStore {
  const emptyMonths = () =>
    Object.fromEntries(MONTHS.map((m) => [m, [] as Transaction[]])) as Record<string, Transaction[]>;
  return {
    A: { ...emptyMonths(), "Sep 2026": personA_SepTransactions.map((t) => ({ ...t })) },
    B: { ...emptyMonths(), "Sep 2026": personB_SepTransactions.map((t) => ({ ...t })) },
  };
}

interface ProviderProps {
  children: React.ReactNode;
  /** When provided, uses this store instead of the demo seed. Pass `{}` for an empty authenticated user. */
  initialTxns?: TxnStore;
  initialUnparsed?: UnparsedStore;
  /** True when the user is authenticated (controls default upload-state flags). */
  authenticated?: boolean;
  /** Real import file counts from DB (authenticated users). */
  importsByPerson?: Record<PersonId, number>;
  /** Signed-in user id — namespace for per-user localStorage (custom sub-categories, etc.). */
  userId?: number | null;
  /** Effective plan from the server. */
  plan?: "free" | "pro_monthly" | "pro_annual" | null;
  /** Feature flags from PLAN_LIMITS, computed server-side. */
  planFeatures?: { manualTxns: boolean; actionPlan: boolean; goals: boolean; household: boolean; aiAdviser: boolean };
}

const DEMO_FEATURES = { manualTxns: true, actionPlan: true, goals: true, household: true, aiAdviser: true };

export function FinanceProvider({
  children,
  initialTxns,
  initialUnparsed,
  authenticated = false,
  importsByPerson: importsByPersonProp,
  userId = null,
  plan = null,
  planFeatures,
}: ProviderProps) {
  const planFeaturesResolved = planFeatures ?? DEMO_FEATURES;
  const seedTxns: TxnStore = initialTxns ?? buildDemoTxns();
  const importsByPerson: Record<PersonId, number> = importsByPersonProp ?? { A: 0, B: 0 };
  const importsCount = importsByPerson.A + importsByPerson.B;

  /**
   * Default month:
   *  - Unauthenticated demo: Sep 2026 (where the seeded demo data lives).
   *  - Authenticated: the real current month. If the user has uploaded data for
   *    a different month, that still appears in the month tabs — but we open on
   *    "today" by default so a fresh account sees the right empty state.
   */
  const defaultMonth = authenticated ? CURRENT_MONTH : "Sep 2026";
  const [activePerson, setActivePerson] = useState<PersonId>("A");
  const [currentMonth, setCurrentMonth] = useState<string>(defaultMonth);
  const [txns, setTxns] = useState<TxnStore>(seedTxns);
  const [unparsed, setUnparsed] = useState<UnparsedStore>(initialUnparsed ?? { A: {}, B: {} });
  const [openCategories, setOpenCategories] = useState<Set<string>>(new Set());
  const [openCoupleGroups, setOpenCoupleGroups] = useState<Set<string>>(new Set());
  const [taggedIds, setTaggedIds] = useState<Set<string>>(new Set());
  // Authenticated users start with a clean goals list — demo goals/history/split
  // only seed the unauthenticated landing preview.
  const [goals, setGoals] = useState<Goal[]>(() =>
    authenticated ? [] : INITIAL_GOALS.map((g) => ({ ...g })),
  );
  const [goalHistory, setGoalHistory] = useState<Record<string, Record<string, number>>>(() =>
    authenticated ? {} : structuredClone(INITIAL_GOAL_HISTORY),
  );
  const [goalPartnerSplit, setGoalPartnerSplitState] = useState<Record<string, number>>(() =>
    authenticated ? {} : { ...INITIAL_GOAL_PARTNER_SPLIT },
  );
  const [pendingImportFile, setPendingImportFile] = useState<File | null>(null);
  const importPickerRef = useRef<((id: PersonId) => void) | null>(null);
  const registerImportPicker = useCallback((fn: ((id: PersonId) => void) | null) => {
    importPickerRef.current = fn;
  }, []);
  const requestImportFor = useCallback((id: PersonId) => {
    if (importPickerRef.current) importPickerRef.current(id);
  }, []);

  // After router.refresh() (e.g. commit of an import), the server layout re-runs
  // and passes a fresh `initialTxns` snapshot. Sync it into state so the dashboard
  // KPIs reflect the newly saved transactions without a full page reload.
  const isFirstRenderRef = useRef(true);
  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    if (!authenticated || !initialTxns) return;
    setTxns(initialTxns);
    if (initialUnparsed) setUnparsed(initialUnparsed);
  }, [authenticated, initialTxns, initialUnparsed]);

  // Listen for import/deletion events and refetch data to stay in sync
  useEffect(() => {
    if (!authenticated) return;
    async function refetchData() {
      try {
        const res = await fetch("/api/user-data", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { txns: TxnStore; unparsed: UnparsedStore };
        setTxns(data.txns);
        setUnparsed(data.unparsed);
      } catch {
        // Silently fail and let router.refresh() handle it
      }
    }
    function onImportsChanged() {
      void refetchData();
    }
    window.addEventListener("tmm:imports-changed", onImportsChanged);
    return () => window.removeEventListener("tmm:imports-changed", onImportsChanged);
  }, [authenticated]);
  const [uploadedPersons, setUploadedPersons] = useState<UploadMap>(() => {
    if (!authenticated) return { A: true, B: false };
    // Authenticated: a person is "uploaded" iff they have real persisted import files AND txn rows.
    // Transaction presence is the authoritative signal; import file is just the receipt.
    const aHas =
      importsByPerson.A > 0 ||
      Object.values(seedTxns.A).some((list) => list.length > 0);
    const bHas =
      importsByPerson.B > 0 ||
      Object.values(seedTxns.B).some((list) => list.length > 0);
    return { A: aHas, B: bHas };
  });

  const toggleCategory = useCallback((key: string) => {
    setOpenCategories((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const toggleCoupleGroup = useCallback((key: string) => {
    setOpenCoupleGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const toggleTag = useCallback((id: string) => {
    setTaggedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const moveTransaction = useCallback(
    (txId: string, newCat: string, month: string, personId: PersonId) => {
      let nextType: "credit" | "debit" | null = null;
      setTxns((prev) => {
        const list = prev[personId]?.[month];
        if (!list) return prev;
        const idx = list.findIndex((t) => t.id === txId);
        if (idx < 0) return prev;
        const tx = { ...list[idx] };
        if (tx.category === newCat) return prev;
        const isIncome = INCOME_SUBS.includes(newCat);
        if (isIncome) tx.type = "credit";
        else if (tx.type === "credit") tx.type = "debit";
        tx.category = newCat;
        nextType = tx.type;
        const updated = [...list];
        updated[idx] = tx;
        return {
          ...prev,
          [personId]: { ...prev[personId], [month]: updated },
        };
      });

      // Persist to DB. Ids from loadUserData look like `db-{importId}-{index}`
      // and point at a JSONB cell inside imports.transactions.
      // Demo rows don't carry a db- prefix — skip the fetch.
      if (!authenticated || !txId.startsWith("db-")) return;
      const compositeId = txId.slice(3);
      if (!compositeId) return;
      void fetch(`/api/transactions/${encodeURIComponent(compositeId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: newCat, type: nextType ?? undefined }),
      }).catch(() => {
        // Network blips don't roll back the UI — a page refresh will reconcile
        // against the DB and surface the authoritative state.
      });
    },
    [authenticated],
  );

  const addManualTransaction = useCallback(
    async (input: {
      person: PersonId; month: string; isoDate: string; category: string;
      type: "credit" | "debit"; amount: number; particulars: string;
    }) => {
      const { person, month, isoDate, category, type, amount, particulars } = input;
      const [, mm, dd] = isoDate.split("-");
      const dateDisplay = `${dd}-${mm}`;

      // Unauthenticated / demo: synthesize a local id and insert in-memory only.
      if (!authenticated) {
        const tempId = `manual-local-${Date.now()}`;
        setTxns((prev) => ({
          ...prev,
          [person]: {
            ...prev[person],
            [month]: [
              ...(prev[person]?.[month] ?? []),
              { id: tempId, date: dateDisplay, particulars, amount, type, category, primaryCategory: getPrimaryCategory(category) },
            ],
          },
        }));
        return;
      }

      const res = await fetch("/api/transactions/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ person, isoDate, category, type, amount, particulars }),
      });
      if (!res.ok) {
        let detail = `HTTP ${res.status}`;
        try {
          const err = await res.json() as { error?: string; detail?: string; code?: string };
          detail = err.detail || err.error || err.code || detail;
        } catch { /* ignore */ }
        throw new Error(detail);
      }
      const data = await res.json() as { transaction: { id: string } };
      setTxns((prev) => ({
        ...prev,
        [person]: {
          ...prev[person],
          [month]: [
            ...(prev[person]?.[month] ?? []),
            { id: data.transaction.id, date: dateDisplay, particulars, amount, type, category, primaryCategory: getPrimaryCategory(category) },
          ],
        },
      }));
    },
    [authenticated],
  );

  const deleteManualTransaction = useCallback(
    async (id: string, person: PersonId, month: string) => {
      if (!id.startsWith("manual-")) return;
      // Optimistic UI removal; on failure the next router.refresh() restores it.
      setTxns((prev) => {
        const list = prev[person]?.[month] ?? [];
        return {
          ...prev,
          [person]: { ...prev[person], [month]: list.filter((t) => t.id !== id) },
        };
      });
      if (!authenticated) return;
      const dbId = id.replace(/^manual-/, "");
      if (!/^\d+$/.test(dbId)) return; // local-only id (demo), nothing to delete server-side
      try {
        await fetch(`/api/transactions/manual/${encodeURIComponent(dbId)}`, { method: "DELETE" });
      } catch (e) {
        console.error(e);
      }
    },
    [authenticated],
  );

  const addGoal = useCallback((g: Goal) => {
    setGoals((prev) => [...prev, g]);
    setGoalHistory((prev) => ({
      ...prev,
      [g.id]: { "Jun 2026": 0, "Jul 2026": 0, "Aug 2026": 0, "Sep 2026": 0 },
    }));
    setGoalPartnerSplitState((prev) => ({ ...prev, [g.id]: 0.5 }));

    // Drop a zero-amount reminder tag into the active person's Savings bucket
    // for every month from now → deadline. The row is a LABEL ONLY — amount
    // stays zero so it never inflates spend. The user still has to move real
    // money themselves; seeing the tag each month is the nudge.
    const timeline = monthsBetween(CURRENT_MONTH, g.deadline);
    if (timeline.length === 0) return;
    const category = g.subCat || `Goal: ${g.name}`;
    const target = g.monthlyContribution ?? (g.target > 0 ? Math.ceil(g.target / timeline.length) : 0);
    setTxns((prev) => {
      const personTxns = { ...(prev[activePerson] ?? {}) };
      for (const m of timeline) {
        const list = personTxns[m] ?? [];
        if (list.some((t) => t.id === `manual-goal-${g.id}-${m}`)) continue;
        const d = parseMonthLabel(m);
        const mmStr = String((d ? d.getMonth() : 0) + 1).padStart(2, "0");
        const ddStr = "01";
        personTxns[m] = [
          ...list,
          {
            id: `manual-goal-${g.id}-${m}`,
            date: `${ddStr}-${mmStr}`,
            particulars: target > 0
              ? `🎯 ${g.name} — set aside ~${target} this month`
              : `🎯 ${g.name} — plan your monthly set-aside`,
            amount: 0,
            type: "debit",
            category,
            primaryCategory: "Savings",
          },
        ];
      }
      return { ...prev, [activePerson]: personTxns };
    });
  }, [activePerson]);

  /** Wipe every `manual-goal-${goalId}-*` reminder transaction across all months
   *  for the active person. Shared by removeGoal + updateGoal. */
  const wipeGoalReminders = useCallback((goalId: string) => {
    setTxns((prev) => {
      const personTxns = { ...(prev[activePerson] ?? {}) };
      let changed = false;
      for (const m of Object.keys(personTxns)) {
        const list = personTxns[m] ?? [];
        const kept = list.filter((t) => !t.id.startsWith(`manual-goal-${goalId}-`));
        if (kept.length !== list.length) {
          personTxns[m] = kept;
          changed = true;
        }
      }
      return changed ? { ...prev, [activePerson]: personTxns } : prev;
    });
  }, [activePerson]);

  const removeGoal = useCallback((id: string) => {
    setGoals((prev) => prev.filter((g) => g.id !== id));
    setGoalHistory((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setGoalPartnerSplitState((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
    wipeGoalReminders(id);
  }, [wipeGoalReminders]);

  const updateGoal = useCallback((id: string, patch: Partial<Goal>) => {
    let next: Goal | null = null;
    setGoals((prev) => prev.map((g) => {
      if (g.id !== id) return g;
      next = { ...g, ...patch, id: g.id };
      return next;
    }));
    // If the timeline-affecting fields changed, rewrite the reminder rows so
    // Smart Budget shows the new target and month range.
    const touchesTimeline =
      "target" in patch || "deadline" in patch ||
      "monthlyContribution" in patch || "sourceMonths" in patch ||
      "name" in patch || "subCat" in patch;
    if (!touchesTimeline) return;
    // Defer the rewrite one microtask so `next` has been computed above.
    queueMicrotask(() => {
      if (!next) return;
      wipeGoalReminders(id);
      const timeline = next.sourceMonths && next.sourceMonths.length > 0
        ? next.sourceMonths
        : monthsBetween(CURRENT_MONTH, next.deadline);
      if (timeline.length === 0) return;
      const category = next.subCat || `Goal: ${next.name}`;
      const target = next.monthlyContribution
        ?? (next.target > 0 ? Math.ceil(next.target / timeline.length) : 0);
      setTxns((prev) => {
        const personTxns = { ...(prev[activePerson] ?? {}) };
        for (const m of timeline) {
          const list = personTxns[m] ?? [];
          if (list.some((t) => t.id === `manual-goal-${id}-${m}`)) continue;
          const d = parseMonthLabel(m);
          const mmStr = String((d ? d.getMonth() : 0) + 1).padStart(2, "0");
          personTxns[m] = [
            ...list,
            {
              id: `manual-goal-${id}-${m}`,
              date: `01-${mmStr}`,
              particulars: target > 0
                ? `🎯 ${next!.name} — set aside ~${target} this month`
                : `🎯 ${next!.name} — plan your monthly set-aside`,
              amount: 0,
              type: "debit",
              category,
              primaryCategory: "Savings",
            },
          ];
        }
        return { ...prev, [activePerson]: personTxns };
      });
    });
  }, [activePerson, wipeGoalReminders]);

  const recordGoalContributions = useCallback((goalId: string, perMonth: Record<string, number>) => {
    setGoalHistory((prev) => {
      const existing = prev[goalId] ?? {};
      const next = { ...existing };
      for (const [m, v] of Object.entries(perMonth)) next[m] = (next[m] ?? 0) + v;
      return { ...prev, [goalId]: next };
    });
  }, []);

  const updateGoalStatus = useCallback((id: string, status: GoalStatus) => {
    setGoals((prev) => prev.map((g) => (g.id === id ? { ...g, status } : g)));
  }, []);

  const updateGoalFunded = useCallback((id: string) => {
    setGoals((prev) =>
      prev.map((g) => {
        if (g.id !== id) return g;
        if (g.status === "completed" || g.status === "cancelled") return g;
        return { ...g, status: "completed" as GoalStatus };
      }),
    );
  }, []);

  const setGoalPartnerSplit = useCallback((id: string, value: number) => {
    setGoalPartnerSplitState((prev) => ({ ...prev, [id]: value }));
  }, []);

  const simulateUpload = useCallback(
    (id: PersonId) => {
      // Demo-only helper for the unauthenticated landing page.
      // For authenticated users this is a strict no-op: real uploads must go through
      // /dashboard/import → POST /api/import/commit, and state refreshes from the DB.
      if (authenticated) return;
      setUploadedPersons((prev) => ({ ...prev, [id]: true }));
      setTxns((prev) => {
        const list = prev[id]?.["Sep 2026"] ?? [];
        if (list.length > 0) return prev;
        const seed = id === "A" ? personA_SepTransactions : personB_SepTransactions;
        return {
          ...prev,
          [id]: { ...prev[id], "Sep 2026": seed.map((t) => ({ ...t })) },
        };
      });
      setActivePerson(id);
    },
    [authenticated],
  );

  const bothUploaded = uploadedPersons.A && uploadedPersons.B;

  const value = useMemo<FinanceCtx>(
    () => ({
      activePerson,
      setActivePerson,
      currentMonth,
      setCurrentMonth,
      txns,
      unparsed,
      moveTransaction,
      openCategories,
      toggleCategory,
      openCoupleGroups,
      toggleCoupleGroup,
      taggedIds,
      toggleTag,
      addManualTransaction,
      deleteManualTransaction,
      goals,
      addGoal,
      updateGoal,
      removeGoal,
      recordGoalContributions,
      updateGoalStatus,
      updateGoalFunded,
      goalHistory,
      goalPartnerSplit,
      setGoalPartnerSplit,
      uploadedPersons,
      simulateUpload,
      bothUploaded,
      authenticated,
      importsCount,
      importsByPerson,
      pendingImportFile,
      setPendingImportFile,
      registerImportPicker,
      requestImportFor,
      userId,
      plan,
      planFeatures: planFeaturesResolved,
    }),
    [
      activePerson,
      currentMonth,
      txns,
      unparsed,
      moveTransaction,
      openCategories,
      userId,
      plan,
      planFeaturesResolved,
      toggleCategory,
      openCoupleGroups,
      toggleCoupleGroup,
      taggedIds,
      toggleTag,
      addManualTransaction,
      deleteManualTransaction,
      goals,
      addGoal,
      updateGoal,
      removeGoal,
      recordGoalContributions,
      updateGoalStatus,
      updateGoalFunded,
      goalHistory,
      goalPartnerSplit,
      setGoalPartnerSplit,
      uploadedPersons,
      simulateUpload,
      bothUploaded,
      authenticated,
      importsCount,
      importsByPerson,
      pendingImportFile,
      registerImportPicker,
      requestImportFor,
    ],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useFinance(): FinanceCtx {
  const ctx = useContext(Context);
  if (!ctx) throw new Error("useFinance must be used within FinanceProvider");
  return ctx;
}
