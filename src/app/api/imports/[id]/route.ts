import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { ensureSchema, sql } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export async function DELETE(
  _request: Request,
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
  const importId = Number(rawId);
  if (!Number.isInteger(importId) || importId <= 0) {
    return NextResponse.json(
      { error: "Invalid import id", code: "BAD_ID" },
      { status: 400 },
    );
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
  // Soft-delete: flag the row so quota counters still see it. All data-plane
  // reads filter on deleted_at IS NULL so the transactions disappear from the
  // user's dashboard, but the user can't cheat the quota by deleting & reuploading.
  const rows = (await q`
    UPDATE imports
    SET deleted_at = NOW()
    WHERE id = ${importId} AND user_id = ${user.id} AND deleted_at IS NULL
    RETURNING id
  `) as unknown as Array<{ id: number }>;

  if (rows.length === 0) {
    return NextResponse.json(
      { error: "Statement not found", code: "NOT_FOUND" },
      { status: 404 },
    );
  }

  revalidatePath("/dashboard", "layout");
  return NextResponse.json({ ok: true, deletedId: importId });
}
