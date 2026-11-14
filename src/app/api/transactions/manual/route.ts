import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureSchema, sql } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { allowedCategories, monthLabelFromIso } from "@/lib/import/utils";

const bodySchema = z.object({
  person: z.enum(["A", "B"]),
  isoDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  category: z.string().min(1).max(120),
  type: z.enum(["credit", "debit"]).default("debit"),
  amount: z.number().positive().finite(),
  particulars: z.string().min(1).max(280),
});

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  let payload: unknown;
  try { payload = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON body", code: "BAD_JSON" }, { status: 400 }); }

  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payload", code: "BAD_PAYLOAD", detail: parsed.error.message },
      { status: 400 },
    );
  }

  const allowed = new Set(allowedCategories());
  if (!allowed.has(parsed.data.category)) {
    return NextResponse.json({ error: "Unknown category", code: "BAD_CATEGORY" }, { status: 400 });
  }

  try { await ensureSchema(); }
  catch (e) {
    console.error("DB schema error", e);
    return NextResponse.json({ error: "Database not configured", code: "DB_UNAVAILABLE" }, { status: 500 });
  }

  const { person, isoDate, category, type, amount, particulars } = parsed.data;
  const month = monthLabelFromIso(isoDate);
  const [, mm, dd] = isoDate.split("-");
  const dateDisplay = `${dd}-${mm}`;

  const q = sql();
  const rows = (await q`
    INSERT INTO manual_transactions
      (user_id, person, month, iso_date, date_display, particulars, category, type, amount)
    VALUES
      (${user.id}, ${person}, ${month}, ${isoDate}, ${dateDisplay}, ${particulars}, ${category}, ${type}, ${amount})
    RETURNING id
  `) as unknown as Array<{ id: number }>;

  const dbId = rows[0]?.id;
  if (!dbId) {
    return NextResponse.json({ error: "Insert failed", code: "DB_ERROR" }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    transaction: {
      id: `manual-${dbId}`,
      date: dateDisplay,
      particulars,
      amount,
      type,
      category,
      month,
      person,
    },
  });
}
