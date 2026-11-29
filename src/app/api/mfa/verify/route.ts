import { NextResponse } from "next/server";
import { createSession, getSessionUser } from "@/lib/auth";
import { getUserTotpSecret } from "@/lib/mfa-state";
import { hashBackupCode, verifyTotp } from "@/lib/mfa";
import { ensureSchema, sql } from "@/lib/db";
import { checkRateLimit, clientIp, rateLimitedResponse } from "@/lib/rate-limit";

/**
 * Login-time second factor. Accepts either a 6-digit TOTP code OR one of the
 * one-time backup codes. On success the JWT is re-issued with
 * mfa_verified=true. Backup codes are single-use.
 */
export async function POST(request: Request) {
  const user = await getSessionUser({ allowUnverified: true });
  if (!user) return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });

  const ip = clientIp(request);
  const ipLimit = await checkRateLimit(`mfa:ip:${ip}`, 10, 60);
  if (!ipLimit.ok) return rateLimitedResponse(ipLimit);
  const userLimit = await checkRateLimit(`mfa:user:${user.id}`, 10, 60);
  if (!userLimit.ok) return rateLimitedResponse(userLimit);

  const body = await request.json().catch(() => ({} as { code?: string }));
  const code = String((body as { code?: string }).code ?? "").trim();
  if (!code) return NextResponse.json({ error: "Missing code", code: "NO_CODE" }, { status: 400 });

  await ensureSchema();
  const q = sql();
  const rows = (await q`
    SELECT totp_secret, totp_enabled_at, totp_backup_codes_hash
    FROM users WHERE id = ${user.id}
  `) as unknown as Array<{ totp_secret: string | null; totp_enabled_at: string | null; totp_backup_codes_hash: string[] | null }>;
  const r = rows[0];
  if (!r || !r.totp_secret || !r.totp_enabled_at) {
    return NextResponse.json({ error: "MFA not enrolled", code: "NOT_ENROLLED" }, { status: 400 });
  }

  // Try TOTP first.
  if (/^\d{6}$/.test(code) && verifyTotp(r.totp_secret, code)) {
    await createSession(user, { mfaVerified: true });
    return NextResponse.json({ ok: true, method: "totp" });
  }

  // Try backup code.
  const providedHash = hashBackupCode(code);
  const remaining = (r.totp_backup_codes_hash ?? []).filter((h) => h !== providedHash);
  const wasBackup = remaining.length !== (r.totp_backup_codes_hash ?? []).length;
  if (wasBackup) {
    await q`UPDATE users SET totp_backup_codes_hash = ${remaining}::text[] WHERE id = ${user.id}`;
    await createSession(user, { mfaVerified: true });
    return NextResponse.json({ ok: true, method: "backup", backupCodesRemaining: remaining.length });
  }

  return NextResponse.json({ error: "Invalid code", code: "BAD_CODE" }, { status: 401 });
}
