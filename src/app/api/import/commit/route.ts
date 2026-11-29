import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureSchema, sql } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { allowedCategories, formatMonth } from "@/lib/import/utils";
import { checkDocQuota, checkLlmBudget } from "@/lib/plans";

const rowSchema = z.object({
  isoDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  date: z.string().min(1).max(10),
  particulars: z.string().min(1).max(300),
  amount: z.number().positive(),
  type: z.enum(["credit", "debit"]),
  category: z.string().min(1).max(100),
});

const unparsedRowSchema = z.object({
  isoDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  rawText: z.string().min(1).max(300),
  reason: z.string().min(1).max(200),
});

const bodySchema = z.object({
  person: z.enum(["A", "B"]),
  filename: z.string().min(1).max(300),
  mime: z.string().min(1).max(100),
  transactions: z.array(rowSchema).min(1).max(3000),
  unparsed: z.array(unparsedRowSchema).max(500).optional(),
  kind: z.enum(["statement", "receipt"]).optional(),
});

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Unauthorized", code: "UNAUTHORIZED" },
      { status: 401 },
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body", code: "BAD_JSON" },
      { status: 400 },
    );
  }

  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payload", code: "BAD_PAYLOAD", detail: parsed.error.message },
      { status: 400 },
    );
  }
  const { person, filename, mime, transactions, unparsed, kind = "statement" } = parsed.data;

  // Plan-based quota gate. Idempotent re-uploads of the same file hash don't
  // count against the limit (they hit ON CONFLICT DO UPDATE below); the first-
  // pass gate is a soft cap keyed on kind.
  const quota = await checkDocQuota(user.id, kind);
  if (!quota.ok) {
    return NextResponse.json(
      {
        error: "Upload quota reached",
        code: "QUOTA_EXCEEDED",
        kind: quota.kind === "receipt" ? "receipts" : "statements",
        detail: `Your ${quota.plan.replace("_", " ")} plan allows ${quota.limit} ${quota.kind === "receipt" ? "receipt" : "statement"}${quota.limit === 1 ? "" : "s"}${quota.plan === "free" && quota.kind === "statement" ? " total" : " per 30 days"}. You've used ${quota.used}. Upgrade to add more.`,
        plan: quota.plan,
        used: quota.used,
        limit: quota.limit,
        resetsAt: quota.resetsAt,
      },
      { status: 402 },
    );
  }

  // Per-user LLM $ budget gate — same pattern as parse.
  const llm = await checkLlmBudget(user.id);
  if (!llm.ok) {
    return NextResponse.json(
      {
        error: "LLM budget exhausted",
        code: "QUOTA_EXCEEDED",
        kind: "llm_budget",
        detail: `AI parsing has reached your monthly $ cap ($${(llm.limitUsd ?? 0).toFixed(2)}). Resets soon or upgrade.`,
        plan: llm.plan,
        used: llm.usedUsd,
        limit: llm.limitUsd,
        resetsAt: llm.resetsAt,
      },
      { status: 402 },
    );
  }

  const allowed = new Set(allowedCategories());
  const normalized = transactions.map((row) => {
    const category = allowed.has(row.category)
      ? row.category
      : row.type === "credit"
        ? "Other income"
        : "Miscellaneous";
    const d = new Date(row.isoDate);
    const month = Number.isNaN(d.getTime()) ? "Unknown" : formatMonth(d);
    return {
      isoDate: row.isoDate,
      date: row.date,
      month,
      particulars: row.particulars,
      amount: row.amount,
      type: row.type,
      category,
    };
  });

  // Statement-level fingerprint — the whole file's extracted content.
  // Lets us re-import the same statement idempotently (replaces the prior row).
  const fingerprintSource = `${person}|${filename}|${normalized
    .map((r) => `${r.isoDate}|${r.amount}|${r.particulars}|${r.type}`)
    .join("\n")}`;
  const fileHash = createHash("sha256").update(fingerprintSource).digest("hex");

  try {
    await ensureSchema();
  } catch (e) {
    console.error("DB schema error", e);
    return NextResponse.json(
      { error: "Database not configured. Set DATABASE_URL.", code: "DB_UNAVAILABLE" },
      { status: 500 },
    );
  }

  const q = sql();
  const jsonBody = JSON.stringify(normalized);
  const unparsedWithMonth = (unparsed ?? []).map((u) => {
    const d = new Date(u.isoDate);
    const month = Number.isNaN(d.getTime()) ? "Unknown" : formatMonth(d);
    return { ...u, month };
  });
  const unparsedJson = JSON.stringify(unparsedWithMonth);

  // ON CONFLICT handles the idempotent re-upload — same file by the same user
  // overwrites the earlier row rather than creating a duplicate statement.
  const rows = (await q`
    INSERT INTO imports (user_id, person, filename, mime, row_count, transactions, unparsed, file_hash, kind)
    VALUES (
      ${user.id},
      ${person},
      ${filename},
      ${mime},
      ${normalized.length},
      ${jsonBody}::jsonb,
      ${unparsedJson}::jsonb,
      ${fileHash},
      ${kind}
    )
    ON CONFLICT (user_id, file_hash)
    WHERE file_hash IS NOT NULL
    DO UPDATE SET
      person = EXCLUDED.person,
      filename = EXCLUDED.filename,
      mime = EXCLUDED.mime,
      row_count = EXCLUDED.row_count,
      transactions = EXCLUDED.transactions,
      unparsed = EXCLUDED.unparsed,
      kind = EXCLUDED.kind,
      deleted_at = NULL,
      created_at = NOW()
    RETURNING id, (xmax = 0) AS inserted
  `) as unknown as Array<{ id: number; inserted: boolean }>;

  const importId = rows[0]?.id;
  const wasInsert = rows[0]?.inserted === true;

  return NextResponse.json({
    ok: true,
    importId,
    inserted: wasInsert ? normalized.length : 0,
    updated: wasInsert ? 0 : normalized.length,
    skipped: 0,
    rowCount: normalized.length,
  });
}
