import { NextResponse } from "next/server";
import { createSession, getSessionUser } from "@/lib/auth";
import { getUserTotpSecret } from "@/lib/mfa-state";
import { generateBackupCodes, verifyTotp } from "@/lib/mfa";
import { ensureSchema, sql } from "@/lib/db";

/**
 * Finish TOTP enrollment. Client supplies the first 6-digit code from the
 * authenticator app. On success we flip totp_enabled_at, mint 10 backup
 * codes (shown once), and re-issue the JWT with mfa_verified=true so the
 * user doesn't need to immediately re-authenticate.
 */
export async function POST(request: Request) {
  const user = await getSessionUser({ allowUnverified: true });
  if (!user) return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  const body = await request.json().catch(() => ({} as { code?: string }));
  const code = String((body as { code?: string }).code ?? "").trim();
  if (!/^\d{6}$/.test(code)) {
    return NextResponse.json({ error: "Enter the 6-digit code", code: "BAD_CODE" }, { status: 400 });
  }
  const secret = await getUserTotpSecret(user.id);
  if (!secret) {
    return NextResponse.json({ error: "No enrollment in progress", code: "NO_SETUP" }, { status: 400 });
  }
  if (!verifyTotp(secret, code)) {
    return NextResponse.json({ error: "Code didn't match", code: "BAD_TOTP" }, { status: 401 });
  }
  await ensureSchema();
  const q = sql();
  const { plain, hashes } = generateBackupCodes(10);
  await q`
    UPDATE users
    SET totp_enabled_at = NOW(),
        totp_backup_codes_hash = ${hashes}::text[],
        mfa_grace_until = NULL
    WHERE id = ${user.id}
  `;
  await createSession(user, { mfaVerified: true });
  return NextResponse.json({ ok: true, backupCodes: plain });
}
