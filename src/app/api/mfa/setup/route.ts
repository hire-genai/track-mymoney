import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { getSessionUser } from "@/lib/auth";
import { generateBase32Secret, otpauthUrl } from "@/lib/mfa";
import { ensureSchema, sql } from "@/lib/db";

/**
 * Start TOTP enrollment. Returns a fresh base32 secret + otpauth URL + a
 * data-URL QR image for the user to scan. The secret is stored provisionally
 * on the user row but totp_enabled_at stays NULL until /verify-setup succeeds,
 * so a half-finished enrollment doesn't lock the user out.
 */
export async function POST() {
  const user = await getSessionUser({ allowUnverified: true });
  if (!user) return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  await ensureSchema();
  const q = sql();
  const secret = generateBase32Secret(20);
  const url = otpauthUrl(secret, user.email, "Track-MyMoney");
  await q`UPDATE users SET totp_secret = ${secret}, totp_enabled_at = NULL WHERE id = ${user.id}`;
  const qrDataUrl = await QRCode.toDataURL(url, { margin: 1, width: 240 });
  return NextResponse.json({ ok: true, secret, otpauthUrl: url, qrDataUrl });
}
