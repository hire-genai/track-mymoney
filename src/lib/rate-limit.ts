import { ensureSchema, sql } from "./db";

/**
 * Postgres-backed fixed-window rate limiter.
 *
 * Why Postgres: Vercel invocations don't share memory, so an in-process
 * Map misses most hits. Neon is already the source of truth for this app
 * and the per-check overhead (one UPSERT + one aggregate SELECT) is
 * sub-millisecond at our scale.
 *
 * Window is fixed on wall-clock seconds (not sliding) — simple, cheap, and
 * good enough to stop scripted abuse. For stricter guarantees we'd move to
 * a token bucket backed by Redis; not worth it for this app size.
 */
export interface RateLimitResult {
  ok: boolean;
  remaining: number;
  retryAfterSeconds: number;
  limit: number;
}

/**
 * Attempts to record one hit against `key` and returns whether it's allowed.
 * `max` hits per `windowSeconds` rolling window (summed across all buckets
 * whose start falls within the window).
 */
export async function checkRateLimit(
  key: string,
  max: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  if (max <= 0 || windowSeconds <= 0) {
    return { ok: true, remaining: max, retryAfterSeconds: 0, limit: max };
  }

  await ensureSchema();
  const q = sql();

  // Bucket at 1-second granularity — enough resolution without blowing up
  // the table. The sum query covers the whole window.
  const bucket = new Date(Math.floor(Date.now() / 1000) * 1000);

  // Upsert the bucket: +1 hit.
  await q`
    INSERT INTO rate_limit_hits (bucket_key, bucket_start, hits)
    VALUES (${key}, ${bucket.toISOString()}, 1)
    ON CONFLICT (bucket_key, bucket_start) DO UPDATE SET hits = rate_limit_hits.hits + 1
  `;

  // Sum hits across the window.
  const rows = (await q`
    SELECT COALESCE(SUM(hits), 0)::int AS total
    FROM rate_limit_hits
    WHERE bucket_key = ${key}
      AND bucket_start > NOW() - (${windowSeconds} || ' seconds')::interval
  `) as unknown as Array<{ total: number }>;
  const total = rows[0]?.total ?? 0;

  // Opportunistic cleanup: ~1% chance per call, prune anything older than
  // the longest window we care about (keep 1h buffer).
  if (Math.random() < 0.01) {
    void q`DELETE FROM rate_limit_hits WHERE bucket_start < NOW() - INTERVAL '1 hour'`.catch(() => undefined);
  }

  const remaining = Math.max(0, max - total);
  return {
    ok: total <= max,
    remaining,
    retryAfterSeconds: total > max ? windowSeconds : 0,
    limit: max,
  };
}

/**
 * Pulls a best-effort client IP from standard proxy headers. Returns
 * "unknown" when none are present (local/dev). On Vercel, `x-forwarded-for`
 * is populated; the first entry is the client.
 */
export function clientIp(request: Request): string {
  const xff = request.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const real = request.headers.get("x-real-ip");
  if (real) return real.trim();
  const cf = request.headers.get("cf-connecting-ip");
  if (cf) return cf.trim();
  return "unknown";
}

/**
 * Wraps `checkRateLimit` with a standard 429 response shape so routes can
 * early-return on limit hits.
 */
export function rateLimitedResponse(result: RateLimitResult): Response {
  return new Response(
    JSON.stringify({
      error: "Too many requests",
      code: "RATE_LIMITED",
      detail: `Please wait ${result.retryAfterSeconds}s before retrying.`,
    }),
    {
      status: 429,
      headers: {
        "content-type": "application/json",
        "retry-after": String(result.retryAfterSeconds),
        "x-ratelimit-limit": String(result.limit),
        "x-ratelimit-remaining": String(result.remaining),
      },
    },
  );
}
