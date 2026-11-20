import { NextResponse } from "next/server";
import { ensureSchema, sql } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

/**
 * Initiator-only: sever the partnership. Clears partner_user_id on both
 * sides and marks the accepted invite row as revoked (also clears
 * accepted_at so the former partner is no longer treated as "partner-side"
 * and the initiator can send a fresh invite — to anyone, including the
 * same email).
 */
export async function DELETE() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });

  await ensureSchema();
  const q = sql();

  const [me] = (await q`
    SELECT partner_user_id FROM users WHERE id = ${user.id}
  `) as unknown as Array<{ partner_user_id: number | null }>;
  if (!me?.partner_user_id) {
    return NextResponse.json({ error: "No partner to revoke", code: "NO_PARTNER" }, { status: 404 });
  }

  const accepted = (await q`
    SELECT id FROM partner_invites
    WHERE from_user_id = ${user.id} AND accepted_at IS NOT NULL AND revoked_at IS NULL
    ORDER BY accepted_at DESC
    LIMIT 1
  `) as unknown as Array<{ id: number }>;
  if (accepted.length === 0) {
    return NextResponse.json({
      error: "Only the household initiator can revoke partner access.",
      code: "NOT_INITIATOR",
    }, { status: 403 });
  }

  const partnerId = me.partner_user_id;
  await q`UPDATE users SET partner_user_id = NULL WHERE id IN (${user.id}, ${partnerId})`;
  await q`
    UPDATE partner_invites
    SET revoked_at = NOW(), accepted_at = NULL
    WHERE id = ${accepted[0].id}
  `;

  return NextResponse.json({ ok: true });
}
