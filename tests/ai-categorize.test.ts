import { test } from "node:test";
import assert from "node:assert/strict";
import { aiCategorize, type AiTxn } from "../src/lib/import/ai-categorize";

const SAMPLE_TXNS: AiTxn[] = [
  { isoDate: "2026-09-01", particulars: "ZEPTO/HDFC", amount: 68, type: "debit" },
  { isoDate: "2026-09-02", particulars: "MYJIO/HDFC", amount: 706, type: "debit" },
  { isoDate: "2026-09-03", particulars: "SALARY ACME", amount: 50000, type: "credit" },
];

async function withoutClaude(fn: () => Promise<void>): Promise<void> {
  const savedKey = process.env.ANTHROPIC_FOUNDRY_API_KEY;
  const savedUrl = process.env.ANTHROPIC_FOUNDRY_BASE_URL;
  delete process.env.ANTHROPIC_FOUNDRY_API_KEY;
  delete process.env.ANTHROPIC_FOUNDRY_BASE_URL;
  try {
    await fn();
  } finally {
    if (savedKey !== undefined) process.env.ANTHROPIC_FOUNDRY_API_KEY = savedKey;
    if (savedUrl !== undefined) process.env.ANTHROPIC_FOUNDRY_BASE_URL = savedUrl;
  }
}

test("aiCategorize returns empty array for empty input", async () => {
  const debug: string[] = [];
  const out = await aiCategorize([], debug);
  assert.equal(out.length, 0);
});

test("aiCategorize falls back to keyword rules when Claude is not configured and flags every row", async () => {
  await withoutClaude(async () => {
    const debug: string[] = [];
    const out = await aiCategorize(SAMPLE_TXNS, debug);
    assert.equal(out.length, SAMPLE_TXNS.length);
    for (const row of out) {
      assert.equal(row.fallback, true, `expected fallback flag on ${row.particulars}`);
      assert.ok(row.category && typeof row.category === "string", `category assigned for ${row.particulars}`);
    }
    assert.ok(
      debug.some((d) => d.includes("Claude not configured")),
      "debug log mentions Claude not configured",
    );
  });
});

test("aiCategorize preserves input order", async () => {
  await withoutClaude(async () => {
    const debug: string[] = [];
    const out = await aiCategorize(SAMPLE_TXNS, debug);
    for (let i = 0; i < SAMPLE_TXNS.length; i++) {
      assert.equal(out[i].particulars, SAMPLE_TXNS[i].particulars);
      assert.equal(out[i].isoDate, SAMPLE_TXNS[i].isoDate);
      assert.equal(out[i].amount, SAMPLE_TXNS[i].amount);
      assert.equal(out[i].type, SAMPLE_TXNS[i].type);
    }
  });
});
