import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureSchema, sql } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { allowedCategories } from "@/lib/import/utils";

const tagSchema = z.object({
  action: z.literal("tag"),
  category: z.string().min(1).max(100),
  type: z.enum(["credit", "debit"]),
  amount: z.number().positive().finite(),
  particulars: z.string().min(1).max(280),
  isoDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
const ignoreSchema = z.object({ action: z.literal("ignore") });
const bodySchema = z.union([tagSchema, ignoreSchema]);

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string; index: string }> },
) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });

  const { id, index: indexStr } = await params;
  const importId = Number(id);
  const index = Number(indexStr);
  if (!Number.isInteger(importId) || importId <= 0 || !Number.isInteger(index) || index < 0) {
    return NextResponse.json({ error: "Invalid id/index", code: "BAD_ID" }, { status: 400 });
  }

  let payload: unknown;
  try { payload = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON", code: "BAD_JSON" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload", code: "BAD_PAYLOAD", detail: parsed.error.message }, { status: 400 });
  }

  if (parsed.data.action === "tag") {
    const allowed = new Set(allowedCategories());
    if (!allowed.has(parsed.data.category)) {
      return NextResponse.json({ error: "Unknown category", code: "BAD_CATEGORY" }, { status: 400 });
    }
  }

  await ensureSchema();
  const q = sql();

  const rows = (await q`
    SELECT transactions, unparsed FROM imports
    WHERE id = ${importId} AND user_id = ${user.id} AND deleted_at IS NULL
  `) as unknown as Array<{ transactions: unknown; unparsed: unknown }>;
  if (rows.length === 0) {
    return NextResponse.json({ error: "Import not found", code: "NOT_FOUND" }, { status: 404 });
  }
  const txns = Array.isArray(rows[0].transactions) ? (rows[0].transactions as Array<Record<string, unknown>>) : [];
  const unparsed = Array.isArray(rows[0].unparsed) ? (rows[0].unparsed as Array<Record<string, unknown>>) : [];
  if (index >= unparsed.length) {
    return NextResponse.json({ error: "Parked row not found", code: "NOT_FOUND" }, { status: 404 });
  }

  if (parsed.data.action === "tag") {
    const { isoDate, particulars, amount, type, category } = parsed.data;
    const [, mm, dd] = isoDate.split("-");
    const d = new Date(isoDate);
    const monthName = Number.isNaN(d.getTime())
      ? "Unknown"
      : `${["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][d.getUTCMonth()]} ${d.getUTCFullYear()}`;
    txns.push({ isoDate, date: `${dd}-${mm}`, month: monthName, particulars, amount, type, category });
  }
  unparsed.splice(index, 1);

  await q`
    UPDATE imports
    SET transactions = ${JSON.stringify(txns)}::jsonb,
        unparsed     = ${JSON.stringify(unparsed)}::jsonb,
        row_count    = ${txns.length}
    WHERE id = ${importId} AND user_id = ${user.id} AND deleted_at IS NULL
  `;

  return NextResponse.json({
    ok: true,
    action: parsed.data.action,
    remainingUnparsed: unparsed.length,
    transactionCount: txns.length,
  });
}
