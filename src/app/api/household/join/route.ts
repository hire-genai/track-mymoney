import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureSchema, sql } from "@/lib/db";
import { getSessionUser, normalizeEmail } from "@/lib/auth";

const bodySchema = z.object({ token: z.string().min(16).max(128) });

/** GET preview: given a token, return who invited you (so the join page can
    show "Accept invite from Alice"). Works even when not logged in. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token");
  if (!token) return NextResponse.json({ error: "Missing token", code: "BAD_TOKEN" }, { status: 400 });
  await ensureSchema();
  const q = sql();
  const rows = (await q`
    SELECT i.id, i.to_email, i.expires_at, i.accepted_at, i.revoked_at,
           u.name AS from_name, u.email AS from_email
    FROM partner_invites i
    JOIN users u ON u.id = i.from_user_id
    WHERE i.token = ${token}
    LIMIT 1
  `) as unknown as Array<{
    id: number; to_email: string; expires_at: string; accepted_at: string | null; revoked_at: string | null;
    from_name: string; from_email: string;
  }>;
  if (rows.length === 0) return NextResponse.json({ error: "Invite not found", code: "NOT_FOUND" }, { status: 404 });
  const r = rows[0];
  const now = Date.now();
  const status = r.accepted_at
    ? "accepted"
    : r.revoked_at ? "revoked"
    : new Date(r.expires_at).getTime() < now ? "expired"
    : "pending";
  return NextResponse.json({
    status,
    toEmail: r.to_email,
    from: { name: r.from_name, email: r.from_email },
    expiresAt: r.expires_at,
  });
}

/** POST accept: authenticated partner consumes the token. */
export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });

  let payload: unknown;
  try { payload = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON", code: "BAD_JSON" }, { status: 400 }); }
  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) return NextResponse.json({ error: "Invalid token", code: "BAD_PAYLOAD" }, { status: 400 });

  await ensureSchema();
  const q = sql();

  const invites = (await q`
    SELECT id, from_user_id, to_email, expires_at, accepted_at, revoked_at, asset_access
    FROM partner_invites WHERE token = ${parsed.data.token} LIMIT 1
  `) as unknown as Array<{ id: number; from_user_id: number; to_email: string; expires_at: string; accepted_at: string | null; revoked_at: string | null; asset_access: string }>;
  if (invites.length === 0) return NextResponse.json({ error: "Invite not found", code: "NOT_FOUND" }, { status: 404 });
  const inv = invites[0];
  if (inv.accepted_at) return NextResponse.json({ error: "Already accepted", code: "ALREADY_ACCEPTED" }, { status: 409 });
  if (inv.revoked_at)  return NextResponse.json({ error: "Invite revoked", code: "REVOKED" }, { status: 410 });
  if (new Date(inv.expires_at).getTime() < Date.now()) {
    return NextResponse.json({ error: "Invite expired", code: "EXPIRED" }, { status: 410 });
  }

  // The accepting user's email must match the invite's to_email (case-insensitive).
  if (normalizeEmail(user.email) !== normalizeEmail(inv.to_email)) {
    return NextResponse.json({ error: "This invite was sent to a different email.", code: "EMAIL_MISMATCH" }, { status: 403 });
  }
  if (inv.from_user_id === user.id) {
    return NextResponse.json({ error: "Can't accept your own invite", code: "SELF_ACCEPT" }, { status: 400 });
  }

  // Neither side may already be in a household.
  const sides = (await q`
    SELECT id, partner_user_id FROM users WHERE id IN (${user.id}, ${inv.from_user_id})
  `) as unknown as Array<{ id: number; partner_user_id: number | null }>;
  if (sides.some((s) => s.partner_user_id)) {
    return NextResponse.json({ error: "One side already has a partner.", code: "ALREADY_PARTNERED" }, { status: 409 });
  }

  // Wire up the bond on both sides + mark invite accepted. Mirror the
  // invite's asset_access onto the Initiator's users.partner_asset_access so
  // the Initiator can adjust it later without issuing a new invite.
  const access = inv.asset_access === "edit" || inv.asset_access === "none" ? inv.asset_access : "view";
  await q`UPDATE users SET partner_user_id = ${inv.from_user_id} WHERE id = ${user.id}`;
  await q`UPDATE users SET partner_user_id = ${user.id}, partner_asset_access = ${access} WHERE id = ${inv.from_user_id}`;
  await q`UPDATE partner_invites SET accepted_at = NOW() WHERE id = ${inv.id}`;

  return NextResponse.json({ ok: true });
}
