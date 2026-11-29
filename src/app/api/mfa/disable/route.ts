import { NextResponse } from "next/server";
import { createSession, getSessionUser } from "@/lib/auth";
import { ensureSchema, sql } from "@/lib/db";
import { getUserTotpSecret } from "@/lib/mfa-state";
import { verifyTotp } from "@/lib/mfa";

/**
 * Self-service MFA disable. Requires a current TOTP code to prove the user
 * still controls the authenticator, otherwise anyone with an active session
 * cookie could turn off the second factor. After disable the user re-enters
 * the grace window (+7 days) so they aren't immediately locked out of routes
 * that enforce MFA.
 */
export async function POST(request: Request) {
  const user = await getSessionUser({ allowUnverified: true });
  if (!user) return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  const body = await request.json().catch(() => ({} as { code?: string }));
  const code = String((body as { code?: string }).code ?? "").trim();
  const secret = await getUserTotpSecret(user.id);
  if (!secret || !/^\d{6}$/.test(code) || !verifyTotp(secret, code)) {
    return NextResponse.json({ error: "Current authenticator code required", code: "BAD_TOTP" }, { status: 401 });
  }
  await ensureSchema();
  const q = sql();
  await q`
    UPDATE users
    SET totp_secret = NULL, totp_enabled_at = NULL, totp_backup_codes_hash = NULL,
        mfa_grace_until = NOW() + INTERVAL '7 days'
    WHERE id = ${user.id}
  `;
  await createSession(user, { mfaVerified: false });
  return NextResponse.json({ ok: true });
}
