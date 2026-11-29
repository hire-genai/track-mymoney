import "server-only";
import type { TxType } from "@/lib/types";
import { callClaude, claudeConfigured, extractJson, type ClaudeUsage } from "@/lib/ai/claude";
import { logLlmUsage } from "@/lib/ai/usage-log";

const VALIDATE_TIMEOUT_MS = 25_000;
const EXTRACT_TIMEOUT_MS = 55_000;
const EXTRACT_CHUNK_CHARS = 14_000;

export interface ExtractedTxn {
  isoDate: string;
  particulars: string;
  amount: number;
  type: TxType;
}

export interface ValidateResult {
  ok: boolean;
  reason: string;
}

/**
 * Ask the LLM whether this text looks like a bank / credit-card statement.
 * If Claude is not configured OR the call fails, returns ok=true so we don't
 * block valid uploads on infrastructure trouble — downstream parsers will
 * still error out if the text is garbage.
 */
export async function validateBankStatement(text: string, userId: number | null = null): Promise<ValidateResult> {
  if (!claudeConfigured()) return { ok: true, reason: "validation skipped (LLM not configured)" };
  const sample = text.slice(0, 4000);
  const system =
    "You decide whether a document is a bank or credit-card statement. Reply with ONE JSON object: " +
    `{"isStatement": boolean, "reason": "short 1-sentence explanation for the user"}. ` +
    "A statement has account/card info, transaction rows with dates and amounts, and a running or final balance. " +
    "Invoices, receipts, bills, contracts, resumes, notes, and random PDFs are NOT statements. " +
    "Respond with JSON only, no prose.";
  const raw = await callClaude(`Document text (first ~4000 chars):\n\n${sample}`, {
    system, maxTokens: 300, timeoutMs: VALIDATE_TIMEOUT_MS, jsonResponse: true,
    onUsage: (u, model) => void logLlmUsage({ userId, feature: "import.validate", model, usage: u }),
  });
  const parsed = extractJson<{ isStatement?: boolean; reason?: string }>(raw);
  if (!parsed) return { ok: true, reason: "validation skipped" };
  const ok = Boolean(parsed.isStatement);
  const reason = (parsed.reason ?? "").toString().slice(0, 240) ||
    (ok ? "looks like a statement" : "does not look like a bank statement");
  return { ok, reason };
}

interface RawTxn {
  isoDate?: string;
  date?: string;
  particulars?: string;
  description?: string;
  amount?: number | string;
  type?: string;
}
interface ExtractionResp {
  transactions?: RawTxn[];
}

function normalizeTxn(r: RawTxn): ExtractedTxn | null {
  const iso = (r.isoDate ?? r.date ?? "").toString().trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const particulars = (r.particulars ?? r.description ?? "").toString().trim().slice(0, 280);
  if (!particulars) return null;
  const amtRaw = r.amount;
  const amt = typeof amtRaw === "number" ? amtRaw : Number(String(amtRaw ?? "").replace(/,/g, ""));
  if (!Number.isFinite(amt) || amt <= 0) return null;
  const typeStr = (r.type ?? "").toString().toLowerCase();
  const type: TxType = typeStr === "credit" ? "credit" : "debit";
  return { isoDate: iso, particulars, amount: Math.round(amt * 100) / 100, type };
}

/**
 * Ask Claude to extract every transaction from the statement text. Chunks
 * large statements so each call stays under the model's context budget.
 * Returns an empty array on any failure — callers should keep whatever the
 * regex parser produced instead.
 */
export async function aiExtractTransactions(text: string, userId: number | null = null): Promise<ExtractedTxn[]> {
  if (!claudeConfigured()) return [];
  let promptTokens = 0, completionTokens = 0, calls = 0, modelUsed = "";
  const onUsage = (u: ClaudeUsage, model: string): void => {
    promptTokens += u.prompt_tokens; completionTokens += u.completion_tokens; calls++;
    if (!modelUsed) modelUsed = model;
  };
  const chunks: string[] = [];
  for (let i = 0; i < text.length; i += EXTRACT_CHUNK_CHARS) {
    chunks.push(text.slice(i, i + EXTRACT_CHUNK_CHARS));
  }
  const system =
    "You extract transactions from a bank/credit-card statement text segment. " +
    'Reply with ONE JSON object: {"transactions":[{"isoDate":"YYYY-MM-DD","particulars":"...","amount":123.45,"type":"debit"|"credit"}]}. ' +
    "Rules: isoDate MUST be YYYY-MM-DD. amount MUST be a positive number (no sign, no currency). " +
    "type is 'debit' for money leaving the account, 'credit' for money coming in. " +
    "Include EVERY transaction row you see, in the original order. Skip header/footer/summary rows. " +
    "If the segment contains NO transactions, reply with {\"transactions\":[]}. " +
    "Respond with JSON only, no prose or markdown.";
  const out: ExtractedTxn[] = [];
  for (let i = 0; i < chunks.length; i++) {
    const raw = await callClaude(
      `Segment ${i + 1}/${chunks.length}:\n\n${chunks[i]}`,
      { system, maxTokens: 8000, timeoutMs: EXTRACT_TIMEOUT_MS, jsonResponse: true, onUsage },
    );
    const parsed = extractJson<ExtractionResp>(raw);
    if (!parsed?.transactions) continue;
    for (const r of parsed.transactions) {
      const n = normalizeTxn(r);
      if (n) out.push(n);
    }
  }
  if (calls > 0) {
    void logLlmUsage({
      userId,
      feature: "import.extract",
      model: modelUsed || "unknown",
      usage: { prompt_tokens: promptTokens, completion_tokens: completionTokens, total_tokens: promptTokens + completionTokens },
      calls,
    });
  }
  return out;
}
