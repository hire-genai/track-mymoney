import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, sql } from "@/lib/db";

interface PatchBody {
  action?: "read" | "dismiss";
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const { id: idStr } = await params;
  const id = Number(idStr);
  if (!Number.isFinite(id)) return NextResponse.json({ error: "bad_id" }, { status: 400 });

  let body: PatchBody = {};
  try {
    body = (await req.json()) as PatchBody;
  } catch {
    // empty body treated as dismiss
  }
  const action = body.action ?? "dismiss";

  await ensureSchema();
  const q = sql();

  if (action === "read") {
    await q`
      UPDATE notifications
      SET read_at = COALESCE(read_at, NOW())
      WHERE id = ${id} AND user_id = ${user.id}
    `;
  } else {
    await q`
      UPDATE notifications
      SET dismissed_at = NOW()
      WHERE id = ${id} AND user_id = ${user.id}
    `;
  }

  return NextResponse.json({ ok: true });
}
