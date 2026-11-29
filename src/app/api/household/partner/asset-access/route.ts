import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureSchema, sql } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

const bodySchema = z.object({ access: z.enum(["view", "edit", "none"]) });

/**
 * Initiator-only toggle. Changes the partner's Asset Vault access level
 * after the invite was accepted — without issuing a new invite. The partner
 * will see the change on next request (no live websocket).
 */
export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  const payload = await request.json().catch(() => ({}));
  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) return NextResponse.json({ error: "Invalid access", code: "BAD_PAYLOAD" }, { status: 400 });

  await ensureSchema();
  const q = sql();
  const next = parsed.data.access;

  // Accepted partnership → update the Initiator's users row.
  const accepted = (await q`
    SELECT 1 FROM partner_invites
    WHERE from_user_id = ${user.id}
      AND accepted_at IS NOT NULL
      AND revoked_at IS NULL
    LIMIT 1
  `) as unknown as Array<{ "?column?": number }>;
  if (accepted.length > 0) {
    await q`UPDATE users SET partner_asset_access = ${next} WHERE id = ${user.id}`;
    return NextResponse.json({ ok: true, access: next, scope: "partner" });
  }

  // No accepted partnership — but there may be a pending invite. Update it
  // in place so the partner inherits the current choice when they accept.
  const pending = (await q`
    UPDATE partner_invites
    SET asset_access = ${next}
    WHERE from_user_id = ${user.id}
      AND accepted_at IS NULL
      AND revoked_at IS NULL
      AND expires_at > NOW()
    RETURNING id
  `) as unknown as Array<{ id: number }>;
  if (pending.length > 0) {
    return NextResponse.json({ ok: true, access: next, scope: "pending_invite" });
  }

  return NextResponse.json(
    { error: "No partnership or pending invite to update", code: "NO_TARGET" },
    { status: 404 },
  );
}
