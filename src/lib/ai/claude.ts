import "server-only";

/**
 * Minimal Anthropic Messages client pointed at Azure AI Foundry's
 * Claude passthrough endpoint. Reads:
 *   ANTHROPIC_FOUNDRY_BASE_URL   e.g. https://<resource>.services.ai.azure.com/anthropic
 *   ANTHROPIC_FOUNDRY_API_KEY    Azure Foundry key
 *   ANTHROPIC_DEFAULT_SONNET_MODEL
 */

export interface ClaudeOptions {
  system?: string;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  model?: string;
  jsonResponse?: boolean;
}

interface MessagesResponse {
  content?: Array<{ type: string; text?: string }>;
  error?: { message?: string; type?: string };
}

export function claudeConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_FOUNDRY_API_KEY && process.env.ANTHROPIC_FOUNDRY_BASE_URL);
}

export async function callClaude(userPrompt: string, opts: ClaudeOptions = {}): Promise<string | null> {
  const key = process.env.ANTHROPIC_FOUNDRY_API_KEY;
  const baseUrl = (process.env.ANTHROPIC_FOUNDRY_BASE_URL ?? "").replace(/\/$/, "");
  if (!key || !baseUrl) return null;

  const model = opts.model ?? process.env.ANTHROPIC_DEFAULT_SONNET_MODEL ?? "claude-sonnet-4-6";
  const url = `${baseUrl}/v1/messages`;

  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), opts.timeoutMs ?? 55_000);
  try {
    const res = await fetch(url, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "x-api-key": key,
        "api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model,
        max_tokens: opts.maxTokens ?? 4000,
        temperature: opts.temperature ?? 0,
        system: opts.system,
        messages: [{ role: "user", content: userPrompt }],
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      console.error(`[claude] HTTP ${res.status} ${url}: ${body.slice(0, 200)}`);
      return null;
    }
    const data = (await res.json()) as MessagesResponse;
    const text = data.content?.filter((b) => b.type === "text").map((b) => b.text ?? "").join("\n").trim();
    return text || null;
  } catch (e) {
    console.error(`[claude] call failed: ${(e as Error).message}`);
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
