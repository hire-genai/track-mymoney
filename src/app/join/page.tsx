import { redirect } from "next/navigation";
import { getSessionUser, normalizeEmail } from "@/lib/auth";
import { ensureSchema, sql } from "@/lib/db";
import JoinClient from "./JoinClient";

// This route reads cookies (session) and queries the DB — it cannot be
// pre-rendered, so opt the route into blocking dynamic rendering under Next 16
// cacheComponents.
export const instant = false;

type SP = Record<string, string | string[] | undefined>;

interface InvitePreview {
  status: "pending" | "accepted" | "revoked" | "expired";
  toEmail: string;
  fromName: string;
  fromEmail: string;
  expiresAt: string;
}

async function loadInvite(token: string): Promise<InvitePreview | null> {
  await ensureSchema();
  const q = sql();
  const rows = (await q`
    SELECT i.to_email, i.expires_at, i.accepted_at, i.revoked_at,
           u.name AS from_name, u.email AS from_email
    FROM partner_invites i
    JOIN users u ON u.id = i.from_user_id
    WHERE i.token = ${token}
    LIMIT 1
  `) as unknown as Array<{ to_email: string; expires_at: string; accepted_at: string | null; revoked_at: string | null; from_name: string; from_email: string }>;
  if (rows.length === 0) return null;
  const r = rows[0];
  const now = Date.now();
  const status: InvitePreview["status"] = r.accepted_at
    ? "accepted"
    : r.revoked_at ? "revoked"
    : new Date(r.expires_at).getTime() < now ? "expired"
    : "pending";
  return { status, toEmail: r.to_email, fromName: r.from_name, fromEmail: r.from_email, expiresAt: r.expires_at };
}

export default async function JoinPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const raw = sp.token;
  const token = Array.isArray(raw) ? raw[0] : raw;

  if (!token) {
    return <JoinClient state={{ kind: "missing-token" }} />;
  }

  const invite = await loadInvite(token);
  if (!invite) return <JoinClient state={{ kind: "not-found" }} />;
  if (invite.status !== "pending") {
    return <JoinClient state={{ kind: "stale", status: invite.status, fromName: invite.fromName }} />;
  }

  const user = await getSessionUser({ allowUnverified: true });
  if (!user) {
    // Bounce to login with the token preserved. Pass `email` so the login
    // form locks to the invited address — the partner must sign in as the
    // exact invitee, not as some other account they happen to own.
    const next = encodeURIComponent(`/join?token=${token}`);
    const lockEmail = encodeURIComponent(invite.toEmail);
    redirect(`/login?next=${next}&email=${lockEmail}&lock=1`);
  }

  if (normalizeEmail(user!.email) !== normalizeEmail(invite.toEmail)) {
    return <JoinClient state={{ kind: "wrong-account", expected: invite.toEmail, current: user!.email }} />;
  }

  // Already partnered?
  const q = sql();
  const [me] = (await q`SELECT partner_user_id FROM users WHERE id = ${user!.id}`) as unknown as Array<{ partner_user_id: number | null }>;
  if (me?.partner_user_id) {
    return <JoinClient state={{ kind: "already-partnered" }} />;
  }

  return <JoinClient state={{ kind: "ready", token, fromName: invite.fromName, fromEmail: invite.fromEmail }} />;
}
