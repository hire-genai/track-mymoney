import { NextResponse } from "next/server";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { ensureSchema, sql } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { isValidEmail, normalizeEmail } from "@/lib/auth";
import { sendPartnerInviteEmail } from "@/lib/mailer";
import { checkRateLimit, clientIp, rateLimitedResponse } from "@/lib/rate-limit";
import { requireFeature } from "@/lib/plans";

const bodySchema = z.object({
  email: z.string().email(),
  assetAccess: z.enum(["view", "edit", "none"]).optional(),
});

function appOrigin(request: Request): string {
  const env = process.env.APP_ORIGIN;
  if (env) return env.replace(/\/+$/, "");
  const u = new URL(request.url);
  return `${u.protocol}//${u.host}`;
}

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  await ensureSchema();
  const q = sql();

  const [me] = (await q`
    SELECT u.partner_user_id, u.partner_asset_access, p.name AS partner_name, p.email AS partner_email, p.partner_asset_access AS partner_side_access
    FROM users u LEFT JOIN users p ON p.id = u.partner_user_id
    WHERE u.id = ${user.id}
  `) as unknown as Array<{
    partner_user_id: number | null;
    partner_name: string | null;
    partner_email: string | null;
    partner_asset_access: string | null;
    partner_side_access: string | null;
  }>;

  const invites = (await q`
    SELECT id, to_email, token, created_at, expires_at, accepted_at, revoked_at, asset_access
    FROM partner_invites
    WHERE from_user_id = ${user.id}
    ORDER BY created_at DESC
    LIMIT 10
  `) as unknown as Array<{ id: number; to_email: string; token: string; created_at: string; expires_at: string; accepted_at: string | null; revoked_at: string | null; asset_access: string | null }>;

  const pending = invites.find((i) => !i.accepted_at && !i.revoked_at && new Date(i.expires_at).getTime() > Date.now());
  const pendingAcceptUrl = pending ? `${appOrigin(request)}/join?token=${pending.token}` : null;

  // Any invite addressed TO this user — they are the partner side, not the
  // household initiator, so they must not be able to invite anyone else.
  const incoming = (await q`
    SELECT i.id, i.from_user_id, i.expires_at, i.accepted_at, i.revoked_at, i.token,
           u.name AS from_name, u.email AS from_email
    FROM partner_invites i
    JOIN users u ON u.id = i.from_user_id
    WHERE LOWER(i.to_email) = LOWER(${user.email})
    ORDER BY i.created_at DESC
    LIMIT 5
  `) as unknown as Array<{
    id: number; from_user_id: number; expires_at: string; accepted_at: string | null;
    revoked_at: string | null; token: string; from_name: string; from_email: string;
  }>;
  const incomingAccepted = incoming.find((i) => i.accepted_at);
  const incomingPending = incoming.find((i) => !i.accepted_at && !i.revoked_at && new Date(i.expires_at).getTime() > Date.now());

  const role: "initiator" | "partner" | "solo" = incomingAccepted
    ? "partner"
    : (me?.partner_user_id || invites.some((i) => i.accepted_at))
      ? "initiator"
      : "solo";
  const canInvite = role !== "partner" && !incomingPending;

  // The Initiator-side column governs what the Partner can do with shared
  // assets. If the current user is the Partner, their effective access is
  // the Initiator's `partner_asset_access` value (read through p.*).
  const effectiveAssetAccess = role === "partner"
    ? (me?.partner_side_access ?? "view")
    : (me?.partner_asset_access ?? "view");

  // Prefer the pending invite's asset_access (reflects the initiator's latest
  // choice before acceptance); fall back to the users row once accepted.
  const resolvedPartnerAccess = pending?.asset_access
    ? (pending.asset_access === "view" || pending.asset_access === "edit" || pending.asset_access === "none" ? pending.asset_access : "view")
    : (me?.partner_asset_access ?? "view");

  return NextResponse.json({
    partner: me?.partner_user_id ? { id: me.partner_user_id, name: me.partner_name, email: me.partner_email } : null,
    assetAccess: effectiveAssetAccess,
    partnerAssetAccess: resolvedPartnerAccess,
    pendingInvite: pending ? { id: pending.id, email: pending.to_email, createdAt: pending.created_at, expiresAt: pending.expires_at, acceptUrl: pendingAcceptUrl } : null,
    role,
    canInvite,
    incomingPending: incomingPending
      ? { from: { name: incomingPending.from_name, email: incomingPending.from_email }, token: incomingPending.token, expiresAt: incomingPending.expires_at }
      : null,
    history: invites.map((i) => ({
      id: i.id, email: i.to_email, createdAt: i.created_at, expiresAt: i.expires_at,
      acceptedAt: i.accepted_at, revokedAt: i.revoked_at,
      status: i.accepted_at ? "accepted" : i.revoked_at ? "revoked" : new Date(i.expires_at).getTime() < Date.now() ? "expired" : "pending",
    })),
  });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });

  const gate = await requireFeature(user.id, "household");
  if (!gate.ok) {
    return NextResponse.json(
      {
        error: "Household requires Pro",
        code: "FEATURE_LOCKED",
        detail: "Inviting your partner into a household is a Pro feature. Upgrade to share one account.",
        feature: "household",
        plan: gate.plan,
        required: gate.required,
      },
      { status: 402 },
    );
  }

  // Rate limit: invite emails are a spam-vector. 3/hr per user, 20/hr per IP.
  const ip = clientIp(request);
  const userLimit = await checkRateLimit(`invite:user:${user.id}`, 3, 60 * 60);
  if (!userLimit.ok) return rateLimitedResponse(userLimit);
  const ipLimit = await checkRateLimit(`invite:ip:${ip}`, 20, 60 * 60);
  if (!ipLimit.ok) return rateLimitedResponse(ipLimit);

  let payload: unknown;
  try { payload = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid JSON", code: "BAD_JSON" }, { status: 400 }); }
  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) return NextResponse.json({ error: "Invalid email", code: "BAD_PAYLOAD" }, { status: 400 });
  const email = normalizeEmail(parsed.data.email);
  const assetAccess = parsed.data.assetAccess ?? "view";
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

  // Guard: a user who was invited by someone else (partner-side) cannot
  // initiate a new household. Only the inviter (main user) can invite.
  const incoming = (await q`
    SELECT 1 FROM partner_invites
    WHERE LOWER(to_email) = LOWER(${me?.email ?? ""})
      AND (accepted_at IS NOT NULL
           OR (revoked_at IS NULL AND expires_at > NOW()))
    LIMIT 1
  `) as unknown as Array<{ "?column?": number }>;
  if (incoming.length > 0) {
    return NextResponse.json({
      error: "Only the household initiator can invite a partner.",
      code: "NOT_INITIATOR",
    }, { status: 403 });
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
    INSERT INTO partner_invites (from_user_id, to_email, token, expires_at, asset_access)
    VALUES (${user.id}, ${email}, ${token}, NOW() + INTERVAL '7 days', ${assetAccess})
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
