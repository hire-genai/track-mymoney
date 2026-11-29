import "server-only";
import { ensureSchema, sql } from "@/lib/db";
import { estimateCostUsd, type ClaudeUsage } from "./claude";

export interface UsageLogInput {
  userId: number | null;
  feature: string;
  model: string;
  usage: ClaudeUsage;
  calls?: number;
}

/**
 * Persist a single LLM usage event. Fire-and-forget — logging failures must
 * never block the user-facing request, so errors are swallowed.
 */
export async function logLlmUsage(input: UsageLogInput): Promise<void> {
  try {
    await ensureSchema();
    const q = sql();
    const cost = estimateCostUsd(input.usage);
    await q`
      INSERT INTO llm_usage (user_id, feature, model, prompt_tokens, completion_tokens, total_tokens, cost_usd, calls)
      VALUES (${input.userId}, ${input.feature}, ${input.model},
              ${input.usage.prompt_tokens}, ${input.usage.completion_tokens}, ${input.usage.total_tokens},
              ${cost}, ${input.calls ?? 1})
    `;
  } catch (e) {
    console.error(`[llm-usage] insert failed: ${(e as Error).message}`);
  }
}
