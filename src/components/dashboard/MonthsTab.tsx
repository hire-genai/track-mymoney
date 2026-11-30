"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useFinance } from "@/context/FinanceContext";
import {
  MONTHS,
  BUCKET_SUBS,
  BUCKET_RATIOS,
  BUCKET_LABELS,
  INCOME_SUBS,
  toBudgetBucket,
  type BucketKey,
} from "@/lib/finance-data";
import type { Transaction } from "@/lib/types";
import { extractMerchant } from "@/lib/merchant";
import { useCurrency } from "@/context/CurrencyContext";
import { useHideAmounts } from "@/context/HideAmountsContext";
import { useSpendingPlan, type SpendingPlanBucket } from "@/context/SpendingPlanContext";
import MonthSelector from "./MonthSelector";
import UploadSection from "./UploadSection";
import ConfirmModal from "./ConfirmModal";
import styles from "./budget.module.css";

// fmtMoney is replaced by CurrencyContext's format(). This stays for
// non-currency contexts (e.g. a count label); callers that care about
// currency should read useCurrency().format(amount, month).
function fmtPlainNum(v: number): string {
  if (!Number.isFinite(v) || v < 0) v = 0;
  return Math.round(v).toLocaleString();
}

/**
 * Sort sub-category names by total amount (highest first). Zero-amount subs
 * keep their original declared order at the bottom so the UI still groups
 * empty-but-expected rows predictably.
 */
function sortSubsByAmount(names: readonly string[], subs: Map<string, Transaction[]>): string[] {
  const totals = new Map<string, number>();
  for (const name of names) {
    const list = subs.get(name) ?? [];
    let sum = 0;
    for (const t of list) sum += t.amount;
    totals.set(name, sum);
  }
  const indexed = names.map((n, i) => ({ name: n, i, total: totals.get(n) ?? 0 }));
  indexed.sort((a, b) => {
    if (b.total !== a.total) return b.total - a.total;
    return a.i - b.i; // stable fallback: declared order
  });
  return indexed.map((x) => x.name);
}

interface BucketTotals {
  actual: number;
  target: number;
  chip: "ok" | "over" | "under";
  subs: Map<string, Transaction[]>;
}

export default function MonthsTab() {
  const { currentMonth, setCurrentMonth, activePerson, txns, unparsed, authenticated, moveTransaction } = useFinance();
  const currency = useCurrency();
  const { mask } = useHideAmounts();
  const fmtMoney = (v: number) => mask(currency.format(v, currentMonth));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkMoveOpen, setBulkMoveOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadToast, setUploadToast] = useState<string | null>(null);

  // Auto-close the upload sheet once the pipeline finishes a commit and show
  // a short success toast. UploadSection dispatches this event on success.
  useEffect(() => {
    function onImported() {
      setUploadOpen(false);
      setUploadToast("✓ Statement uploaded and categorized");
      window.setTimeout(() => setUploadToast(null), 3500);
    }
    window.addEventListener("tmm:imports-changed", onImported);
    return () => window.removeEventListener("tmm:imports-changed", onImported);
  }, []);

  useEffect(() => { setSelected(new Set()); setSearch(""); }, [activePerson, currentMonth]);
  useEffect(() => { if (!search.trim()) setSelected(new Set()); }, [search]);

  const toggleSelect = (id: string, on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id); else next.delete(id);
      return next;
    });
  };
  const clearSelected = () => setSelected(new Set());
  const toggleMany = (ids: string[], on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id); else next.delete(id);
      }
      return next;
    });
  };

  function bulkMove(newSub: string) {
    setBulkMoveOpen(false);
    const idToMonth = new Map<string, string>();
    for (const t of allTxns) idToMonth.set(t.id, t.month);
    const ids = Array.from(selected).filter((id) => id.startsWith("db-"));
    for (const id of ids) {
      const month = idToMonth.get(id);
      if (!month) continue;
      moveTransaction(id, newSub, month, activePerson);
    }
    clearSelected();
  }

  const { plannedMonths: plannedPlanMonths } = useSpendingPlan();
  const visibleMonths = useMemo(() => {
    const s = new Set<string>();
    for (const p of ["A", "B"] as const) for (const m of Object.keys(txns[p] ?? {})) {
      if ((txns[p][m] ?? []).length > 0) s.add(m);
    }
    for (const m of MONTHS) s.add(m);
    // Surface locked future months so the user can review their plan.
    for (const m of plannedPlanMonths) s.add(m);
    return Array.from(s).sort((a, b) => new Date(`1 ${b}`).getTime() - new Date(`1 ${a}`).getTime());
  }, [txns, plannedPlanMonths]);

  const monthTxns = useMemo<Transaction[]>(
    () => txns[activePerson]?.[currentMonth] ?? [],
    [txns, activePerson, currentMonth],
  );

  const allTxns = useMemo<Array<Transaction & { month: string }>>(() => {
    const byMonth = txns[activePerson] ?? {};
    const out: Array<Transaction & { month: string }> = [];
    for (const m of Object.keys(byMonth)) {
      for (const t of byMonth[m] ?? []) out.push({ ...t, month: m });
    }
    return out;
  }, [txns, activePerson]);

  const { income, incomeRows, incomeSubs, buckets, totalOutflow } = useMemo(() => {
    const incomeRows: Transaction[] = [];
    const incomeSubs = new Map<string, Transaction[]>();
    for (const s of INCOME_SUBS) incomeSubs.set(s, []);
    let income = 0;
    const bucketMap: Record<BucketKey, BucketTotals> = {
      savings: { actual: 0, target: 0, chip: "ok", subs: new Map() },
      needs:   { actual: 0, target: 0, chip: "ok", subs: new Map() },
      wants:   { actual: 0, target: 0, chip: "ok", subs: new Map() },
    };
    for (const b of Object.keys(BUCKET_SUBS) as BucketKey[]) {
      for (const s of BUCKET_SUBS[b]) bucketMap[b].subs.set(s, []);
    }

    const INCOME_SET = new Set<string>(INCOME_SUBS);

    for (const t of monthTxns) {
      if (t.type === "credit") {
        // If the user has moved a credit out of an income category into a
        // spending bucket (treating it as a refund/reversal), route it there
        // and subtract from that bucket's actual so Needs/Wants nets out.
        const mapped = toBudgetBucket(t.category);
        if (mapped && !INCOME_SET.has(t.category)) {
          bucketMap[mapped.bucket].actual -= t.amount;
          const list = bucketMap[mapped.bucket].subs.get(mapped.sub) ?? [];
          list.push(t);
          bucketMap[mapped.bucket].subs.set(mapped.sub, list);
          continue;
        }
        income += t.amount;
        incomeRows.push(t);
        const sub = INCOME_SET.has(t.category) ? t.category : INCOME_SUBS[INCOME_SUBS.length - 1];
        const list = incomeSubs.get(sub) ?? [];
        list.push(t);
        incomeSubs.set(sub, list);
        continue;
      }
      const mapped = toBudgetBucket(t.category);
      if (!mapped) continue;
      bucketMap[mapped.bucket].actual += t.amount;
      const list = bucketMap[mapped.bucket].subs.get(mapped.sub) ?? [];
      list.push(t);
      bucketMap[mapped.bucket].subs.set(mapped.sub, list);
    }

    const TOL = income * 0.01;
    for (const b of ["savings", "needs", "wants"] as BucketKey[]) {
      bucketMap[b].target = income * BUCKET_RATIOS[b];
      const diff = bucketMap[b].actual - bucketMap[b].target;
      if (Math.abs(diff) <= TOL) bucketMap[b].chip = "ok";
      else if (diff > 0) bucketMap[b].chip = "over";
      else bucketMap[b].chip = "under";
    }

    const totalOutflow = bucketMap.savings.actual + bucketMap.needs.actual + bucketMap.wants.actual;
    return { income, incomeRows, incomeSubs, buckets: bucketMap, totalOutflow };
  }, [monthTxns]);

  return (
    <div className={styles.wrap}>
      <div className={styles.toolbarSticky}>
        <div className={styles.hero}>
        <div className={styles.brand}>
          <div className={styles.brandMark}>
            <span>20</span>
            <span>60</span>
            <span>20</span>
          </div>
          <div className={styles.brandText}>
            <h1>Smart Budget</h1>
            <p>Save first. Cover essentials. Enjoy the rest.</p>
          </div>
        </div>
        <div data-tour="month-nav" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "nowrap" }}>
          {(() => {
            const idx = visibleMonths.indexOf(currentMonth);
            const olderIdx = idx + 1;  // visibleMonths is newest-first
            const newerIdx = idx - 1;
            const canOlder = olderIdx >= 0 && olderIdx < visibleMonths.length;
            const canNewer = newerIdx >= 0 && newerIdx < visibleMonths.length;
            return (
              <>
                <button
                  type="button"
                  className={styles.monthNavArrow}
                  disabled={!canOlder}
                  onClick={() => canOlder && setCurrentMonth(visibleMonths[olderIdx])}
                  title="Previous month"
                  aria-label="Previous month"
                >‹</button>
                <MonthSelector months={visibleMonths} current={currentMonth} onChange={setCurrentMonth} />
                <button
                  type="button"
                  className={styles.monthNavArrow}
                  disabled={!canNewer}
                  onClick={() => canNewer && setCurrentMonth(visibleMonths[newerIdx])}
                  title="Next month"
                  aria-label="Next month"
                >›</button>
              </>
            );
          })()}
          <button
            type="button"
            className={styles.uploadTrigger}
            onClick={() => setUploadOpen(true)}
            title="Upload bank statement"
          >
            <span aria-hidden>＋</span> Upload
          </button>
        </div>
      </div>

      <div className={styles.searchBar} data-tour="search">
        <div className={styles.searchField}>
          <svg
            className={styles.searchIcon}
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            type="search"
            className={styles.searchInput}
            placeholder="Search transactions, categories, merchants…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search transactions"
          />
          {search && (
            <button
              type="button"
              className={styles.searchInlineClear}
              onClick={() => setSearch("")}
              aria-label="Clear search"
              title="Clear"
            >
              ×
            </button>
          )}
        </div>
      </div>
      </div>

      {uploadOpen && (
        <UploadSection wizardOnly onDone={() => setUploadOpen(false)} />
      )}

      {uploadToast && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: "fixed",
            left: "50%",
            bottom: 24,
            transform: "translateX(-50%)",
            background: "#059669",
            color: "#fff",
            padding: "10px 18px",
            borderRadius: 999,
            fontSize: 13,
            fontWeight: 700,
            boxShadow: "0 10px 30px -8px rgba(5,150,105,0.5)",
            zIndex: 200,
            maxWidth: "90vw",
            textAlign: "center",
          }}
        >
          {uploadToast}
        </div>
      )}


      <UnclassifiedSection month={currentMonth} />

      <MonthPlanBanner month={currentMonth} fmt={fmtMoney} />

      {search.trim() && (
        <SearchResults
          query={search.trim()}
          allTxns={allTxns}
          authenticated={authenticated}
          currency={currency}
          selected={selected}
          onToggleSelect={toggleSelect}
          onToggleMany={toggleMany}
        />
      )}

      <div className={styles.buckets} data-tour="buckets">
        <IncomeCard
          month={currentMonth}
          income={income}
          rows={incomeRows}
          subs={incomeSubs}
          authenticated={authenticated}
          fmt={fmtMoney}
          selected={selected}
          onToggleSelect={toggleSelect}
        />
        {(["savings", "needs", "wants"] as BucketKey[]).map((b) => (
          <BucketCard
            key={b}
            bucket={b}
            month={currentMonth}
            data={buckets[b]}
            authenticated={authenticated}
            fmt={fmtMoney}
            selected={selected}
            onToggleSelect={toggleSelect}
          />
        ))}
      </div>

      <div className={styles.totalsBar}>
        <div className={styles.totItem}>
          <div className={styles.tl}>Target total (20/60/20)</div>
          <div className={styles.tv}>{fmtMoney(income)}</div>
        </div>
        <div className={`${styles.totItem} ${styles.totSpent}`}>
          <div className={styles.tl}>Your actual total</div>
          <div className={styles.tv}>{fmtMoney(totalOutflow)}</div>
        </div>
        <div className={`${styles.totItem} ${styles.totParked}`}>
          <div className={styles.tl}>Parked (not in totals)</div>
          <div className={styles.tv}>{fmtMoney(0)}</div>
        </div>
      </div>

      <div className={styles.foot}>
        <b>20% savings · 60% needs · 20% wants</b> — <span style={{ color: "#4fe3b0" }}>green</span> = within ideal band · <span style={{ color: "#f26b7a" }}>red</span> = over · <span style={{ color: "#4fb8e3" }}>sky</span> = under (a win for Needs/Wants).
      </div>

      {selected.size > 0 && (
        <div className={styles.bulkBar}>
          <span><b>{selected.size}</b> selected</span>
          <button type="button" className={styles.btnSave} onClick={() => setBulkMoveOpen(true)}>Move to…</button>
          <button type="button" className={styles.btnCancel} onClick={clearSelected}>Clear</button>
        </div>
      )}

      {bulkMoveOpen && (
        <MoveDialog
          currentSub={""}
          onCancel={() => setBulkMoveOpen(false)}
          onSave={(newSub) => bulkMove(newSub)}
        />
      )}
    </div>
  );
}

function IncomeCard({ month, income, rows, subs, authenticated, fmt, selected, onToggleSelect }: {
  month: string;
  income: number;
  rows: Transaction[];
  subs: Map<string, Transaction[]>;
  authenticated: boolean;
  fmt: (v: number) => string;
  selected: Set<string>;
  onToggleSelect: (id: string, on: boolean) => void;
}) {
  const { userId } = useFinance();
  const [customSubs, setCustomSubs] = useState<string[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const storageKey = `budget.customSubs.${userId ?? "anon"}.income`;
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      setCustomSubs(raw ? JSON.parse(raw) : []);
    } catch { /* noop */ }
  }, [storageKey]);
  function saveNewSub(name: string) {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (customSubs.includes(trimmed) || (INCOME_SUBS as readonly string[]).includes(trimmed)) return;
    const next = [...customSubs, trimmed];
    setCustomSubs(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* noop */ }
  }

  const subNames = useMemo(() => {
    const all = [...INCOME_SUBS, ...customSubs];
    return sortSubsByAmount(all, subs);
  }, [customSubs, subs]);
  const rowCount = rows.length;
  return (
    <div className={styles.bucket} data-bucket="income">
      <div className={styles.bucketLabel} data-tour="bucket-income">
        <div className={styles.bucketHead}>
          <div className={styles.bucketTitle}>
            <span className={styles.bucketEmoji}>💰</span>
            <h2>Income <span className={styles.pct}>in</span></h2>
          </div>
        </div>
        <div className={styles.bucketTagline}>Credits — move any that aren&apos;t income to another bucket.</div>
        <div className={styles.bucketActual}>{fmt(income)}</div>
        <div className={styles.bucketSubline}>
          <span className={styles.bucketTargetInline}>{rowCount} row{rowCount === 1 ? "" : "s"}</span>
          <span className={`${styles.bucketChip} ${styles.chipOk}`}>RECEIVED</span>
        </div>
      </div>
      <div className={styles.subitems}>
        {subNames.map((sub) => {
          const subTxns = subs.get(sub) ?? [];
          return (
            <SubCategoryBlock
              key={sub}
              label={sub}
              bucket={"savings" as BucketKey /* reuse layout; income has no plan target */}
              month={month}
              txns={subTxns}
              authenticated={authenticated}
              fmt={fmt}
              selected={selected}
              onToggleSelect={onToggleSelect}
              hideTarget
            />
          );
        })}
      </div>
    </div>
  );
}

function BucketCard({ bucket, month, data, authenticated, fmt, selected, onToggleSelect }: {
  bucket: BucketKey; month: string; data: BucketTotals; authenticated: boolean; fmt: (v: number) => string;
  selected: Set<string>; onToggleSelect: (id: string, on: boolean) => void;
}) {
  const { userId } = useFinance();
  const fmtMoney = fmt;
  const [customSubs, setCustomSubs] = useState<string[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<{ name: string; txnCount: number } | null>(null);
  const storageKey = `budget.customSubs.${userId ?? "anon"}.${bucket}`;
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      setCustomSubs(raw ? JSON.parse(raw) : []);
    } catch { /* noop */ }
  }, [storageKey]);
  function saveNewSub(name: string) {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (customSubs.includes(trimmed) || BUCKET_SUBS[bucket].includes(trimmed)) return;
    const next = [...customSubs, trimmed];
    setCustomSubs(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* noop */ }
  }
  function requestRemoveCustomSub(name: string, txnCount: number) {
    setConfirmDelete({ name, txnCount });
  }
  function performRemoveCustomSub(name: string) {
    const next = customSubs.filter((s) => s !== name);
    setCustomSubs(next);
    try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* noop */ }
  }

  const customSet = new Set(customSubs);
  const subNames = useMemo(
    () => sortSubsByAmount([...BUCKET_SUBS[bucket], ...customSubs], data.subs),
    [bucket, customSubs, data.subs],
  );
  const chipClass =
    data.chip === "ok" ? styles.chipOk :
    data.chip === "over" ? styles.chipOver : styles.chipUnder;
  const chipText =
    data.chip === "ok" ? "ON TARGET" :
    data.chip === "over" ? `OVER ${fmtMoney(data.actual - data.target)}` :
    `UNDER ${fmtMoney(data.target - data.actual)}`;

  return (
    <div className={styles.bucket} data-bucket={bucket}>
      <div className={styles.bucketLabel} data-tour={`bucket-${bucket}`}>
        <div className={styles.bucketHead}>
          <div className={styles.bucketTitle}>
            <span className={styles.bucketEmoji}>{BUCKET_LABELS[bucket].emoji}</span>
            <h2>{BUCKET_LABELS[bucket].label} <span className={styles.pct}>{BUCKET_LABELS[bucket].pct}</span></h2>
          </div>
        </div>
        <div className={styles.bucketTagline}>{BUCKET_LABELS[bucket].tagline}</div>
        <div className={styles.bucketActual}>{fmtMoney(data.actual)}</div>
        <div className={styles.bucketSubline}>
          <span className={styles.bucketTargetInline}>Target <b>{fmtMoney(data.target)}</b></span>
          <span className={`${styles.bucketChip} ${chipClass}`}>{chipText}</span>
        </div>
      </div>
      <div className={styles.subitems}>
        {subNames.map((sub) => {
          const subTxns = data.subs.get(sub) ?? [];
          const isCustom = customSet.has(sub);
          return (
            <SubCategoryBlock
              key={sub}
              label={sub}
              bucket={bucket}
              month={month}
              txns={subTxns}
              authenticated={authenticated}
              fmt={fmt}
              selected={selected}
              onToggleSelect={onToggleSelect}
              onRemoveCustom={isCustom ? () => requestRemoveCustomSub(sub, subTxns.length) : undefined}
            />
          );
        })}
      </div>
      <ConfirmModal
        open={confirmDelete !== null}
        tone="danger"
        title={confirmDelete ? `Delete sub-category “${confirmDelete.name}”?` : ""}
        body={confirmDelete && confirmDelete.txnCount > 0 ? (
          <>
            <b>{confirmDelete.txnCount}</b> transaction{confirmDelete.txnCount === 1 ? "" : "s"} tagged with it will be hidden from this bucket until you recategorize them.
          </>
        ) : undefined}
        confirmLabel="Delete"
        cancelLabel="Keep"
        onConfirm={() => {
          if (confirmDelete) performRemoveCustomSub(confirmDelete.name);
          setConfirmDelete(null);
        }}
        onClose={() => setConfirmDelete(null)}
      />
    </div>
  );
}

function AddSubcatDialog({
  title, tagline, placeholder, existing, onCancel, onSave,
}: {
  title: string;
  tagline: string;
  placeholder: string;
  existing: string[];
  onCancel: () => void;
  onSave: (name: string) => void;
}) {
  const [name, setName] = useState("");
  const normalized = name.trim();
  const duplicate = normalized.length > 0 && existing.some((s) => s.toLowerCase() === normalized.toLowerCase());
  const valid = normalized.length > 0 && normalized.length <= 60 && !duplicate;
  return (
    <div className={styles.moveOverlay} onClick={onCancel}>
      <div className={styles.moveDialog} onClick={(e) => e.stopPropagation()}>
        <h4>Add {title} sub-category</h4>
        <p className={styles.sub}>{tagline}</p>
        <div className={styles.moveRow}>
          <label>Name</label>
          <input
            type="text"
            autoFocus
            value={name}
            maxLength={60}
            placeholder={`e.g. ${placeholder}`}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && valid) onSave(normalized); }}
            className={styles.textInput}
          />
          {duplicate && <span className={styles.hintErr}>That sub-category already exists.</span>}
        </div>
        <div className={styles.moveActions}>
          <button type="button" className={styles.btnCancel} onClick={onCancel}>Cancel</button>
          <button type="button" className={styles.btnSave} disabled={!valid} onClick={() => onSave(normalized)}>Add</button>
        </div>
      </div>
    </div>
  );
}

function MonthPlanBanner({ month, fmt }: { month: string; fmt: (v: number) => string }) {
  const { isMonthLocked, targets } = useSpendingPlan();
  const [helpOpen, setHelpOpen] = useState(false);
  if (!isMonthLocked(month)) return null;
  let total = 0;
  let count = 0;
  for (const t of Object.values(targets)) {
    if (t.month === month) { total += t.target; count++; }
  }
  return (
    <div className={styles.monthPlanBanner}>
      <div className={styles.monthPlanBannerHead}>
        <span>
          🔒 <b>Plan locked</b> for {month} — {count} sub-categor{count === 1 ? "y" : "ies"} with monthly target totaling <b>{fmt(total)}</b>
        </span>
        <div className={styles.monthPlanBannerActions}>
          <button
            type="button"
            className={styles.monthPlanBtnMuted}
            onClick={() => setHelpOpen((v) => !v)}
            aria-expanded={helpOpen}
            title="How does this work?"
          >
            {helpOpen ? "Hide help" : "How does this work?"}
          </button>
        </div>
      </div>
      {helpOpen && (
        <div className={styles.monthPlanBannerHelp}>
          <ul>
            <li><b>What you&apos;re seeing:</b> each Needs/Wants sub-category below shows a chip like <code>on · $X</code>, <code>over · $X</code>, or <code>under · $X</code>. That target came from the <i>Plan next 6 months</i> card on the <b>Plan &amp; Progress</b> tab.</li>
            <li><b>Tracking progress:</b> as transactions get imported or added manually, the chip updates — green if you&apos;re on or under the target, red if you&apos;ve exceeded it, blue if you&apos;re comfortably below.</li>
            <li><b>To unlock or clear this plan</b>, open the <b>Plan &amp; Progress</b> tab — unlocking and resetting are only available there so you don&apos;t accidentally wipe a commitment from Monthly View.</li>
            <li>Plans are month-scoped. Switching to a different locked month shows that month&apos;s targets independently.</li>
          </ul>
        </div>
      )}
    </div>
  );
}

function SubCategoryBlock({ label, bucket, month, txns, authenticated, fmt, selected, onToggleSelect, onRemoveCustom, hideTarget }: {
  label: string; bucket: BucketKey; month: string; txns: Transaction[]; authenticated: boolean; fmt: (v: number) => string;
  selected: Set<string>; onToggleSelect: (id: string, on: boolean) => void;
  onRemoveCustom?: () => void;
  hideTarget?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const { activePerson, addManualTransaction, deleteManualTransaction } = useFinance();
  const total = txns.reduce((s, t) => s + t.amount, 0);
  const { getTarget, isMonthLocked } = useSpendingPlan();
  const target = !hideTarget && (bucket === "needs" || bucket === "wants")
    ? getTarget(bucket as SpendingPlanBucket, label, month)
    : null;
  const locked = (bucket === "needs" || bucket === "wants") && isMonthLocked(month);
  const over = target !== null && total > target;
  const under = target !== null && total < target;

  function openAdd(e: React.MouseEvent) {
    e.stopPropagation();
    setOpen(true);
    setAddOpen(true);
  }

  const empty = total === 0;

  return (
    <div className={`${styles.subcat} ${open ? styles.open : ""} ${empty ? styles.subcatEmpty : ""}`}>
      <div className={styles.subcatHead} onClick={() => setOpen((v) => !v)} role="button">
        <span className={styles.chev}>▶</span>
        <span className={styles.scLabel}>{label}</span>
        <span className={styles.scCount}>{txns.length}</span>
        <span className={styles.scTotal}>{fmt(total)}</span>
        {target !== null && (
          <span
            className={`${styles.scPlanChip} ${over ? styles.scPlanChipOver : under ? styles.scPlanChipUnder : styles.scPlanChipOk}`}
            title={`Plan: ${fmt(target)} / month · ${over ? "over" : under ? "under" : "on target"}${locked ? " · locked" : ""}`}
            aria-label={`Plan ${over ? "over" : under ? "under" : "on"} target ${fmt(target)}`}
          >
            {locked ? "🔒" : over ? "▲" : under ? "▼" : "●"}
            <span className={styles.scPlanChipNum}>{fmt(target)}</span>
          </span>
        )}
        {bucket === "savings" && label.startsWith("Expected plan savings") && (
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent("tour:switch-tab", { detail: { tab: "comparison" } }))}
            style={{
              background: "transparent",
              border: "1px solid var(--brand)",
              color: "var(--brand)",
              padding: "2px 6px",
              borderRadius: "3px",
              fontSize: "11px",
              fontWeight: 600,
              cursor: "pointer",
              marginLeft: "6px",
            }}
            title="View in Plan & Progress"
            aria-label="View this goal in Plan & Progress"
          >
            🔗 Plan
          </button>
        )}
        <button
          type="button"
          className={styles.scAddBtn}
          onClick={openAdd}
          title={`Add a manual transaction under ${label}`}
          aria-label={`Add a manual transaction under ${label}`}
        >
          +
        </button>
        {onRemoveCustom && (
          <button
            type="button"
            className={styles.scDelBtn}
            onClick={(e) => { e.stopPropagation(); onRemoveCustom(); }}
            title={`Delete sub-category ${label}`}
            aria-label={`Delete sub-category ${label}`}
          >
            ×
          </button>
        )}
      </div>
      <div className={styles.subcatBody}>
        {addOpen && (
          <AddManualTxnForm
            month={month}
            category={label}
            onCancel={() => setAddOpen(false)}
            onSubmit={async (input) => {
              await addManualTransaction({
                person: activePerson,
                month,
                isoDate: input.isoDate,
                category: label,
                type: "debit",
                amount: input.amount,
                particulars: input.particulars,
              });
              setAddOpen(false);
              // If addManualTransaction throws, onSubmit's await re-throws and
              // AddManualTxnForm catches it → form stays open with the error.
            }}
          />
        )}
        {txns.length === 0 && !addOpen && <div className={styles.txnEmpty}>No transactions.</div>}
        {txns.map((t) => (
          <EditableTxnRow
            key={t.id} tx={t} authenticated={authenticated} fmt={fmt}
            isSelected={selected.has(t.id)}
            onToggleSelect={onToggleSelect}
            onDelete={t.id.startsWith("manual-") ? () => deleteManualTransaction(t.id, activePerson, month) : undefined}
          />
        ))}
      </div>
    </div>
  );
}

function AddManualTxnForm({ month, category, onCancel, onSubmit }: {
  month: string;
  category: string;
  onCancel: () => void;
  onSubmit: (input: { isoDate: string; amount: number; particulars: string }) => void | Promise<void>;
}) {
  // Default date = first-of-month in the view, so a manual entry lands in the
  // right month even if the user is reviewing an old statement.
  const defaultIso = useMemo(() => {
    const d = new Date(`1 ${month}`);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    return `${y}-${m}-01`;
  }, [month]);

  const [isoDate, setIsoDate] = useState(defaultIso);
  const [amount, setAmount] = useState("");
  const [particulars, setParticulars] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const amt = Number(amount);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(isoDate) && Number.isFinite(amt) && amt > 0 && particulars.trim().length > 0;

  async function submit() {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ isoDate, amount: amt, particulars: particulars.trim().slice(0, 280) });
    } catch (e) {
      setError((e as Error).message || "Could not add transaction");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.manualAddForm}>
      <div className={styles.manualAddHead}>Add manual transaction to <b>{category}</b></div>
      <div className={styles.manualAddGrid}>
        <input
          type="date" value={isoDate} onChange={(e) => setIsoDate(e.target.value)}
          className={styles.manualAddInput} aria-label="Date"
        />
        <input
          type="number" min={0} step={0.01} value={amount} placeholder="Amount"
          onChange={(e) => setAmount(e.target.value)}
          className={styles.manualAddInput} aria-label="Amount"
        />
        <input
          type="text" value={particulars} placeholder="Particulars (e.g. Grocery store)"
          onChange={(e) => setParticulars(e.target.value)}
          className={styles.manualAddInputWide} aria-label="Particulars"
          maxLength={280}
        />
      </div>
      {error && <div className={styles.manualAddError}>{error}</div>}
      <div className={styles.manualAddActions}>
        <button type="button" className={styles.manualAddCancel} onClick={onCancel} disabled={busy}>Cancel</button>
        <button type="button" className={styles.manualAddSave} onClick={submit} disabled={!valid || busy}>
          {busy ? "Adding…" : "Add"}
        </button>
      </div>
    </div>
  );
}

type SearchSortKey = "label" | "category" | "month" | "amount";
type SortDir = "asc" | "desc";

function SearchResults({ query, allTxns, authenticated, currency, selected, onToggleSelect, onToggleMany }: {
  query: string;
  allTxns: Array<Transaction & { month: string }>;
  authenticated: boolean;
  currency: ReturnType<typeof useCurrency>;
  selected: Set<string>;
  onToggleSelect: (id: string, on: boolean) => void;
  onToggleMany: (ids: string[], on: boolean) => void;
}) {
  const { mask: maskFn } = useHideAmounts();
  const q = query.toLowerCase();
  const [sortKey, setSortKey] = useState<SearchSortKey>("month");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [labelFilter, setLabelFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [monthFilter, setMonthFilter] = useState("");

  const baseMatches = useMemo(() =>
    allTxns
      .filter((t) => (
        t.particulars.toLowerCase().includes(q) ||
        extractMerchant(t.particulars).toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q)
      ))
      .map((t) => ({ ...t, _label: extractMerchant(t.particulars) })),
    [allTxns, q],
  );

  const categoryOptions = useMemo(
    () => Array.from(new Set(baseMatches.map((t) => t.category))).sort((a, b) => a.localeCompare(b)),
    [baseMatches],
  );
  const monthOptions = useMemo(
    () => Array.from(new Set(baseMatches.map((t) => t.month)))
      .sort((a, b) => new Date(`1 ${b}`).getTime() - new Date(`1 ${a}`).getTime()),
    [baseMatches],
  );

  const matches = useMemo(() => {
    const lf = labelFilter.toLowerCase();
    const filtered = baseMatches.filter((t) =>
      (!lf || t._label.toLowerCase().includes(lf) || t.particulars.toLowerCase().includes(lf)) &&
      (!categoryFilter || t.category === categoryFilter) &&
      (!monthFilter || t.month === monthFilter)
    );
    const dir = sortDir === "asc" ? 1 : -1;
    const cmp = (a: typeof filtered[number], b: typeof filtered[number]): number => {
      switch (sortKey) {
        case "label":    return a._label.localeCompare(b._label) * dir;
        case "category": return a.category.localeCompare(b.category) * dir;
        case "month":    return (new Date(`1 ${a.month}`).getTime() - new Date(`1 ${b.month}`).getTime()) * dir;
        case "amount":   return (a.amount - b.amount) * dir;
      }
    };
    return [...filtered].sort(cmp);
  }, [baseMatches, labelFilter, categoryFilter, monthFilter, sortKey, sortDir]);

  const selectableIds = useMemo(
    () => matches.filter((t) => authenticated && t.id.startsWith("db-")).map((t) => t.id),
    [matches, authenticated],
  );
  const selectedCount = selectableIds.filter((id) => selected.has(id)).length;
  const allSelected = selectableIds.length > 0 && selectedCount === selectableIds.length;
  const someSelected = selectedCount > 0 && !allSelected;

  const toggleSort = (k: SearchSortKey) => {
    if (sortKey === k) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortKey(k); setSortDir(k === "amount" || k === "month" ? "desc" : "asc"); }
  };
  const arrow = (k: SearchSortKey) => sortKey !== k ? "" : sortDir === "asc" ? " ↑" : " ↓";

  return (
    <div className={styles.searchResults}>
      <div className={styles.searchResultsHead}>
        <span>
          <b>{matches.length}</b> match{matches.length === 1 ? "" : "es"} for &ldquo;{query}&rdquo;
          {selectableIds.length > 0 && (
            <span className={styles.searchResultsHint}> · {selectedCount}/{selectableIds.length} selected</span>
          )}
        </span>
        <span className={styles.searchResultsHint}>Filter & sort, then tick rows and Move to…</span>
      </div>
      {baseMatches.length === 0 ? (
        <div className={styles.txnEmpty}>No transactions match this label.</div>
      ) : (
        <div className={styles.searchTable}>
          <div className={`${styles.searchRow} ${styles.searchRowHead}`}>
            <button type="button" className={styles.searchColBtn} onClick={() => toggleSort("label")}>Label{arrow("label")}</button>
            <button type="button" className={styles.searchColBtn} onClick={() => toggleSort("category")}>Category{arrow("category")}</button>
            <button type="button" className={styles.searchColBtn} onClick={() => toggleSort("month")}>Month{arrow("month")}</button>
            <button type="button" className={`${styles.searchColBtn} ${styles.searchColBtnEnd}`} onClick={() => toggleSort("amount")}>Amount{arrow("amount")}</button>
            <input
              type="checkbox"
              className={styles.txnLineCheck}
              checked={allSelected}
              ref={(el) => { if (el) el.indeterminate = someSelected; }}
              disabled={selectableIds.length === 0}
              onChange={(e) => onToggleMany(selectableIds, e.target.checked)}
              aria-label="Select all matching transactions"
            />
          </div>
          <label className={styles.searchMobileSelectAll}>
            <input
              type="checkbox"
              className={styles.txnLineCheck}
              checked={allSelected}
              ref={(el) => { if (el) el.indeterminate = someSelected; }}
              disabled={selectableIds.length === 0}
              onChange={(e) => onToggleMany(selectableIds, e.target.checked)}
              aria-label="Select all matching transactions"
            />
            <span>Select all · <b>{selectedCount}</b>/{selectableIds.length}</span>
          </label>
          <div className={`${styles.searchRow} ${styles.searchRowFilter}`}>
            <input
              type="text"
              className={styles.searchFilterInput}
              placeholder="Filter label…"
              value={labelFilter}
              onChange={(e) => setLabelFilter(e.target.value)}
              aria-label="Filter by label"
            />
            <select
              className={styles.searchFilterInput}
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by category"
            >
              <option value="">All categories</option>
              {categoryOptions.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select
              className={styles.searchFilterInput}
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              aria-label="Filter by month"
            >
              <option value="">All months</option>
              {monthOptions.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <span />
            <span />
          </div>
          {matches.length === 0 ? (
            <div className={styles.txnEmpty}>No rows match the current filters.</div>
          ) : matches.map((t) => {
            const selectable = authenticated && t.id.startsWith("db-");
            const mapped = toBudgetBucket(t.category);
            const bucket = mapped?.bucket;
            const short = t._label.length > 28 ? t._label.slice(0, 26) + "…" : t._label;
            return (
              <div key={`${t.month}-${t.id}`} className={styles.searchRow}>
                <span className={styles.txnLineLabel} title={t.particulars}>
                  <span className={styles.searchCellLabelMobile}>Label: </span>{short}
                </span>
                <span
                  className={`${styles.txnLineCat} ${bucket ? styles[`txnLineCat_${bucket}`] : styles.txnLineCat_unmapped}`}
                  title={bucket ? `${bucket} · ${t.category}` : t.category}
                >
                  {t.category}
                </span>
                <span className={styles.txnLineDate}>
                  <span className={styles.searchCellLabelMobile}>Month: </span>{t.month}
                </span>
                <span className={styles.txnLineAmt}>{maskFn(currency.format(t.amount, t.month))}</span>
                {selectable ? (
                  <input
                    type="checkbox"
                    className={styles.txnLineCheck}
                    checked={selected.has(t.id)}
                    onChange={(e) => onToggleSelect(t.id, e.target.checked)}
                    aria-label="Select transaction"
                  />
                ) : (
                  <span className={styles.txnLineCheckSpacer} aria-hidden />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function EditableTxnRow({ tx, authenticated, fmt, isSelected, onToggleSelect, onDelete }: {
  tx: Transaction; authenticated: boolean; fmt: (v: number) => string;
  isSelected: boolean; onToggleSelect: (id: string, on: boolean) => void;
  onDelete?: () => void;
}) {
  const fmtMoney = fmt;
  const label = useMemo(() => extractMerchant(tx.particulars), [tx.particulars]);
  const short = label.length > 28 ? label.slice(0, 26) + "…" : label;
  const [confirmDelete, setConfirmDelete] = useState(false);

  const selectable = authenticated && tx.id.startsWith("db-");
  const isManual = tx.id.startsWith("manual-");
  return (
    <div className={styles.txnLine}>
      <span className={styles.txnLineLabel} title={tx.particulars}>
        {isManual && <span className={styles.txnManualBadge} title="Manually added">✎</span>}
        {short}
      </span>
      <span className={styles.txnLineDate}>{tx.date}</span>
      <span className={styles.txnLineAmt}>{fmtMoney(tx.amount)}</span>
      {onDelete ? (
        <>
          <button
            type="button"
            className={styles.txnDeleteBtn}
            onClick={() => setConfirmDelete(true)}
            aria-label="Delete manual transaction"
            title="Delete this manual entry"
          >
            ×
          </button>
          <ConfirmModal
            open={confirmDelete}
            tone="danger"
            title="Delete this manual transaction?"
            body={<>Bank-sourced duplicates (if any) will be kept. This can&apos;t be undone.</>}
            confirmLabel="Delete"
            onConfirm={() => { setConfirmDelete(false); onDelete(); }}
            onClose={() => setConfirmDelete(false)}
          />
        </>
      ) : selectable ? (
        <input
          type="checkbox"
          className={styles.txnLineCheck}
          checked={isSelected}
          onChange={(e) => onToggleSelect(tx.id, e.target.checked)}
          aria-label="Select transaction"
        />
      ) : (
        <span className={styles.txnLineCheckSpacer} aria-hidden />
      )}
    </div>
  );
}

function UnclassifiedSection({ month }: { month: string }) {
  const { unparsed, activePerson } = useFinance();
  const rows = unparsed[activePerson]?.[month] ?? [];
  const [open, setOpen] = useState(true);

  if (rows.length === 0) return null;

  return (
    <div className={styles.unclassified}>
      <div className={styles.unclassifiedHead} onClick={() => setOpen((v) => !v)} role="button">
        <span className={styles.chev} style={{ transform: open ? "rotate(90deg)" : "none" }}>▶</span>
        <span className={styles.unclassifiedIcon}>⚠</span>
        <h3>Others / Unclassified</h3>
        <span className={styles.unclassifiedCount}>{rows.length} item{rows.length > 1 ? "s" : ""}</span>
      </div>
      {open && (
        <>
          <p className={styles.unclassifiedHint}>
            Choose a <b>bucket → sub-category</b>, set the amount if missing, and tap <b>File</b> to move it in. Or <b>Ignore</b> to dismiss it. Parked items stay visible so nothing is lost.
          </p>
          <div className={styles.parkedList}>
            {rows.map((r) => (
              <ParkedRow key={`${r.importId}-${r.index}`} entry={r} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function ParkedRow({ entry }: { entry: { importId: number; index: number; isoDate: string; rawText: string; reason: string; month: string } }) {
  const router = useRouter();
  const [bucket, setBucket] = useState<BucketKey | "">("");
  const [sub, setSub] = useState<string>("");
  const [amount, setAmount] = useState<string>("0.00");
  const [busy, setBusy] = useState(false);
  const label = useMemo(() => extractMerchant(entry.rawText), [entry.rawText]);

  const subOptions = bucket ? BUCKET_SUBS[bucket] : [];

  async function callAction(body: Record<string, unknown>) {
    setBusy(true);
    try {
      await fetch(`/api/imports/${entry.importId}/unparsed/${entry.index}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  function onFile() {
    const n = Number(amount);
    if (!bucket || !sub) return;
    if (!Number.isFinite(n) || n <= 0) return;
    void callAction({
      action: "tag",
      category: sub,
      type: "debit",
      amount: n,
      particulars: entry.rawText.slice(0, 280),
      isoDate: entry.isoDate,
    });
  }
  const [ignoreOpen, setIgnoreOpen] = useState(false);
  function doIgnore() {
    setIgnoreOpen(false);
    void callAction({ action: "ignore" });
  }

  const canFile = Boolean(bucket && sub && Number(amount) > 0 && !busy);

  return (
    <div className={styles.parkedCard}>
      <div className={styles.parkedTop}>
        <div className={styles.parkedMeta}>
          <div className={styles.parkedDate}>{entry.isoDate}</div>
          <div className={styles.parkedLabel} title={entry.rawText}>{label}</div>
          {entry.reason && <div className={styles.parkedReason}>{entry.reason}</div>}
        </div>
        <input
          type="number" min={0} step={0.01}
          className={styles.parkedAmount}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </div>
      <div className={styles.parkedActions}>
        <select
          className={styles.parkedSelect}
          value={bucket}
          onChange={(e) => { const b = e.target.value as BucketKey | ""; setBucket(b); setSub(""); }}
        >
          <option value="">— bucket —</option>
          <option value="savings">🌱 Savings</option>
          <option value="needs">🏠 Needs</option>
          <option value="wants">🎉 Wants</option>
        </select>
        <select
          className={styles.parkedSelect}
          value={sub}
          onChange={(e) => setSub(e.target.value)}
          disabled={!bucket}
        >
          <option value="">— sub-category —</option>
          {subOptions.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <button type="button" className={styles.btnFile} disabled={!canFile} onClick={onFile}>File</button>
        <button type="button" className={styles.btnIgnore} disabled={busy} onClick={() => setIgnoreOpen(true)}>Ignore</button>
      </div>
      <ConfirmModal
        open={ignoreOpen}
        tone="primary"
        title="Ignore this row?"
        body={<>It will be removed from the review list. You can re-import the statement if you change your mind.</>}
        confirmLabel="Ignore"
        onConfirm={doIgnore}
        onClose={() => setIgnoreOpen(false)}
      />
    </div>
  );
}

function MoveDialog({
  currentSub,
  onCancel,
  onSave,
}: {
  currentSub: string;
  onCancel: () => void;
  onSave: (newSub: string) => void;
}) {
  const initialBucket = useMemo<BucketKey>(() => {
    const mapped = toBudgetBucket(currentSub);
    return mapped?.bucket ?? "needs";
  }, [currentSub]);
  const [bucket, setBucket] = useState<BucketKey>(initialBucket);
  const [sub, setSub] = useState<string>(currentSub);
  const { userId } = useFinance();
  const [customByBucket, setCustomByBucket] = useState<Record<BucketKey, string[]>>({
    savings: [], needs: [], wants: [],
  });

  useEffect(() => {
    const next: Record<BucketKey, string[]> = { savings: [], needs: [], wants: [] };
    (Object.keys(next) as BucketKey[]).forEach((b) => {
      try {
        const raw = localStorage.getItem(`budget.customSubs.${userId ?? "anon"}.${b}`);
        if (raw) next[b] = JSON.parse(raw);
      } catch { /* noop */ }
    });
    setCustomByBucket(next);
  }, [userId]);

  const subOptions = useMemo(
    () => [...BUCKET_SUBS[bucket], ...customByBucket[bucket].filter((s) => !BUCKET_SUBS[bucket].includes(s))],
    [bucket, customByBucket],
  );

  useEffect(() => {
    if (!subOptions.includes(sub)) {
      setSub(subOptions[0] ?? "");
    }
  }, [subOptions, sub]);

  return (
    <div className={styles.moveOverlay} onClick={onCancel}>
      <div className={styles.moveDialog} onClick={(e) => e.stopPropagation()}>
        <h4>Move transaction</h4>
        <p className={styles.sub}>Pick a bucket, then a sub-category.</p>
        <div className={styles.moveRow}>
          <label>Bucket</label>
          <select value={bucket} onChange={(e) => setBucket(e.target.value as BucketKey)}>
            <option value="savings">🌱 Savings (20%)</option>
            <option value="needs">🏠 Needs (60%)</option>
            <option value="wants">🎉 Wants (20%)</option>
          </select>
        </div>
        <div className={styles.moveRow}>
          <label>Sub-category</label>
          <select value={sub} onChange={(e) => setSub(e.target.value)}>
            {subOptions.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
        <div className={styles.moveActions}>
          <button type="button" className={styles.btnCancel} onClick={onCancel}>Cancel</button>
          <button type="button" className={styles.btnSave} onClick={() => onSave(sub)}>Move here</button>
        </div>
      </div>
    </div>
  );
}
