import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureSchema, sql } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { allowedCategories } from "@/lib/import/utils";

const patchSchema = z.object({
  category: z.string().min(1).max(100).optional(),
  type: z.enum(["credit", "debit"]).optional(),
  amount: z.number().nonnegative().finite().optional(),
  particulars: z.string().max(280).optional(),
  isoDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
}).refine((v) => Object.keys(v).length > 0, { message: "no fields to update" });

/**
 * The composite id looks like `{importId}-{index}` where importId points at
 * imports.id and index is the position inside imports.transactions JSONB array.
 */
function parseCompositeId(raw: string): { importId: number; index: number } | null {
  const [a, b] = raw.split("-");
  const importId = Number(a);
  const index = Number(b);
  if (!Number.isInteger(importId) || importId <= 0) return null;
  if (!Number.isInteger(index) || index < 0) return null;
  return { importId, index };
}

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json(
      { error: "Unauthorized", code: "UNAUTHORIZED" },
      { status: 401 },
    );
  }

  const { id: rawId } = await params;
  const parsedId = parseCompositeId(rawId);
  if (!parsedId) {
    return NextResponse.json(
      { error: "Invalid transaction id", code: "BAD_ID" },
      { status: 400 },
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

  const parsed = patchSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payload", code: "BAD_PAYLOAD", detail: parsed.error.message },
      { status: 400 },
    );
  }

  if (parsed.data.category !== undefined) {
    const allowed = new Set(allowedCategories());
    if (!allowed.has(parsed.data.category)) {
      return NextResponse.json(
        { error: "Unknown category", code: "BAD_CATEGORY" },
        { status: 400 },
      );
    }
  }

  try {
    await ensureSchema();
  } catch (e) {
    console.error("DB schema error", e);
    return NextResponse.json(
      { error: "Database not configured", code: "DB_UNAVAILABLE" },
      { status: 500 },
    );
  }

  const q = sql();

  const { importId, index } = parsedId;
  const updates: Record<string, unknown> = {};
  if (parsed.data.category !== undefined) updates.category = parsed.data.category;
  if (parsed.data.type !== undefined) updates.type = parsed.data.type;
  if (parsed.data.amount !== undefined) updates.amount = parsed.data.amount;
  if (parsed.data.particulars !== undefined) updates.particulars = parsed.data.particulars;
  if (parsed.data.isoDate !== undefined) {
    updates.isoDate = parsed.data.isoDate;
    const [, mm, dd] = parsed.data.isoDate.split("-");
    updates.date = `${dd}-${mm}`;
  }

  // Read-modify-write. The Neon tagged-template client has no dynamic query
  // builder, and jsonb's `||` concat returns NULL when either side is empty,
  // so we fetch the array, patch the row in JS, write it back whole.
  const current = (await q`
    SELECT transactions FROM imports
    WHERE id = ${importId} AND user_id = ${user.id} AND deleted_at IS NULL
  `) as unknown as Array<{ transactions: unknown }>;

  if (current.length === 0) {
    return NextResponse.json({ error: "Import not found", code: "NOT_FOUND" }, { status: 404 });
  }
  const arr = Array.isArray(current[0].transactions) ? (current[0].transactions as Array<Record<string, unknown>>) : [];
  if (index >= arr.length) {
    return NextResponse.json({ error: "Transaction not found", code: "NOT_FOUND" }, { status: 404 });
  }
  arr[index] = { ...arr[index], ...updates };
  const nextJson = JSON.stringify(arr);

  const rows = (await q`
    UPDATE imports
    SET transactions = ${nextJson}::jsonb
    WHERE id = ${importId} AND user_id = ${user.id} AND deleted_at IS NULL
    RETURNING id
  `) as unknown as Array<{ id: number }>;

  if (rows.length === 0) {
    return NextResponse.json(
      { error: "Transaction not found", code: "NOT_FOUND" },
      { status: 404 },
    );
  }

  return NextResponse.json({
    ok: true,
    transaction: { id: `${importId}-${index}`, ...updates },
  });
}
