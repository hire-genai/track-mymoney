import "server-only";
import { sql, ensureSchema } from "@/lib/db";
import { MONTHS, monthLabel, getPrimaryCategory, INCOME_SUBS } from "@/lib/finance-data";
import type { PersonId, Transaction } from "@/lib/types";
import { categorize as keywordCategorize } from "@/lib/import/categorize";

const INCOME_SET = new Set<string>(INCOME_SUBS);
const DEBIT_HINT_RX = /\b(debit\s+card|withdrawal|purchase|\bpos\b|atm\s+cash|standing\s+instruction|fast\s+payment|bill\s+payment|utility|recharge)\b/i;
const SALARY_RX = /\b(salary|sal\s*cr|sal\s*credit|payroll|wages)\b/i;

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

export interface UserDataResult {
  txns: TxnStore;
  unparsed: UnparsedStore;
  importsCount: number;
  importsByPerson: Record<PersonId, number>;
}

interface ImportRow {
  id: number;
  person: "A" | "B";
  transactions: unknown;
  unparsed: unknown;
}

interface JsonTxn {
  isoDate?: string;
  date?: string;
  month?: string;
  particulars?: string;
  amount?: number | string;
  type?: "credit" | "debit";
  category?: string;
}

function monthFromIso(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Unknown";
  return monthLabel(d);
}

/**
 * Load every statement for the user and expand the stored JSONB arrays into
 * the per-month TxnStore the dashboard expects. Each in-memory transaction gets
 * a composite id of the form `db-{importId}-{index}` so PATCH/DELETE routes can
 * locate it inside the JSONB blob.
 */
export async function loadUserData(userId: number): Promise<UserDataResult> {
  await ensureSchema();
  const q = sql();

  const imports = (await q`
    SELECT id, person, transactions, unparsed
    FROM imports
    WHERE user_id = ${userId} AND deleted_at IS NULL
    ORDER BY created_at ASC, id ASC
  `) as unknown as ImportRow[];

  const store: TxnStore = {
    A: Object.fromEntries(MONTHS.map((m) => [m, []])) as Record<string, Transaction[]>,
    B: Object.fromEntries(MONTHS.map((m) => [m, []])) as Record<string, Transaction[]>,
  };
  const unparsedStore: UnparsedStore = { A: {}, B: {} };
  const importsByPerson: Record<PersonId, number> = { A: 0, B: 0 };

  for (const imp of imports) {
    importsByPerson[imp.person] = (importsByPerson[imp.person] ?? 0) + 1;
    const list = Array.isArray(imp.transactions) ? (imp.transactions as JsonTxn[]) : [];
    const bucket = store[imp.person];
    if (!bucket) continue;
    list.forEach((row, idx) => {
      if (!row || typeof row !== "object") return;
      const particulars = typeof row.particulars === "string" ? row.particulars : "";
      const type = row.type === "credit" || row.type === "debit" ? row.type : "debit";
      const amount =
        typeof row.amount === "number"
          ? row.amount
          : typeof row.amount === "string"
            ? Number(row.amount)
            : NaN;
      if (!Number.isFinite(amount) || amount <= 0) return;
      const date = typeof row.date === "string" && row.date ? row.date : "";
      const month =
        typeof row.month === "string" && row.month
          ? row.month
          : typeof row.isoDate === "string"
            ? monthFromIso(row.isoDate)
            : "Unknown";
      let category = typeof row.category === "string" && row.category ? row.category : "Miscellaneous";
      if (type === "credit") {
        // Credit rows must land in an income sub. If the stored category
        // isn't an income sub, re-derive from keyword rules which only emit
        // income subs for credit rows.
        if (!INCOME_SET.has(category)) {
          category = keywordCategorize(particulars, "credit");
        }
      } else if (INCOME_SET.has(category)) {
        const fixed = keywordCategorize(particulars, "debit");
        category = INCOME_SET.has(fixed) ? "Miscellaneous" : fixed;
      }
      const monthList = (bucket[month] ??= []);
      monthList.push({
        id: `db-${imp.id}-${idx}`,
        date,
        particulars,
        amount,
        type,
        category,
        primaryCategory: getPrimaryCategory(category),
      });
    });

    const unparsedList = Array.isArray(imp.unparsed) ? (imp.unparsed as Array<Record<string, unknown>>) : [];
    const unparsedBucket = unparsedStore[imp.person];
    unparsedList.forEach((u, idx) => {
      if (!u || typeof u !== "object") return;
      const isoDate = typeof u.isoDate === "string" ? u.isoDate : "";
      const rawText = typeof u.rawText === "string" ? u.rawText : "";
      const reason = typeof u.reason === "string" ? u.reason : "";
      const m = typeof u.month === "string" && u.month ? u.month : (isoDate ? monthFromIso(isoDate) : "Unknown");
      if (!rawText) return;
      const list = (unparsedBucket[m] ??= []);
      list.push({ importId: imp.id, index: idx, isoDate, rawText, reason, month: m });
    });
  }

  // Manual (user-entered) transactions live in their own table so they can be
  // deleted without touching bank-sourced JSONB rows. Id in memory is
  // `manual-{dbId}` — the DELETE route parses the suffix.
  const manuals = (await q`
    SELECT id, person, month, date_display, particulars, category, type, amount
    FROM manual_transactions
    WHERE user_id = ${userId}
    ORDER BY created_at ASC, id ASC
  `) as unknown as Array<{
    id: number; person: "A" | "B"; month: string;
    date_display: string; particulars: string; category: string;
    type: "credit" | "debit"; amount: number | string;
  }>;
  for (const m of manuals) {
    const bucket = store[m.person];
    if (!bucket) continue;
    const amt = typeof m.amount === "number" ? m.amount : Number(m.amount);
    if (!Number.isFinite(amt) || amt <= 0) continue;
    const list = (bucket[m.month] ??= []);
    list.push({
      id: `manual-${m.id}`,
      date: m.date_display,
      particulars: m.particulars,
      amount: amt,
      type: m.type,
      category: m.category,
      primaryCategory: getPrimaryCategory(m.category),
    });
  }

  const importsCount = importsByPerson.A + importsByPerson.B;
  return { txns: store, unparsed: unparsedStore, importsCount, importsByPerson };
}

/** Kept for backward compatibility. */
export async function loadUserTransactions(userId: number): Promise<TxnStore> {
  const { txns } = await loadUserData(userId);
  return txns;
}
