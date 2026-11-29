import "server-only";

/**
 * Minimal Azure OpenAI chat-completions client.
 *
 * The exported names (`claudeConfigured`, `callClaude`) are kept for backward
 * compatibility with existing call sites — the underlying provider is now
 * Azure OpenAI, not Anthropic. Reads:
 *   AZURE_OPENAI_ENDPOINT      e.g. https://<resource>.services.ai.azure.com
 *   AZURE_OPENAI_API_KEY       Azure key
 *   AZURE_OPENAI_API_VERSION   e.g. 2024-05-01-preview
 *   AZURE_OPENAI_MODEL         deployment name, e.g. gpt-5.1
 *
 * Falls back to the legacy ANTHROPIC_FOUNDRY_* variables only to decide
 * whether something is configured — the actual call always targets Azure
 * OpenAI when the AZURE_OPENAI_* variables are set.
 */

export interface ClaudeUsage {
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
}

export interface ClaudeOptions {
  system?: string;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  model?: string;
  jsonResponse?: boolean;
  /** Invoked with the Azure-reported token usage when the call succeeds. */
  onUsage?: (usage: ClaudeUsage, model: string) => void;
}

interface ChatChoice {
  message?: { role?: string; content?: string | null };
  finish_reason?: string;
}
interface ChatCompletionResponse {
  choices?: ChatChoice[];
  usage?: Partial<ClaudeUsage>;
  error?: { message?: string; code?: string };
}

/**
 * Per-1M-token USD prices for cost estimation. Reads env vars so you can
 * match your Azure deployment's tier (e.g. GPT-5.1 Standard vs Global).
 * Defaults track public GPT-5.1 Standard list price as of late 2026 — treat
 * the resulting $ figure as an order-of-magnitude estimate, not a bill.
 */
export function modelPricing(): { inPer1M: number; outPer1M: number } {
  const inPer1M = Number(process.env.LLM_PRICE_INPUT_PER_1M ?? "1.25");
  const outPer1M = Number(process.env.LLM_PRICE_OUTPUT_PER_1M ?? "10");
  return {
    inPer1M: Number.isFinite(inPer1M) ? inPer1M : 1.25,
    outPer1M: Number.isFinite(outPer1M) ? outPer1M : 10,
  };
}

export function estimateCostUsd(usage: ClaudeUsage): number {
  const { inPer1M, outPer1M } = modelPricing();
  return (usage.prompt_tokens * inPer1M + usage.completion_tokens * outPer1M) / 1_000_000;
}

/**
 * LLM kill-switch & spend cap (both env-driven):
 *   DISABLE_LLM=true           → force every call to short-circuit; keyword/regex fallbacks take over
 *   LLM_DAILY_BUDGET_USD=5     → auto-disable for the remainder of the UTC day once today's
 *                                 estimated spend crosses this ceiling (checked against `llm_usage`)
 *
 * Both are read every call — change `.env` and restart `npm run dev` to take effect.
 */
let dailyBudgetCache: { day: string; spendUsd: number; checkedAt: number } | null = null;
const BUDGET_TTL_MS = 60_000;

async function withinDailyBudget(): Promise<boolean> {
  const cap = Number(process.env.LLM_DAILY_BUDGET_USD ?? "");
  if (!Number.isFinite(cap) || cap <= 0) return true;
  const today = new Date().toISOString().slice(0, 10);
  if (dailyBudgetCache && dailyBudgetCache.day === today && Date.now() - dailyBudgetCache.checkedAt < BUDGET_TTL_MS) {
    return dailyBudgetCache.spendUsd < cap;
  }
  try {
    const { ensureSchema, sql } = await import("@/lib/db");
    await ensureSchema();
    const q = sql();
    const rows = (await q`SELECT COALESCE(SUM(cost_usd), 0)::float AS spend FROM llm_usage WHERE created_at >= DATE_TRUNC('day', NOW())`) as Array<{ spend: number }>;
    const spendUsd = Number(rows[0]?.spend ?? 0);
    dailyBudgetCache = { day: today, spendUsd, checkedAt: Date.now() };
    return spendUsd < cap;
  } catch {
    // If the budget probe fails, don't block LLM — fail open so a DB outage
    // doesn't take categorization down with it.
    return true;
  }
}

export function llmDisabled(): boolean {
  return (process.env.DISABLE_LLM ?? "").toLowerCase() === "true";
}

export function claudeConfigured(): boolean {
  if (llmDisabled()) return false;
  return Boolean(process.env.AZURE_OPENAI_API_KEY && process.env.AZURE_OPENAI_ENDPOINT);
}

// GPT-5 family (and o-series reasoning models) reject non-default temperature.
function supportsCustomTemperature(model: string): boolean {
  const m = model.toLowerCase();
  if (m.startsWith("gpt-5")) return false;
  if (m.startsWith("o1") || m.startsWith("o3") || m.startsWith("o4")) return false;
  return true;
}

export async function callClaude(userPrompt: string, opts: ClaudeOptions = {}): Promise<string | null> {
  if (llmDisabled()) {
    console.log("[azure-openai] DISABLE_LLM=true — short-circuit, returning null");
    return null;
  }
  if (!(await withinDailyBudget())) {
    console.log(`[azure-openai] daily budget LLM_DAILY_BUDGET_USD exceeded — short-circuit, returning null`);
    return null;
  }
  const key = process.env.AZURE_OPENAI_API_KEY;
  const endpoint = (process.env.AZURE_OPENAI_ENDPOINT ?? "").replace(/\/$/, "");
  const apiVersion = process.env.AZURE_OPENAI_API_VERSION ?? "2024-05-01-preview";
  if (!key || !endpoint) return null;

  const model = opts.model ?? process.env.AZURE_OPENAI_MODEL ?? "gpt-5.1";
  const url = `${endpoint}/openai/deployments/${encodeURIComponent(model)}/chat/completions?api-version=${encodeURIComponent(apiVersion)}`;

  const messages: Array<{ role: string; content: string }> = [];
  if (opts.system) messages.push({ role: "system", content: opts.system });
  messages.push({ role: "user", content: userPrompt });

  // gpt-5 / o-series reasoning models reserve tokens for hidden reasoning
  // on top of the visible reply. Azure returns a 500 if the budget is too
  // tight to fit both — enforce a 1024 floor to avoid that failure mode.
  const isReasoningModel = /^(gpt-5|o1|o3|o4)/i.test(model);
  const requestedMax = opts.maxTokens ?? 4000;
  const effectiveMax = isReasoningModel ? Math.max(requestedMax, 1024) : requestedMax;
  const body: Record<string, unknown> = {
    messages,
    max_completion_tokens: effectiveMax,
  };
  if (supportsCustomTemperature(model)) {
    body.temperature = opts.temperature ?? 0;
  }
  if (opts.jsonResponse) {
    body.response_format = { type: "json_object" };
  }

  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), opts.timeoutMs ?? 55_000);
  try {
    const res = await fetch(url, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "api-key": key,
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      console.error(`[azure-openai] HTTP ${res.status} ${url}: ${errBody.slice(0, 300)}`);
      return null;
    }
    const data = (await res.json()) as ChatCompletionResponse;
    const text = data.choices?.[0]?.message?.content?.trim();
    if (opts.onUsage && data.usage) {
      const u: ClaudeUsage = {
        prompt_tokens: Number(data.usage.prompt_tokens ?? 0),
        completion_tokens: Number(data.usage.completion_tokens ?? 0),
        total_tokens: Number(data.usage.total_tokens ?? 0),
      };
      try { opts.onUsage(u, model); } catch { /* ignore reporter errors */ }
    }
    return text || null;
  } catch (e) {
    console.error(`[azure-openai] call failed: ${(e as Error).message}`);
    return null;
  } finally {
    clearTimeout(t);
  }
}

/**
 * Call the model with a single image (base64-encoded) alongside a prompt.
 * Uses the same /chat/completions endpoint with multimodal content blocks.
 * Returns null on failure — callers fall back to the deterministic path.
 */
export async function callClaudeWithImage(
  imageBase64: string,
  mime: string,
  userPrompt: string,
  opts: ClaudeOptions = {},
): Promise<string | null> {
  if (llmDisabled()) return null;
  if (!(await withinDailyBudget())) return null;
  const key = process.env.AZURE_OPENAI_API_KEY;
  const endpoint = (process.env.AZURE_OPENAI_ENDPOINT ?? "").replace(/\/$/, "");
  const apiVersion = process.env.AZURE_OPENAI_API_VERSION ?? "2024-05-01-preview";
  if (!key || !endpoint) return null;

  const model = opts.model ?? process.env.AZURE_OPENAI_MODEL ?? "gpt-5.1";
  const url = `${endpoint}/openai/deployments/${encodeURIComponent(model)}/chat/completions?api-version=${encodeURIComponent(apiVersion)}`;

  const dataUrl = `data:${mime};base64,${imageBase64}`;
  const messages: Array<{ role: string; content: unknown }> = [];
  if (opts.system) messages.push({ role: "system", content: opts.system });
  messages.push({
    role: "user",
    content: [
      { type: "text", text: userPrompt },
      { type: "image_url", image_url: { url: dataUrl } },
    ],
  });

  const isReasoningModel = /^(gpt-5|o1|o3|o4)/i.test(model);
  const requestedMax = opts.maxTokens ?? 400;
  const effectiveMax = isReasoningModel ? Math.max(requestedMax, 1024) : requestedMax;
  const body: Record<string, unknown> = {
    messages,
    max_completion_tokens: effectiveMax,
  };
  if (supportsCustomTemperature(model)) {
    body.temperature = opts.temperature ?? 0;
  }
  if (opts.jsonResponse) {
    body.response_format = { type: "json_object" };
  }

  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), opts.timeoutMs ?? 45_000);
  try {
    const res = await fetch(url, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json", "api-key": key },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      console.error(`[azure-openai vision] HTTP ${res.status}: ${errBody.slice(0, 300)}`);
      return null;
    }
    const data = (await res.json()) as ChatCompletionResponse;
    const text = data.choices?.[0]?.message?.content?.trim();
    if (opts.onUsage && data.usage) {
      const u: ClaudeUsage = {
        prompt_tokens: Number(data.usage.prompt_tokens ?? 0),
        completion_tokens: Number(data.usage.completion_tokens ?? 0),
        total_tokens: Number(data.usage.total_tokens ?? 0),
      };
      try { opts.onUsage(u, model); } catch { /* ignore */ }
    }
    return text || null;
  } catch (e) {
    console.error(`[azure-openai vision] call failed: ${(e as Error).message}`);
    return null;
  } finally {
    clearTimeout(t);
  }
}

/** Strip code-fences and pull the first balanced JSON object out of a model reply. */
export function extractJson<T = unknown>(raw: string | null): T | null {
  if (!raw) return null;
  const cleaned = raw.replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
  try { return JSON.parse(cleaned) as T; } catch { /* fallthrough */ }
  const m = cleaned.match(/\{[\s\S]*\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]) as T; } catch { return null; }
}
