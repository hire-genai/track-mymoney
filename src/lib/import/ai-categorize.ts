import "server-only";
import {
  BASE_SAVINGS_SUBS,
  FIXED_SUBS,
  INCOME_SUBS,
  INVEST_SUBS,
  SAVINGS_BUCKET_SUBS,
  NEEDS_BUCKET_SUBS,
  WANTS_BUCKET_SUBS,
} from "@/lib/finance-data";
import type { TxType } from "@/lib/types";
import { categorize as fallbackCategorize } from "./categorize";
import { callClaude, claudeConfigured, extractJson, estimateCostUsd, type ClaudeUsage } from "@/lib/ai/claude";
import { logLlmUsage } from "@/lib/ai/usage-log";

export interface AiTxn {
  isoDate: string;
  particulars: string;
  amount: number;
  type: TxType;
}

export interface AiCategorized extends AiTxn {
  category: string;
  /** True when the AI call for this row failed and keyword rules were used. */
  fallback?: boolean;
}

// Kept for compatibility — no longer meaningful under Claude.
export const NEMOTRON_MODEL = "claude-sonnet (via Azure Foundry)";
export const MODELS: readonly string[] = [NEMOTRON_MODEL];
export const RATE_LIMIT_RETRY_DELAY_MS = 4_000;

const BATCH_SIZE = 40;
const PARALLEL = 2;
const TIMEOUT_MS = 55_000;

const ALLOWED = new Set<string>([
  ...INCOME_SUBS,
  ...FIXED_SUBS,
  ...INVEST_SUBS,
  ...BASE_SAVINGS_SUBS,
  ...SAVINGS_BUCKET_SUBS,
  ...NEEDS_BUCKET_SUBS,
  ...WANTS_BUCKET_SUBS,
]);

function stamp(): string {
  const d = new Date();
  return `${d.getHours().toString().padStart(2, "0")}:${d.getMinutes().toString().padStart(2, "0")}:${d.getSeconds().toString().padStart(2, "0")}`;
}
function liveLog(msg: string): void {
  console.log(`[ai-cat ${stamp()}] ${msg}`);
}

const SYSTEM_PROMPT =
  "You are a personal-finance categorizer. For each transaction, pick ONE category from the allowed list. " +
  "The transactions are from a bank statement. CREDITS go to income categories; DEBITS go to expense/savings/investment categories. " +
  "Reply with ONE JSON object: {\"categories\":[\"<cat1>\",\"<cat2>\",...]}. " +
  "The length of the array MUST equal the number of input transactions, in the same order. " +
  "Respond with JSON only — no prose, no markdown.\n\n" +
  "ALLOWED CATEGORIES:\n" +
  Array.from(ALLOWED).map((c) => `- ${c}`).join("\n");

function formatTxnForPrompt(t: AiTxn, idx: number): string {
  return `${idx + 1}. ${t.type.toUpperCase()} ${t.amount.toFixed(2)} | ${t.particulars.slice(0, 160)}`;
}

async function categorizeBatch(
  items: AiTxn[],
  batchIdx: number,
  debug: string[],
  onUsage?: (u: ClaudeUsage, model: string) => void,
): Promise<string[] | null> {
  const prompt =
    `Categorize these ${items.length} transactions:\n\n` +
    items.map(formatTxnForPrompt).join("\n") +
    `\n\nReturn {"categories":[...]} with exactly ${items.length} strings, in order.`;

  const raw = await callClaude(prompt, {
    system: SYSTEM_PROMPT,
    maxTokens: 2000,
    temperature: 0,
    timeoutMs: TIMEOUT_MS,
    onUsage,
  });

  const parsed = extractJson<{ categories?: unknown }>(raw);
  if (!parsed || !Array.isArray(parsed.categories)) {
    debug.push(`[ai] batch ${batchIdx}: unparseable response`);
    return null;
  }
  const cats = parsed.categories.map((c) => String(c ?? "").trim());
  if (cats.length !== items.length) {
    debug.push(`[ai] batch ${batchIdx}: length mismatch (got ${cats.length}, expected ${items.length})`);
    return null;
  }
  return cats;
}

/**
 * Categorize every transaction via Claude (Azure Foundry). Batches with
 * capped concurrency, falls back to keyword rules per batch on failure.
 * Preserves input order. Rows categorized by the keyword fallback are
 * flagged with `fallback: true`.
 */
export async function aiCategorize(txns: AiTxn[], debug: string[], userId: number | null = null): Promise<AiCategorized[]> {
  if (txns.length === 0) return [];

  if (!claudeConfigured()) {
    liveLog(`⚠️  Claude not configured — keyword fallback for ${txns.length} txns`);
    debug.push(`[ai] Claude not configured — keyword fallback (no AI used)`);
    return txns.map((t) => ({ ...t, category: fallbackCategorize(t.particulars, t.type), fallback: true }));
  }

  const batches: Array<{ start: number; items: AiTxn[] }> = [];
  for (let i = 0; i < txns.length; i += BATCH_SIZE) {
    batches.push({ start: i, items: txns.slice(i, i + BATCH_SIZE) });
  }

  const tStart = performance.now();
  liveLog(`🧠 AI categorize START: ${txns.length} txns → ${batches.length} batches × ${BATCH_SIZE}, ${PARALLEL} workers (Claude)`);
  debug.push(`[ai] model=claude batches=${batches.length} size=${BATCH_SIZE} parallel=${PARALLEL}`);

  const out: AiCategorized[] = new Array(txns.length);
  let next = 0;
  let completed = 0;
  let fallbackRows = 0;
  let failedBatches = 0;
  let promptTokens = 0;
  let completionTokens = 0;
  let calls = 0;
  let modelUsed = "";

  const recordUsage = (u: ClaudeUsage, model: string): void => {
    promptTokens += u.prompt_tokens;
    completionTokens += u.completion_tokens;
    calls++;
    if (!modelUsed) modelUsed = model;
  };

  async function worker(workerId: number): Promise<void> {
    while (true) {
      const i = next++;
      if (i >= batches.length) return;
      const { start, items } = batches[i];
      liveLog(`👷 worker ${workerId} → batch ${i} (${items.length} txns)`);
      const cats = await categorizeBatch(items, i, debug, recordUsage);
      if (!cats) failedBatches++;
      for (let j = 0; j < items.length; j++) {
        const aiCat = cats?.[j];
        const useAi = aiCat && ALLOWED.has(aiCat);
        if (!useAi) fallbackRows++;
        out[start + j] = {
          ...items[j],
          category: useAi ? aiCat : fallbackCategorize(items[j].particulars, items[j].type),
          ...(useAi ? {} : { fallback: true }),
        };
      }
      completed++;
      liveLog(`📊 progress: ${completed}/${batches.length}, ${fallbackRows} fallback, ${failedBatches} batches failed`);
    }
  }

  const workerCount = Math.min(PARALLEL, batches.length);
  await Promise.all(Array.from({ length: workerCount }, (_, k) => worker(k)));

  const totalMs = Math.round(performance.now() - tStart);
  const totalTokens = promptTokens + completionTokens;
  const costUsd = estimateCostUsd({ prompt_tokens: promptTokens, completion_tokens: completionTokens, total_tokens: totalTokens });
  const costStr = costUsd >= 0.01 ? `$${costUsd.toFixed(4)}` : `$${costUsd.toFixed(6)}`;
  const tokenStr = `tokens: in=${promptTokens} out=${completionTokens} total=${totalTokens} across ${calls} call${calls === 1 ? "" : "s"}${modelUsed ? ` on ${modelUsed}` : ""}`;
  liveLog(`🏁 AI categorize DONE in ${totalMs}ms: ${txns.length - fallbackRows}/${txns.length} via LLM, ${fallbackRows} on fallback, ${failedBatches}/${batches.length} batches failed`);
  liveLog(`💰 ${tokenStr} → est. cost ${costStr}`);
  debug.push(`[ai] total: ${totalMs}ms, ${txns.length - fallbackRows}/${txns.length} via LLM, ${fallbackRows} on keyword fallback, ${failedBatches}/${batches.length} batches failed`);
  debug.push(`[ai] ${tokenStr} → est. cost ${costStr}`);
  if (calls > 0) {
    void logLlmUsage({
      userId,
      feature: "import.categorize",
      model: modelUsed || "unknown",
      usage: { prompt_tokens: promptTokens, completion_tokens: completionTokens, total_tokens: totalTokens },
      calls,
    });
  }
  return out;
}
