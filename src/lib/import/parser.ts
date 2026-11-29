import type { TxType } from "@/lib/types";
import { categorize } from "./categorize";
import { allowedCategories } from "./utils";

const ALLOWED_CATEGORY_LOWER = new Map<string, string>(
  allowedCategories().map((c) => [c.toLowerCase(), c]),
);
function normalizeCategory(raw: string | undefined): string | null {
  if (!raw) return null;
  const key = raw.trim().toLowerCase();
  if (!key) return null;
  return ALLOWED_CATEGORY_LOWER.get(key) ?? null;
}

export interface ParsedTransaction {
  isoDate: string;
  date: string;
  particulars: string;
  amount: number;
  type: TxType;
  category: string;
}

export interface UnparsedRow {
  isoDate: string;
  rawText: string;
  reason: string;
}

export interface ParseResult {
  transactions: ParsedTransaction[];
  unparsed: UnparsedRow[];
  debug: string[];
  warnings: string[];
}

const DATE_RX = /\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})\b/;
const MONTH_NAMES: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12,
  january: 1, february: 2, march: 3, april: 4, june: 6, july: 7,
  august: 8, september: 9, october: 10, november: 11, december: 12,
};
const DATE_NAMED_RX = /\b(\d{1,2})[-/\s]([A-Za-z]{3,9})[-/\s](\d{2,4})\b/;
const NUMBER_RX = /-?\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?|-?\d+(?:\.\d{1,2})?/g;

function parseAnyDate(input: string): string | null {
  const s = (input ?? "").trim();
  if (!s) return null;
  const numMatch = DATE_RX.exec(s);
  if (numMatch) return toIsoDate(numMatch[1], numMatch[2], numMatch[3]);
  const namedMatch = DATE_NAMED_RX.exec(s);
  if (namedMatch) {
    const mo = MONTH_NAMES[namedMatch[2].toLowerCase()];
    if (mo) return toIsoDate(namedMatch[1], String(mo), namedMatch[3]);
  }
  // ISO: YYYY-MM-DD
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(s);
  if (iso) return toIsoDate(iso[3], iso[2], iso[1]);
  return null;
}

function parseAmount(raw: string): number | null {
  const cleaned = raw.replace(/,/g, "").trim();
  if (!cleaned) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return null;
  return n;
}

function toIsoDate(d: string, m: string, y: string): string | null {
  let day = Number(d);
  let month = Number(m);
  let year = Number(y);
  if (year < 100) year += 2000;
  if (!Number.isInteger(day) || !Number.isInteger(month) || !Number.isInteger(year)) return null;
  if (month < 1 || month > 12) {
    if (day >= 1 && day <= 12 && month >= 1 && month <= 31) {
      [day, month] = [month, day];
    } else return null;
  }
  if (day < 1 || day > 31) return null;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(dt.getTime())) return null;
  return `${year.toString().padStart(4, "0")}-${month.toString().padStart(2, "0")}-${day.toString().padStart(2, "0")}`;
}

function shortDate(iso: string): string {
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  return `${parts[2]}-${parts[1]}`;
}

/**
 * Parse raw text (from PDF/TXT/CSV) line by line, extracting transactions.
 * Strategy:
 *  1. Look for lines starting (or containing early) a date pattern.
 *  2. Extract all numbers from the line.
 *  3. If 2+ numbers: last = running balance, previous = amount.
 *     Decide debit vs credit by delta from prior balance.
 *  4. If 1 number: that is the amount; direction heuristic from keywords.
 *  5. Particulars = line text between date and first amount.
 */
export function parseStatementText(raw: string): ParseResult {
  const debug: string[] = [];
  const warnings: string[] = [];
  const transactions: ParsedTransaction[] = [];
  const unparsed: UnparsedRow[] = [];

  const normalized = raw.replace(/\r\n?/g, "\n");
  const rawLines = normalized.split("\n");
  debug.push(`[parser] received ${raw.length} chars, ${rawLines.length} raw lines`);

  const lines: string[] = [];
  for (const l of rawLines) {
    const trimmed = l.replace(/\s+/g, " ").trim();
    if (trimmed) lines.push(trimmed);
  }
  debug.push(`[parser] ${lines.length} non-empty lines after normalize`);

  let prevBalance: number | null = null;
  let dateHits = 0;
  let skippedNoAmount = 0;
  let skippedUnreconciled = 0;
  let creditCount = 0;
  let debitCount = 0;

  const RECONCILE_TOL = 0.5;
  const FIRST_ROW_CREDIT_HINT = /\b(salary|sal\s*cr|interest|deposit|refund|cashback|credit)\b/i;

  const MAX_MERGE_LINES = 10;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const dateMatch = DATE_RX.exec(line);
    if (!dateMatch) continue;
    dateHits++;

    const iso = toIsoDate(dateMatch[1], dateMatch[2], dateMatch[3]);
    if (!iso) {
      debug.push(`[parser] line ${i}: date match but invalid ${dateMatch[0]}`);
      continue;
    }

    let j = i + 1;
    const windowEnd = Math.min(lines.length, i + 1 + MAX_MERGE_LINES);
    while (j < windowEnd && !DATE_RX.test(lines[j])) j++;
    const merged = lines.slice(i, j).join(" ").replace(/\s+/g, " ");
    const mergedDate = DATE_RX.exec(merged);
    const afterDateIdx = mergedDate ? mergedDate.index + mergedDate[0].length : dateMatch.index + dateMatch[0].length;
    const rest = merged.slice(afterDateIdx).trim();

    const numMatches = Array.from(rest.matchAll(NUMBER_RX));
    const nums = numMatches
      .map((m) => ({ value: parseAmount(m[0]), index: m.index ?? 0, raw: m[0] }))
      .filter((n) => n.value !== null && Math.abs(n.value as number) >= 0.01)
      // Only keep numbers that look monetary: either have a decimal point, or
      // contain a thousands separator. Pure 4-digit+ integers are almost always
      // card-number fragments, ref ids, or phone numbers — never amounts.
      .filter((n) => n.raw.includes(".") || n.raw.includes(",")) as Array<{ value: number; index: number; raw: string }>;

    if (nums.length === 0) {
      skippedNoAmount++;
      debug.push(`[parser] line ${i}: date ${iso} but NO numbers (${rest.slice(0, 60)})`);
      unparsed.push({ isoDate: iso, rawText: rest.slice(0, 200), reason: "no amount found near this date" });
      continue;
    }

    let amount: number | null = null;
    let balance: number | null = null;
    let particularsEndIdx = nums[0].index;
    let type: TxType | null = null;

    if (nums.length >= 2) {
      const lastIdx = nums.length - 1;
      outer: for (let cand = lastIdx - 1; cand >= 0; cand--) {
        // Try both orderings: (amount, balance) and (balance, amount).
        // Some banks (e.g. UCO Bank) emit credit rows where the Deposits
        // column text is extracted AFTER the Balance column, producing
        // "<balance><amount>" instead of "<amount><balance>".
        const pairs: Array<[number, number]> = [[cand, lastIdx], [lastIdx, cand]];
        for (const [amtIdx, balIdx] of pairs) {
          const candAmount = nums[amtIdx].value;
          const candBalance = nums[balIdx].value;
          if (prevBalance !== null) {
            const delta = candBalance - prevBalance;
            if (Math.abs(delta - candAmount) < RECONCILE_TOL) {
              amount = candAmount; balance = candBalance; type = "credit";
              particularsEndIdx = Math.min(nums[amtIdx].index, nums[balIdx].index); break outer;
            }
            if (Math.abs(delta + candAmount) < RECONCILE_TOL) {
              amount = candAmount; balance = candBalance; type = "debit";
              particularsEndIdx = Math.min(nums[amtIdx].index, nums[balIdx].index); break outer;
            }
          } else if (amtIdx === cand) {
            // First row — no prior balance to reconcile against; keep the
            // original "<amount> <balance>" assumption and lean on the
            // credit-hint heuristic.
            amount = candAmount; balance = candBalance;
            type = FIRST_ROW_CREDIT_HINT.test(line) ? "credit" : "debit";
            particularsEndIdx = nums[cand].index; break outer;
          }
        }
      }
    }

    if (amount === null || type === null) {
      skippedUnreconciled++;
      debug.push(`[parser] line ${i}: date ${iso} — amount could not be reconciled with running balance; skipping (${rest.slice(0, 80)})`);
      unparsed.push({
        isoDate: iso,
        rawText: rest.slice(0, 200),
        reason: "amount could not be reconciled with the running balance",
      });
      continue;
    }

    if (balance !== null) prevBalance = balance;

    let particulars = rest.slice(0, particularsEndIdx).trim();
    if (!particulars) {
      particulars = `Txn ${iso}`;
    }
    particulars = particulars.slice(0, 280);

    if (!Number.isFinite(amount) || amount <= 0) {
      debug.push(`[parser] line ${i}: skipping non-positive amount ${amount}`);
      continue;
    }

    const category = categorize(particulars, type);
    if (type === "credit") creditCount++;
    else debitCount++;

    transactions.push({
      isoDate: iso,
      date: shortDate(iso),
      particulars,
      amount: Math.round(amount * 100) / 100,
      type,
      category,
    });
  }

  debug.push(`[parser] date hits: ${dateHits}, parsed txns: ${transactions.length}, skipped (no amount): ${skippedNoAmount}, skipped (unreconciled): ${skippedUnreconciled}`);
  debug.push(`[parser] credits: ${creditCount}, debits: ${debitCount}`);

  if (unparsed.length > 0) {
    warnings.push(`${unparsed.length} row(s) on this statement could not be read confidently — please review.`);
  }
  if (transactions.length === 0 && dateHits > 0) {
    warnings.push("Found dates but no amounts could be reconciled. The statement format may be unusual.");
  }
  if (transactions.length === 0 && dateHits === 0) {
    warnings.push("No date-like lines found. If this is a PDF, text may be image-based.");
  }

  return { transactions, unparsed, debug, warnings };
}

/**
 * Parse CSV where header row names columns.
 * Picks up common Indian bank headers: Date, Particulars/Description/Narration,
 * Withdrawal/Debit, Deposit/Credit, Amount, Balance.
 */
export function parseCsvText(raw: string): ParseResult {
  const debug: string[] = [];
  const warnings: string[] = [];
  const transactions: ParsedTransaction[] = [];

  const lines = raw.replace(/\r\n?/g, "\n").split("\n").filter((l) => l.trim());
  debug.push(`[csv] ${lines.length} non-empty rows`);

  if (lines.length === 0) {
    warnings.push("Empty CSV");
    return { transactions, unparsed: [], debug, warnings };
  }

  // Many bank CSVs prefix the real table with account-info rows (name, branch,
  // address, statement period, etc.) and repeat the header on every page.
  // Scan the first ~40 rows for the real header: one that contains a date-ish
  // column AND either a particulars-ish or amount-ish column.
  const HEADER_SCAN_LIMIT = Math.min(lines.length, 40);
  const DATE_HEADER_HINTS = ["date", "txn date", "transaction date", "value date", "posting date"];
  const PARTICULARS_HEADER_HINTS = ["particular", "description", "narration", "details", "remark"];
  const AMOUNT_HEADER_HINTS = ["withdrawal", "deposit", "debit", "credit", "amount", "dr ", "cr "];

  function colsFromHeader(row: string[]): Record<string, number> {
    const idx: Record<string, number> = {};
    row.forEach((h, i) => { idx[h.toLowerCase().trim()] = i; });
    return idx;
  }
  function find(idx: Record<string, number>, candidates: string[]): number {
    for (const c of candidates) {
      for (const key of Object.keys(idx)) {
        if (key.includes(c)) return idx[key];
      }
    }
    return -1;
  }

  let headerLineNo = -1;
  let headerIdx: Record<string, number> = {};
  for (let i = 0; i < HEADER_SCAN_LIMIT; i++) {
    const row = splitCsvRow(lines[i]);
    const idx = colsFromHeader(row);
    const hasDate = find(idx, DATE_HEADER_HINTS) >= 0;
    const hasParticulars = find(idx, PARTICULARS_HEADER_HINTS) >= 0;
    const hasAmount = find(idx, AMOUNT_HEADER_HINTS) >= 0;
    if (hasDate && (hasParticulars || hasAmount)) {
      headerLineNo = i;
      headerIdx = idx;
      break;
    }
  }

  if (headerLineNo < 0) {
    debug.push(`[csv] no header row found in first ${HEADER_SCAN_LIMIT} lines — falling back to text parser`);
    return parseStatementText(raw);
  }

  const dateCol = find(headerIdx, DATE_HEADER_HINTS);
  const particularsCol = find(headerIdx, PARTICULARS_HEADER_HINTS);
  const withdrawalCol = find(headerIdx, ["withdrawal", "debit", "dr "]);
  const depositCol = find(headerIdx, ["deposit", "credit", "cr "]);
  const amountCol = find(headerIdx, ["amount"]);
  const categoryCol = find(headerIdx, ["category", "bucket", "tag"]);

  debug.push(`[csv] header at line ${headerLineNo}; columns: date=${dateCol}, particulars=${particularsCol}, wd=${withdrawalCol}, dep=${depositCol}, amount=${amountCol}`);

  // Normalised signature of the header row, used to skip repeats mid-file.
  const headerSig = Object.keys(headerIdx).sort().join("|");

  for (let i = headerLineNo + 1; i < lines.length; i++) {
    // Skip repeated headers and page/summary marker rows that banks interleave
    // between pages (e.g. UCO's "Page N of N" and "Statement of Account ...").
    const rawLine = lines[i];
    if (/^\s*,*\s*page\s+\d+\s+of\s+\d+\s*,*\s*$/i.test(rawLine)) continue;
    if (/transaction\s+summary|opening\s+balance|closing\s+balance|statement\s+of\s+account/i.test(rawLine)) continue;
    const peek = splitCsvRow(rawLine);
    const peekSig = Object.keys(colsFromHeader(peek)).sort().join("|");
    if (peekSig === headerSig) continue;
    const cols = peek;
    const dateStr = cols[dateCol] ?? "";
    const iso = parseAnyDate(dateStr);
    if (!iso) continue;

    const particulars = (particularsCol >= 0 ? cols[particularsCol] : "")?.trim() || `Txn ${iso}`;
    let amount: number | null = null;
    let type: TxType = "debit";

    if (withdrawalCol >= 0 || depositCol >= 0) {
      const wd = withdrawalCol >= 0 ? parseAmount(cols[withdrawalCol] ?? "") : null;
      const dep = depositCol >= 0 ? parseAmount(cols[depositCol] ?? "") : null;
      if (wd !== null && wd > 0) {
        amount = wd;
        type = "debit";
      } else if (dep !== null && dep > 0) {
        amount = dep;
        type = "credit";
      }
    } else if (amountCol >= 0) {
      const a = parseAmount(cols[amountCol] ?? "");
      if (a !== null) {
        amount = Math.abs(a);
        type = a < 0 ? "debit" : "credit";
      }
    }

    if (amount === null || amount <= 0) continue;

    const providedCat = categoryCol >= 0 ? normalizeCategory(cols[categoryCol]) : null;
    transactions.push({
      isoDate: iso,
      date: shortDate(iso),
      particulars: particulars.slice(0, 280),
      amount: Math.round(amount * 100) / 100,
      type,
      category: providedCat ?? categorize(particulars, type),
    });
  }

  debug.push(`[csv] extracted ${transactions.length} transactions`);
  if (transactions.length === 0) {
    warnings.push("CSV parsed but no transactions extracted. Checking as plain text…");
    const fallback = parseStatementText(raw);
    return {
      transactions: fallback.transactions,
      unparsed: fallback.unparsed,
      debug: [...debug, ...fallback.debug],
      warnings: [...warnings, ...fallback.warnings],
    };
  }
  return { transactions, unparsed: [], debug, warnings };
}

function splitCsvRow(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (inQ && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQ = !inQ;
      }
    } else if (c === "," && !inQ) {
      out.push(cur);
      cur = "";
    } else {
      cur += c;
    }
  }
  out.push(cur);
  return out;
}
