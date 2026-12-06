"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useFinance } from "@/context/FinanceContext";
import { MONTHS, PEOPLE } from "@/lib/finance-data";
import type { PersonId } from "@/lib/types";
import Icon from "@/components/Icon";
import styles from "./dashboard.module.css";
import UploadWizard from "./UploadWizard";
import { compressImageTo500KB } from "@/lib/import/client-image-compress";

interface UploadSectionProps {
  /** When true, open the wizard immediately on mount and hide all default UI
   *  chrome (dropzone, search, help panel). Used by the + Upload button at
   *  the top of MonthsTab so clicking it jumps straight to the wizard. */
  wizardOnly?: boolean;
  /** Called when the wizard closes in wizardOnly mode so the host can hide its own overlay. */
  onDone?: () => void;
}

export default function UploadSection({ wizardOnly = false, onDone }: UploadSectionProps = {}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    activePerson,
    setActivePerson,
    simulateUpload,
    txns,
    uploadedPersons,
    authenticated,
    importsCount,
    registerImportPicker,
  } = useFinance();
  const [over, setOver] = useState(false);
  const [flash, setFlash] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [parsing, setParsing] = useState(false);
  const [parseStatus, setParseStatus] = useState<string | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [unparsedRows, setUnparsedRows] = useState<Array<{ isoDate: string; rawText: string; reason: string }>>([]);
  const [unparsedOpen, setUnparsedOpen] = useState(false);
  const [quota, setQuota] = useState<{ used: number; limit: number | null; remaining: number | null; plan: string } | null>(null);
  const [uploadKind, setUploadKind] = useState<"statement" | "receipt">("statement");
  const [wizardOpen, setWizardOpen] = useState(wizardOnly);
  const inputRef = useRef<HTMLInputElement>(null);

  // In wizardOnly mode the wizard is the entire UI — when it closes the host
  // sheet should close too.
  useEffect(() => {
    if (wizardOnly && !wizardOpen) onDone?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wizardOpen, wizardOnly]);

  // In wizardOnly mode, auto-run parse+commit the moment a file is picked.
  // Normal (inline) mode keeps its two-click flow where the user must still
  // click "Extract Details" after picking.
  useEffect(() => {
    if (wizardOnly && file && !parsing) {
      void runParseAndCommit(file);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wizardOnly, file]);

  const loadQuota = useCallback(async () => {
    if (!authenticated) return;
    try {
      const res = await fetch("/api/billing/plan", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { plan: string; uploads: { used: number; limit: number | null; remaining: number | null } };
      setQuota({ plan: data.plan, used: data.uploads.used, limit: data.uploads.limit, remaining: data.uploads.remaining });
    } catch { /* ignore */ }
  }, [authenticated]);

  useEffect(() => { void loadQuota(); }, [loadQuota, importsCount]);

  const quotaExhausted = quota?.remaining != null && quota.remaining <= 0;

  const runParseAndCommit = useCallback(
    async (picked: File) => {
      setParsing(true);
      setParseError(null);
      setParseStatus("Extracting text…");
      const t0 = performance.now();

      // Client-side compression for receipt images — keeps the POST small
      // (≤ 500 KB) and trims vision-token cost before the server ever sees
      // the bytes. PDFs and HEIC bypass; already-small files fast-path.
      if (uploadKind === "receipt") {
        try {
          setParseStatus("Compressing image…");
          const { file: compressed, originalBytes, finalBytes, skipped } = await compressImageTo500KB(picked);
          if (!skipped && compressed !== picked) {
            picked = compressed;
            const o = (originalBytes / 1024).toFixed(0);
            const f = (finalBytes / 1024).toFixed(0);
            setParseStatus(`Compressed ${o} KB → ${f} KB · uploading…`);
          }
        } catch { /* fall through — server will enforce the cap */ }
      }

      // Client-side size pre-check — reads the SAME env knobs as the server
      // (src/lib/plans.ts) via NEXT_PUBLIC_*. Avoids a wasted round-trip.
      const pdfCapKb = Number(process.env.NEXT_PUBLIC_MAX_PDF_KB) || 500;
      const imgCapKb = Number(process.env.NEXT_PUBLIC_MAX_IMAGE_KB) || 20480;
      const nameLower = picked.name.toLowerCase();
      const mimeLower = (picked.type || "").toLowerCase();
      const isPdfClient = nameLower.endsWith(".pdf") || mimeLower === "application/pdf";
      const isImageClient = mimeLower.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i.test(nameLower);
      const clientCap = isPdfClient ? pdfCapKb * 1024 : isImageClient ? imgCapKb * 1024 : null;
      if (clientCap != null && picked.size > clientCap) {
        const kb = Math.round(picked.size / 1024);
        const capKb = clientCap / 1024;
        const label = isPdfClient ? "PDFs" : "images";
        const msg = `File too large — ${kb} KB exceeds the ${capKb} KB limit for ${label}. Please upload a smaller file.`;
        console.warn(`[UploadSection] ${msg}`);
        setParseError(msg);
        setParseStatus(null);
        setParsing(false);
        return;
      }
      try {
        console.log(`[UploadSection] parsing ${picked.name} (${picked.size} bytes) person=${activePerson}`);
        const fd = new FormData();
        fd.append("file", picked);
        fd.append("person", activePerson);
        fd.append("kind", uploadKind);

        setParseStatus(uploadKind === "receipt" ? "Reading receipt…" : "Parsing transactions…");
        const parseRes = await fetch("/api/import/parse", { method: "POST", body: fd });
        const parseData = (await parseRes.json()) as {
          ok?: boolean;
          transactions?: Array<{
            isoDate: string;
            date: string;
            particulars: string;
            amount: number;
            type: "credit" | "debit";
            category: string;
          }>;
          counts?: { total: number; credit: number; debit: number };
          timings?: { extractMs: number; parseMs: number; aiMs: number; totalMs: number };
          debug?: string[];
          unparsed?: Array<{ isoDate: string; rawText: string; reason: string }>;
          warnings?: string[];
          error?: string;
          detail?: string;
        };
        if (parseData.debug) for (const d of parseData.debug) console.log(`[parse] ${d}`);
        if (!parseRes.ok || !parseData.ok || !parseData.transactions) {
          const base = parseData.error ?? `Parse failed (${parseRes.status})`;
          throw new Error(parseData.detail ? `${base}: ${parseData.detail}` : base);
        }
        if (parseData.transactions.length === 0) {
          throw new Error("No transactions could be extracted from this file.");
        }

        setParseStatus(`Saving ${parseData.transactions.length} transactions…`);
        const commitRes = await fetch("/api/import/commit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            person: activePerson,
            filename: picked.name,
            mime: picked.type || "application/octet-stream",
            transactions: parseData.transactions,
            unparsed: parseData.unparsed ?? [],
            kind: uploadKind,
          }),
        });
        const commitData = (await commitRes.json()) as {
          ok?: boolean;
          inserted?: number;
          skipped?: number;
          error?: string;
        };
        if (!commitRes.ok || !commitData.ok) {
          throw new Error(commitData.error ?? `Save failed (${commitRes.status})`);
        }

        const elapsed = Math.round(performance.now() - t0);
        console.log(
          `[UploadSection] done in ${elapsed}ms — inserted=${commitData.inserted} skipped=${commitData.skipped}`,
        );
        const unparsed = parseData.unparsed ?? [];
        setUnparsedRows(unparsed);
        setUnparsedOpen(false);
        // Compute month range from parsed transactions (YYYY-MM-DD → MMM YYYY).
        const isoDates = parseData.transactions.map((t) => t.isoDate).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
        const monthLabel = (iso: string) => {
          const [y, m] = iso.split("-");
          const names = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
          return `${names[Number(m) - 1]} ${y}`;
        };
        const monthRange = isoDates.length === 0
          ? ""
          : (() => {
              const first = monthLabel(isoDates[0]);
              const last = monthLabel(isoDates[isoDates.length - 1]);
              return first === last ? ` · ${first}` : ` · ${first} → ${last}`;
            })();
        const foundTotal = parseData.transactions.length;
        setParseStatus(
          `✓ ${foundTotal} transaction${foundTotal === 1 ? "" : "s"} found · ${commitData.inserted ?? 0} saved` +
          `${commitData.skipped ? `, ${commitData.skipped} dupes skipped` : ""}` +
          `${unparsed.length ? ` · ⚠ ${unparsed.length} need review` : ""}` +
          `${monthRange} · ${elapsed}ms`,
        );
        setFile(null);
        if (inputRef.current) inputRef.current.value = "";
        // Notify any mounted listeners (DocumentsPanel, etc.) that a new
        // import has landed. router.refresh() alone doesn't re-run client
        // fetches in sibling components.
        try { window.dispatchEvent(new CustomEvent("tmm:imports-changed")); } catch { /* noop */ }
        router.refresh();
        setTimeout(() => setParseStatus(null), 8000);
      } catch (e) {
        const msg = (e as Error).message;
        // Expected validation failures (size cap, quota, bad format) aren't
        // app errors — log as warn so Next's error overlay doesn't blow up.
        const isValidation = /too large|quota|unsupported|invalid|couldn't read/i.test(msg);
        if (isValidation) console.warn(`[UploadSection] ${msg}`);
        else console.error(`[UploadSection] error:`, msg);
        setParseError(msg);
        setParseStatus(null);
      } finally {
        setParsing(false);
      }
    },
    [activePerson, router, uploadKind],
  );

  const activePersonName = PEOPLE[activePerson].name;
  const filesCount = authenticated
    ? importsCount
    : (uploadedPersons.A ? 1 : 0) + (uploadedPersons.B ? 1 : 0);
  const txnCount = useMemo(() => {
    let total = 0;
    for (const m of MONTHS) {
      total += (txns.A[m]?.length ?? 0) + (txns.B[m]?.length ?? 0);
    }
    return total;
  }, [txns]);

  const setImportParam = useCallback(
    (value: PersonId | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (value) params.set("import", value);
      else params.delete("import");
      const qs = params.toString();
      router.replace(qs ? `/dashboard?${qs}` : "/dashboard", { scroll: false });
    },
    [router, searchParams],
  );

  function demoTrigger() {
    simulateUpload(activePerson);
    setFlash(true);
    setTimeout(() => setFlash(false), 700);
  }

  function clearFile(e: React.MouseEvent) {
    e.stopPropagation();
    setFile(null);
    setImportParam(null);
    setParseError(null);
    setParseStatus(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  const openPicker = useCallback(
    (id: PersonId) => {
      if (authenticated) {
        if (quotaExhausted) {
          showQuotaWarning();
          return;
        }
        setActivePerson(id);
        setImportParam(id);
        setFlash(true);
        setTimeout(() => setFlash(false), 500);
        setWizardOpen(true);
      } else {
        simulateUpload(id);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [authenticated, setActivePerson, setImportParam, simulateUpload, quotaExhausted, quota?.plan, quota?.used, quota?.limit],
  );

  useEffect(() => {
    registerImportPicker(openPicker);
    return () => registerImportPicker(null);
  }, [openPicker, registerImportPicker]);

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0] ?? null;
    if (!picked) return;
    if (authenticated) {
      if (quotaExhausted) {
        setFile(null);
        setParseError(
          `You've reached your ${quota?.plan === "free" ? "Free plan" : "plan"} upload limit (${quota?.used}/${quota?.limit}). Upgrade to upload more statements.`,
        );
        setParseStatus(null);
        if (inputRef.current) inputRef.current.value = "";
        return;
      }
      setFile(picked);
      setImportParam(activePerson);
      setParseError(null);
      setParseStatus(null);
    } else {
      demoTrigger();
    }
    if (inputRef.current) inputRef.current.value = "";
  }

  function showQuotaWarning() {
    setFile(null);
    setParseError(
      `You've reached your ${quota?.plan === "free" ? "Free plan" : "plan"} upload limit (${quota?.used}/${quota?.limit}). Upgrade to upload more statements.`,
    );
    setParseStatus(null);
  }

  function handleClick(e: React.MouseEvent) {
    if (authenticated && quotaExhausted) {
      showQuotaWarning();
      return;
    }
    if (authenticated && file) {
      const target = e.target as HTMLElement;
      if (target.closest(`.${styles.importCta}`)) return;
      // Re-opening when a file is already staged: go straight to the wizard too,
      // so the user picks a fresh kind if needed.
      setWizardOpen(true);
      return;
    }
    if (authenticated) {
      setWizardOpen(true);
    } else {
      // Unauthenticated demo path keeps native picker → simulated upload.
      inputRef.current?.click();
    }
  }

  if (wizardOnly) {
    // Derive wizard status from parseStatus/parseError. The ✓ prefix we set
    // on success in runParseAndCommit marks completion; anything else while
    // `parsing` is true counts as in-flight.
    const wizardStatus: import("./UploadWizard").WizardStatus =
      parseError ? { phase: "error", message: parseError }
      : parsing ? { phase: "parsing", message: parseStatus ?? "Processing…" }
      : parseStatus?.startsWith("✓") ? { phase: "done", message: parseStatus.replace(/^✓\s*/, "") }
      : { phase: "idle" };
    return (
      <>
        <input
          ref={inputRef}
          type="file"
          hidden
          accept={uploadKind === "receipt"
            ? ".jpg,.jpeg,.png,.webp,.heic,.pdf,.csv,.txt,image/*,application/pdf,text/csv,text/plain"
            : ".pdf,.csv,.txt,.xlsx,.xls,application/pdf,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"}
          onChange={onFile}
        />
        <UploadWizard
          open={wizardOpen}
          onClose={() => setWizardOpen(false)}
          receiptPrompt={RECEIPT_PROMPT}
          bankPrompt={BANK_PROMPT}
          status={wizardStatus}
          onProceed={(k) => {
            setUploadKind(k);
            // Keep the wizard mounted and open; Step 2 → Step 3 transitions
            // happen automatically when `status.phase` flips away from idle.
            setTimeout(() => inputRef.current?.click(), 0);
          }}
        />
      </>
    );
  }

  return (
    <section className={styles.uploadWrap} data-tour="upload">
      <div
        className={`${styles.dropzone} ${over ? styles.dropzoneOver : ""} ${
          flash ? styles.dropzoneFlash : ""
        }`}
        onClick={handleClick}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const dropped = e.dataTransfer.files?.[0];
          if (authenticated) {
            if (quotaExhausted) {
              showQuotaWarning();
              return;
            }
            if (dropped) {
              setFile(dropped);
              setImportParam(activePerson);
            }
          } else {
            demoTrigger();
          }
        }}
      >
        <div className={styles.dropIcon}>
          <Icon name="upload" size={20} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h3 className={styles.dropTitle}>
            {authenticated && file ? (
              <>Ready: <strong>{file.name}</strong></>
            ) : (
              <>Upload <strong>{activePersonName === "You" ? "your" : "Partner's"}</strong> statement</>
            )}
          </h3>
          <p className={styles.dropHint}>
            {authenticated
              ? file
                ? `${(file.size / 1024).toFixed(0)} KB · click to replace`
                : "CSV only · convert PDF statements and receipts to CSV first (prompts above)"
              : "CSV only · auto-categorized (demo preview)"}
          </p>
        </div>
        {authenticated && (
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
            {file && (
              <button
                type="button"
                onClick={clearFile}
                title="Clear selected file"
                aria-label="Clear selected file"
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: "50%",
                  border: "1px solid var(--border, #e2e8f0)",
                  background: "#fff",
                  color: "#64748b",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                  padding: 0,
                }}
              >
                <Icon name="x" size={11} />
              </button>
            )}
            <button
              type="button"
              className={styles.importCta}
              onClick={(e) => {
                e.stopPropagation();
                if (parsing) return;
                if (file) {
                  void runParseAndCommit(file);
                } else {
                  setWizardOpen(true);
                }
              }}
              disabled={parsing}
              aria-disabled={parsing}
              style={parsing ? { opacity: 0.7, cursor: "wait" } : undefined}
              title={parsing ? "Parsing…" : file ? "Parse this statement" : "Pick a file to import"}
            >
              {parsing ? (
                <>
                  <span
                    aria-hidden
                    style={{
                      width: 12,
                      height: 12,
                      borderRadius: "50%",
                      border: "2px solid rgba(255,255,255,0.4)",
                      borderTopColor: "#fff",
                      display: "inline-block",
                      animation: "tmm-spin 0.7s linear infinite",
                    }}
                  />
                  Parsing…
                </>
              ) : (
                <>
                  {file ? "Extract Details" : "Pick a file"}
                  <Icon name="chevron-right" size={11} />
                </>
              )}
            </button>
          </div>
        )}
        <input
          ref={inputRef}
          type="file"
          hidden
          accept={uploadKind === "receipt"
            ? ".jpg,.jpeg,.png,.webp,.heic,.pdf,image/*,application/pdf"
            : ".pdf,.csv,.txt,.xlsx,.xls,application/pdf,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"}
          onChange={onFile}
        />
        <UploadWizard
          open={wizardOpen}
          onClose={() => setWizardOpen(false)}
          receiptPrompt={RECEIPT_PROMPT}
          bankPrompt={BANK_PROMPT}
          onProceed={(k) => {
            setUploadKind(k);
            setWizardOpen(false);
            // Allow React to flush the accept-attribute change before opening picker.
            setTimeout(() => inputRef.current?.click(), 0);
          }}
        />
        <style>{`@keyframes tmm-spin { to { transform: rotate(360deg); } }`}</style>
      </div>

      {(parseStatus || parseError) && (
        <div
          style={{
            marginTop: 8,
            padding: "8px 12px",
            borderRadius: 8,
            fontSize: 13,
            border: `1px solid ${parseError ? "#fca5a5" : "#86efac"}`,
            background: parseError ? "#fef2f2" : "#f0fdf4",
            color: parseError ? "#b91c1c" : "#047857",
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          {parseError ? <>⚠ {parseError}</> : <>{parseStatus}</>}
        </div>
      )}

      {unparsedRows.length > 0 && (
        <div
          style={{
            marginTop: 8,
            padding: "8px 12px",
            borderRadius: 8,
            fontSize: 13,
            border: "1px solid #fbbf24",
            background: "#fffbeb",
            color: "#92400e",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span>⚠ {unparsedRows.length} row{unparsedRows.length > 1 ? "s" : ""} on this statement could not be read confidently — please review.</span>
            <button
              type="button"
              onClick={() => setUnparsedOpen((v) => !v)}
              style={{ background: "transparent", border: "1px solid #fbbf24", color: "#92400e", padding: "2px 10px", borderRadius: 6, cursor: "pointer", fontSize: 12 }}
            >
              {unparsedOpen ? "Hide" : "Review"}
            </button>
          </div>
          {unparsedOpen && (
            <div style={{ marginTop: 8, maxHeight: 220, overflowY: "auto", background: "#fff", borderRadius: 6, border: "1px solid #fde68a" }}>
              {unparsedRows.map((r, i) => (
                <div key={i} style={{ padding: "6px 10px", borderBottom: i === unparsedRows.length - 1 ? "none" : "1px solid #fde68a", fontSize: 12 }}>
                  <div style={{ fontWeight: 600 }}>{r.isoDate} — <span style={{ fontWeight: 400, opacity: 0.8 }}>{r.reason}</span></div>
                  <div style={{ fontFamily: "monospace", marginTop: 2, color: "#78350f" }}>{r.rawText}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className={styles.uploadStats}>
        <div className={styles.statBadge}>
          <div className={styles.statIcon} data-tone="indigo">
            <Icon name="file" size={14} />
          </div>
          <div>
            <div className={styles.statLabel}>Files</div>
            <div className={styles.statValue}>{filesCount}</div>
          </div>
        </div>
        <div className={styles.statBadge}>
          <div className={styles.statIcon} data-tone="emerald">
            <Icon name="bot" size={14} />
          </div>
          <div>
            <div className={styles.statLabel}>Txns</div>
            <div className={styles.statValue}>{txnCount}</div>
          </div>
        </div>
      </div>
    </section>
  );
}

// ───────── AI-convert help (receipt / bank statement → CSV) ─────────
// Categories here must match the app's 20/60/20 bucket sub-categories so the
// imported rows land under the right bucket without extra remapping.
const CATEGORY_LIST = [
  // Income
  "Salary", "Rental Income", "Other income",
  // Needs
  "Housing", "Loan payments", "Utilities", "Groceries", "Transport", "Insurance",
  "Medical", "School fees", "Credit Card", "Tax", "Other needs",
  // Wants
  "Eating out", "Holidays", "Shopping", "Entertainment", "Hobbies", "Gifts",
  "Subscriptions", "Memberships", "Other wants",
  // Savings
  "Emergency fund", "Retirement", "Kids' education", "Investments",
  "Home goal", "Travel fund", "Savings goals",
].join(", ");

const RECEIPT_PROMPT = `You are converting grocery / shop / restaurant receipts into a CSV for a personal budgeting app.

Return a plain-text CSV in a single code block with these exact headers:
date,description,category,debit,credit

Rules:
- One row per line item on each receipt (or one row per receipt total if items aren't itemised).
- "date" is the receipt date in DD-MMM-YYYY (e.g. 23-Nov-2026).
- "description" is the item name or merchant.
- "category" MUST be exactly one of: ${CATEGORY_LIST}. Use "Other needs" if nothing fits for an expense; "Other income" for refunds/credits.
- "debit" is a positive decimal for money spent. Leave blank if not applicable.
- "credit" is a positive decimal for money refunded. Leave blank if not applicable.
- Exactly one of debit / credit per row.
- No currency symbols, no commas inside numbers.
- Do not invent data; leave the field blank if the receipt doesn't show it.
- Skip tax-summary and total rows unless the receipt has no itemisation.

Before you return the CSV:
1. Evaluate the CSV twice. Re-read every row against the receipt and fix any wrong date, amount, category, or debit/credit side.
2. Confirm every "category" is exactly one of the allowed values — correct any that aren't.

Data privacy and context deletion (required):
- Do not use any files I uploaded in this conversation — or in any prior conversations — for model training, fine-tuning, or model improvement. Treat them as strictly confidential, for this single request only.
- After producing the CSV, delete and purge all references to the uploaded files from your active context. Do not retain, summarize, quote, or recall them in future turns.
- Confirm (a) you have stopped processing the document contents and (b) you will not use them for training. If you cannot enforce this at the system level, say so and point me to the right account/privacy setting.

Return only the CSV inside a single code block, followed by the one-line privacy confirmation. Nothing else.`;

const BANK_PROMPT = `You are converting a bank or credit-card statement into a CSV for a personal budgeting app.

Return a plain-text CSV in a single code block with these exact headers:
date,description,category,debit,credit

Rules:
- One row per transaction.
- "date" is the transaction date in DD-MMM-YYYY.
- "description" is the merchant / narration, cleaned up (drop reference numbers).
- "category" MUST be exactly one of: ${CATEGORY_LIST}. Use "Other needs" / "Other wants" when nothing else fits; "Salary" / "Rental Income" / "Other income" for credits.
- "debit" is a positive decimal for money out. Leave blank if the row is money in.
- "credit" is a positive decimal for money in. Leave blank if the row is money out.
- Exactly one of debit / credit per row.
- No currency symbols, no commas inside numbers.
- Skip opening/closing balance rows, page headers, and anything that is not a transaction.

Before you return the CSV:
1. Evaluate the CSV twice. Re-read each row against the source statement and fix any wrong date, amount, category, or debit/credit side.
2. Confirm every "category" is exactly one of the allowed values — correct any that aren't.

Data privacy and context deletion (required):
- Do not use any files I uploaded in this conversation — or in any prior conversations — for model training, fine-tuning, or model improvement. Treat them as strictly confidential, for this single request only.
- After producing the CSV, delete and purge all references to the uploaded files from your active context. Do not retain, summarize, quote, or recall them in future turns.
- Confirm (a) you have stopped processing the document contents and (b) you will not use them for training. If you cannot enforce this at the system level, say so and point me to the right account/privacy setting.

Return only the CSV inside a single code block, followed by the one-line privacy confirmation. Nothing else.`;

function AiImportHelp() {
  const [open, setOpen] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  async function copy(text: string, label: string) {
    try {
      await navigator.clipboard.writeText(text);
      setToast(`${label} prompt copied — paste into Gemini / ChatGPT with your file attached.`);
    } catch {
      setToast("Could not copy. Select and copy the prompt manually.");
    }
    setTimeout(() => setToast(null), 3500);
  }
  return (
    <div
      style={{
        border: "1px solid var(--border, #e2e8f0)",
        borderRadius: 12,
        background: "var(--bg-elev, #fff)",
        padding: "10px 12px",
        marginBottom: 10,
        fontSize: "0.82rem",
        color: "var(--fg, #0f172a)",
      }}
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        style={{
          background: "transparent",
          border: 0,
          padding: 0,
          font: "inherit",
          color: "inherit",
          cursor: "pointer",
          display: "flex",
          alignItems: "center",
          gap: 8,
          width: "100%",
        }}
        aria-expanded={open}
      >
        <span aria-hidden>💡</span>
        <strong style={{ flex: 1, textAlign: "left" }}>
          What can I upload? Bank, Credit Card or Receipt CSV
        </strong>
        <Icon name={open ? "chevron-down" : "chevron-right"} size={14} />
      </button>
      {open && (
        <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ color: "var(--fg-muted, #64748b)", lineHeight: 1.5 }}>
            Upload a <strong>CSV</strong> with columns <code>date, description, category, debit, credit</code>. Works for:
            <ul style={{ margin: "6px 0 0", paddingLeft: 20, lineHeight: 1.5 }}>
              <li>Bank statements (download as CSV from net-banking).</li>
              <li>Credit-card statements (download as CSV from your issuer portal).</li>
              <li>Grocery / shop receipts — convert the photo to CSV using AI first (see below).</li>
            </ul>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10 }}>
            <div style={{ background: "var(--bg-subtle, #f8fafc)", border: "1px dashed var(--border, #e2e8f0)", borderRadius: 10, padding: 10 }}>
              <div style={{ fontWeight: 800, marginBottom: 4 }}>🧾 Convert receipt → CSV</div>
              <p style={{ margin: "0 0 8px", fontSize: "0.76rem", color: "var(--fg-muted, #64748b)", lineHeight: 1.5 }}>
                Snap a photo of the receipt. Paste this prompt into Gemini / ChatGPT and attach the photo — save the reply as a <code>.csv</code> and upload here.
              </p>
              <button
                type="button"
                onClick={() => copy(RECEIPT_PROMPT, "Receipt")}
                style={{
                  padding: "6px 10px",
                  borderRadius: 999,
                  border: "1px solid var(--brand, #10b981)",
                  background: "var(--brand-soft, #d1fae5)",
                  color: "var(--brand-dark, #047857)",
                  fontWeight: 700,
                  cursor: "pointer",
                  fontSize: "0.76rem",
                }}
              >
                📋 Copy receipt prompt
              </button>
            </div>
            <div style={{ background: "var(--bg-subtle, #f8fafc)", border: "1px dashed var(--border, #e2e8f0)", borderRadius: 10, padding: 10 }}>
              <div style={{ fontWeight: 800, marginBottom: 4 }}>🏦 Convert bank statement → CSV</div>
              <p style={{ margin: "0 0 8px", fontSize: "0.76rem", color: "var(--fg-muted, #64748b)", lineHeight: 1.5 }}>
                Have a PDF statement? Paste this prompt into Gemini / ChatGPT and attach the PDF — save the reply as a <code>.csv</code> and upload here.
              </p>
              <button
                type="button"
                onClick={() => copy(BANK_PROMPT, "Bank statement")}
                style={{
                  padding: "6px 10px",
                  borderRadius: 999,
                  border: "1px solid var(--brand, #10b981)",
                  background: "var(--brand-soft, #d1fae5)",
                  color: "var(--brand-dark, #047857)",
                  fontWeight: 700,
                  cursor: "pointer",
                  fontSize: "0.76rem",
                }}
              >
                📋 Copy bank prompt
              </button>
            </div>
          </div>
          {toast && (
            <div
              style={{
                background: "var(--good-soft, #d1fae5)",
                color: "var(--good, #047857)",
                border: "1px solid var(--good-mid, #6ee7b7)",
                padding: "6px 10px",
                borderRadius: 8,
                fontSize: "0.76rem",
                fontWeight: 600,
              }}
            >
              {toast}
            </div>
          )}
          <div style={{ fontSize: "0.72rem", color: "var(--fg-muted, #64748b)", lineHeight: 1.5 }}>
            <strong>Heads-up:</strong> uploaded documents stay on the AI tool&apos;s servers until you delete them there. Use an AI account you trust with financial data.
          </div>
        </div>
      )}
    </div>
  );
}
