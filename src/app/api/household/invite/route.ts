import { NextResponse } from "next/server";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { ensureSchema, sql } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { isValidEmail, normalizeEmail } from "@/lib/auth";
import { sendPartnerInviteEmail } from "@/lib/mailer";

const bodySchema = z.object({ email: z.string().email() });

function appOrigin(request: Request): string {
  const env = process.env.APP_ORIGIN;
  if (env) return env.replace(/\/+$/, "");
  const u = new URL(request.url);
  return `${u.protocol}//${u.host}`;
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  await ensureSchema();
  const q = sql();

  const [me] = (await q`
    SELECT u.partner_user_id, p.name AS partner_name, p.email AS partner_email
    FROM users u LEFT JOIN users p ON p.id = u.partner_user_id
    WHERE u.id = ${user.id}
  `) as unknown as Array<{ partner_user_id: number | null; partner_name: string | null; partner_email: string | null }>;

  const invites = (await q`
    SELECT id, to_email, created_at, expires_at, accepted_at, revoked_at
    FROM partner_invites
    WHERE from_user_id = ${user.id}
    ORDER BY created_at DESC
    LIMIT 10
  `) as unknown as Array<{ id: number; to_email: string; created_at: string; expires_at: string; accepted_at: string | null; revoked_at: string | null }>;

  const pending = invites.find((i) => !i.accepted_at && !i.revoked_at && new Date(i.expires_at).getTime() > Date.now());

  return NextResponse.json({
    partner: me?.partner_user_id ? { id: me.partner_user_id, name: me.partner_name, email: me.partner_email } : null,
    pendingInvite: pending ? { id: pending.id, email: pending.to_email, createdAt: pending.created_at, expiresAt: pending.expires_at } : null,
    history: invites.map((i) => ({
      id: i.id, email: i.to_email, createdAt: i.created_at, expiresAt: i.expires_at,
      status: i.accepted_at ? "accepted" : i.revoked_at ? "revoked" : new Date(i.expires_at).getTime() < Date.now() ? "expired" : "pending",
    })),
  });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });

  let payload: unknown;
  try { payload = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON", code: "BAD_JSON" }, { status: 400 }); }
  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) return NextResponse.json({ error: "Invalid email", code: "BAD_PAYLOAD" }, { status: 400 });
  const email = normalizeEmail(parsed.data.email);
  if (!isValidEmail(email)) return NextResponse.json({ error: "Invalid email", code: "BAD_EMAIL" }, { status: 400 });

  await ensureSchema();
  const q = sql();

  // Guard: must not already be in a household.
  const [me] = (await q`SELECT partner_user_id, email FROM users WHERE id = ${user.id}`) as unknown as Array<{ partner_user_id: number | null; email: string }>;
  if (me?.partner_user_id) {
    return NextResponse.json({ error: "You already have a partner", code: "ALREADY_PARTNERED" }, { status: 409 });
  }
  if (normalizeEmail(me?.email ?? "") === email) {
    return NextResponse.json({ error: "You can't invite yourself", code: "SELF_INVITE" }, { status: 400 });
  }

  // Guard: only one outstanding invite at a time.
  const open = (await q`
    SELECT id FROM partner_invites
    WHERE from_user_id = ${user.id}
      AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()
    LIMIT 1
  `) as unknown as Array<{ id: number }>;
  if (open.length > 0) {
    return NextResponse.json({ error: "You already have a pending invite", code: "INVITE_PENDING" }, { status: 409 });
  }

  const token = randomBytes(24).toString("hex");
  const rows = (await q`
    INSERT INTO partner_invites (from_user_id, to_email, token, expires_at)
    VALUES (${user.id}, ${email}, ${token}, NOW() + INTERVAL '7 days')
    RETURNING id, expires_at
  `) as unknown as Array<{ id: number; expires_at: string }>;

  const acceptUrl = `${appOrigin(request)}/join?token=${token}`;
  try {
    await sendPartnerInviteEmail({ toEmail: email, fromName: user.name, acceptUrl });
  } catch (e) {
    console.error("Partner invite email failed", e);
    // Don't 500 — the invite row is persisted; the sender can re-share the
    // link manually. Surface a warning instead.
    return NextResponse.json({
      ok: true,
      warning: "Invite saved but email delivery failed. You can share the link manually.",
      invite: { id: rows[0]?.id, email, expiresAt: rows[0]?.expires_at, acceptUrl },
    });
  }

  return NextResponse.json({
    ok: true,
    invite: { id: rows[0]?.id, email, expiresAt: rows[0]?.expires_at },
  });
}
