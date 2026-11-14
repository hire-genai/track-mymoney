import { NextResponse } from "next/server";
import { ensureSchema, sql } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  const { id: rawId } = await params;
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid id", code: "BAD_ID" }, { status: 400 });
  }

  try { await ensureSchema(); }
  catch (e) {
    console.error("DB schema error", e);
    return NextResponse.json({ error: "Database not configured", code: "DB_UNAVAILABLE" }, { status: 500 });
  }

  const q = sql();
  const rows = (await q`
    DELETE FROM manual_transactions
    WHERE id = ${id} AND user_id = ${user.id}
    RETURNING id
  `) as unknown as Array<{ id: number }>;

  if (rows.length === 0) {
    return NextResponse.json({ error: "Not found", code: "NOT_FOUND" }, { status: 404 });
  }
  return NextResponse.json({ ok: true, id });
}
