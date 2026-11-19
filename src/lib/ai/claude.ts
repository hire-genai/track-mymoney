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

export interface ClaudeOptions {
  system?: string;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  model?: string;
  jsonResponse?: boolean;
}

interface ChatChoice {
  message?: { role?: string; content?: string | null };
  finish_reason?: string;
}
interface ChatCompletionResponse {
  choices?: ChatChoice[];
  error?: { message?: string; code?: string };
}

export function claudeConfigured(): boolean {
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
    return text || null;
  } catch (e) {
    console.error(`[azure-openai] call failed: ${(e as Error).message}`);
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
