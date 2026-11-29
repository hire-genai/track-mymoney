import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { checkDocQuota, checkLlmBudget } from "@/lib/plans";

/**
 * Return the signed-in user's current quota usage for the profile meter
 * and the admin per-user row. Shape kept flat so the UI can render it
 * without any further massaging.
 */
export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }
  const [stmt, rcpt, llm] = await Promise.all([
    checkDocQuota(user.id, "statement"),
    checkDocQuota(user.id, "receipt"),
    checkLlmBudget(user.id),
  ]);
  return NextResponse.json({
    ok: true,
    plan: stmt.plan,
    statements: { used: stmt.used, limit: stmt.limit, ok: stmt.ok },
    receipts:   { used: rcpt.used, limit: rcpt.limit, ok: rcpt.ok },
    llmBudget:  { usedUsd: llm.usedUsd, limitUsd: llm.limitUsd, ok: llm.ok },
    resetsAt: stmt.resetsAt,
  });
}
