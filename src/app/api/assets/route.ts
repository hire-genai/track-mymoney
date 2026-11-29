import { NextResponse } from "next/server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, sql } from "@/lib/db";
import { getHouseholdContext } from "@/lib/assets";

const upsertSchema = z.object({
  id: z.number().int().positive().optional(),
  kind: z.string().min(1).max(40),
  personLabel: z.string().max(80).optional().default(""),
  data: z.record(z.string(), z.unknown()),
});

const deleteSchema = z.object({ id: z.number().int().positive() });

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  const ctx = await getHouseholdContext(user.id);
  if (ctx.access === "none") {
    return NextResponse.json({ ok: true, entries: [], access: "none" });
  }
  const q = sql();
  const rows = (await q`
    SELECT id, kind, person_label, data, updated_at
    FROM asset_entries
    WHERE household_owner_id = ${ctx.ownerId}
    ORDER BY id DESC
  `) as unknown as Array<{ id: number; kind: string; person_label: string; data: unknown; updated_at: string }>;
  return NextResponse.json({
    ok: true,
    access: ctx.access,
    ownerId: ctx.ownerId,
    viewerIsPartner: ctx.viewerIsPartner,
    entries: rows.map((r) => ({ id: r.id, kind: r.kind, personLabel: r.person_label, data: r.data, updatedAt: r.updated_at })),
  });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  const ctx = await getHouseholdContext(user.id);
  if (ctx.access !== "edit") {
    return NextResponse.json({ error: "Read-only access", code: "READ_ONLY" }, { status: 403 });
  }
  const payload = await request.json().catch(() => ({}));
  const parsed = upsertSchema.safeParse(payload);
  if (!parsed.success) return NextResponse.json({ error: "Invalid payload", code: "BAD_PAYLOAD" }, { status: 400 });

  await ensureSchema();
  const q = sql();
  const dataJson = JSON.stringify(parsed.data.data);
  if (parsed.data.id) {
    const rows = (await q`
      UPDATE asset_entries
      SET kind = ${parsed.data.kind},
          person_label = ${parsed.data.personLabel ?? ""},
          data = ${dataJson}::jsonb,
          updated_at = NOW(),
          updated_by = ${user.id}
      WHERE id = ${parsed.data.id} AND household_owner_id = ${ctx.ownerId}
      RETURNING id
    `) as unknown as Array<{ id: number }>;
    return NextResponse.json({ ok: true, id: rows[0]?.id ?? parsed.data.id });
  }
  const rows = (await q`
    INSERT INTO asset_entries (household_owner_id, kind, person_label, data, updated_by)
    VALUES (${ctx.ownerId}, ${parsed.data.kind}, ${parsed.data.personLabel ?? ""}, ${dataJson}::jsonb, ${user.id})
    RETURNING id
  `) as unknown as Array<{ id: number }>;
  return NextResponse.json({ ok: true, id: rows[0]?.id });
}

export async function DELETE(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  const ctx = await getHouseholdContext(user.id);
  if (ctx.access !== "edit") {
    return NextResponse.json({ error: "Read-only access", code: "READ_ONLY" }, { status: 403 });
  }
  const payload = await request.json().catch(() => ({}));
  const parsed = deleteSchema.safeParse(payload);
  if (!parsed.success) return NextResponse.json({ error: "Invalid id", code: "BAD_PAYLOAD" }, { status: 400 });
  const q = sql();
  await q`DELETE FROM asset_entries WHERE id = ${parsed.data.id} AND household_owner_id = ${ctx.ownerId}`;
  revalidatePath("/dashboard", "layout");
  return NextResponse.json({ ok: true });
}
