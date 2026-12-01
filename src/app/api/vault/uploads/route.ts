import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, sql } from "@/lib/db";
import { getHouseholdContext } from "@/lib/assets";

const UPLOAD_ID_KEY = "__sourceUploadId";

const createSchema = z.object({
  id: z.string().min(1).max(80),
  filename: z.string().min(1).max(255),
  size: z.number().int().nonnegative().default(0),
  entryCount: z.number().int().nonnegative().default(0),
  personCount: z.number().int().nonnegative().default(0),
});

/**
 * List every Asset Vault CSV import record in the household. Shared across
 * both partners — but delete is only allowed by the user who created the
 * record (enforced in DELETE).
 */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const ctx = await getHouseholdContext(user.id);
  if (ctx.access === "none") {
    return NextResponse.json({ ok: true, uploads: [], viewerId: user.id });
  }

  await ensureSchema();
  const q = sql();
  const rows = (await q`
    SELECT u.id, u.filename, u.size, u.entry_count, u.person_count, u.uploaded_at,
           u.uploaded_by, COALESCE(usr.email, '') AS uploader_email
    FROM asset_vault_uploads u
    LEFT JOIN users usr ON usr.id = u.uploaded_by
    WHERE u.household_owner_id = ${ctx.ownerId}
    ORDER BY u.uploaded_at DESC
  `) as unknown as Array<{
    id: string; filename: string; size: number; entry_count: number;
    person_count: number; uploaded_at: string; uploaded_by: number; uploader_email: string;
  }>;

  return NextResponse.json({
    ok: true,
    viewerId: user.id,
    uploads: rows.map((r) => ({
      id: r.id,
      filename: r.filename,
      size: r.size,
      entryCount: r.entry_count,
      personCount: r.person_count,
      uploadedAt: r.uploaded_at,
      uploadedBy: r.uploaded_by,
      uploaderEmail: r.uploader_email,
    })),
  });
}

export async function POST(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const ctx = await getHouseholdContext(user.id);
  if (ctx.access !== "edit") {
    return NextResponse.json({ error: "Read-only access", code: "READ_ONLY" }, { status: 403 });
  }

  const payload = await request.json().catch(() => ({}));
  const parsed = createSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload", code: "BAD_PAYLOAD" }, { status: 400 });
  }

  await ensureSchema();
  const q = sql();
  await q`
    INSERT INTO asset_vault_uploads (id, household_owner_id, uploaded_by, filename, size, entry_count, person_count)
    VALUES (${parsed.data.id}, ${ctx.ownerId}, ${user.id}, ${parsed.data.filename},
            ${parsed.data.size}, ${parsed.data.entryCount}, ${parsed.data.personCount})
    ON CONFLICT (id) DO NOTHING
  `;
  return NextResponse.json({ ok: true });
}

/**
 * Delete an upload and cascade-remove every asset_entries row it created.
 * Only the user who uploaded it can delete it — the partner sees the row
 * but cannot remove it.
 */
export async function DELETE(request: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const ctx = await getHouseholdContext(user.id);
  if (ctx.access === "none") {
    return NextResponse.json({ error: "Read-only access", code: "READ_ONLY" }, { status: 403 });
  }

  const url = new URL(request.url);
  const uploadId = url.searchParams.get("uploadId");
  if (!uploadId) {
    return NextResponse.json({ error: "Missing uploadId", code: "BAD_PAYLOAD" }, { status: 400 });
  }

  const q = sql();
  // Look up the record first so we can verify the viewer uploaded it.
  const rows = (await q`
    SELECT uploaded_by FROM asset_vault_uploads
    WHERE id = ${uploadId} AND household_owner_id = ${ctx.ownerId}
    LIMIT 1
  `) as unknown as Array<{ uploaded_by: number }>;

  if (rows.length === 0) {
    return NextResponse.json({ error: "Upload not found", code: "NOT_FOUND" }, { status: 404 });
  }
  if (rows[0].uploaded_by !== user.id) {
    return NextResponse.json({
      error: "Only the person who uploaded this file can delete it.",
      code: "NOT_UPLOADER",
    }, { status: 403 });
  }

  const removed = (await q`
    DELETE FROM asset_entries
    WHERE household_owner_id = ${ctx.ownerId}
      AND data ->> ${UPLOAD_ID_KEY} = ${uploadId}
    RETURNING id
  `) as unknown as Array<{ id: number }>;

  await q`DELETE FROM asset_vault_uploads WHERE id = ${uploadId} AND household_owner_id = ${ctx.ownerId}`;

  return NextResponse.json({ ok: true, entriesRemoved: removed.length });
}
