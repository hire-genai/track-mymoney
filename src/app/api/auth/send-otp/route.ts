import { NextResponse } from "next/server";
import { ensureSchema, sql } from "@/lib/db";
import {
  generateOtp,
  hashOtp,
  isValidEmail,
  normalizeEmail,
} from "@/lib/auth";
import { ADMIN_RESTRICTED_MESSAGE, isAdminEmail, isAdminIntent } from "@/lib/admin";
import { sendOtpEmail } from "@/lib/mailer";
import { checkRateLimit, clientIp, rateLimitedResponse } from "@/lib/rate-limit";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const b = body as { email?: unknown; next?: unknown } | null;
  const rawEmail = b?.email;
  if (typeof rawEmail !== "string") {
    return NextResponse.json({ error: "Email is required" }, { status: 400 });
  }
  const email = normalizeEmail(rawEmail);
  if (!isValidEmail(email)) {
    return NextResponse.json({ error: "Enter a valid email address" }, { status: 400 });
  }

  // Admin-intent guard: never issue an OTP for an /admin login unless the
  // email is on the ADMIN_EMAILS allow-list. Defence in depth — the lookup
  // route already rejects this, but a direct send-otp call must also fail.
  const next = typeof b?.next === "string" ? b.next : null;
  if (isAdminIntent(next) && !isAdminEmail(email)) {
    return NextResponse.json(
      { error: ADMIN_RESTRICTED_MESSAGE, restricted: true },
      { status: 403 },
    );
  }

  // Per-IP ceiling: stops someone cycling emails from one host to mass-mail
  // OTPs or enumerate accounts. Limit intentionally generous (10/min, 50/hr)
  // to avoid blocking NAT'd offices sharing a public IP.
  const ip = clientIp(request);
  const ipMinute = await checkRateLimit(`otp:ip:${ip}`, 10, 60);
  if (!ipMinute.ok) return rateLimitedResponse(ipMinute);
  const ipHour = await checkRateLimit(`otp:ip-hr:${ip}`, 50, 60 * 60);
  if (!ipHour.ok) return rateLimitedResponse(ipHour);

  try {
    await ensureSchema();
  } catch (e) {
    console.error("DB schema error", e);
    return NextResponse.json(
      { error: "Database is not configured. Set DATABASE_URL in .env." },
      { status: 500 },
    );
  }

  const q = sql();

  // Rate-limit: one OTP per 60 seconds per email.
  const recent = (await q`
    SELECT EXTRACT(EPOCH FROM (NOW() - created_at))::int AS age_secs
    FROM otps
    WHERE email = ${email} AND consumed = FALSE
    ORDER BY id DESC
    LIMIT 1
  `) as unknown as { age_secs: number }[];
  if (recent[0] && recent[0].age_secs < 60) {
    const wait = 60 - recent[0].age_secs;
    return NextResponse.json(
      { error: `Please wait ${wait}s before requesting a new code.`, retryAfter: wait },
      { status: 429 },
    );
  }

  const code = generateOtp();
  const codeHash = hashOtp(code);
  const expires = new Date(Date.now() + 10 * 60 * 1000);

  try {
    await q`
      INSERT INTO otps (email, code_hash, expires_at)
      VALUES (${email}, ${codeHash}, ${expires.toISOString()})
    `;
  } catch (e) {
    console.error("DB insert error", e);
    return NextResponse.json({ error: "Could not store verification code" }, { status: 500 });
  }

  const smtpConfigured = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
  const isDev = process.env.NODE_ENV !== "production";

  if (!smtpConfigured) {
    console.warn(`[send-otp] SMTP not configured. Code for ${email}: ${code}`);
    if (isDev) {
      return NextResponse.json({ ok: true, devCode: code, devReason: "SMTP not configured" });
    }
    return NextResponse.json(
      { error: "Email delivery is not configured. Set SMTP_HOST / SMTP_USER / SMTP_PASS." },
      { status: 500 },
    );
  }

  try {
    await sendOtpEmail(email, code);
  } catch (e) {
    console.error("SMTP error", e);
    console.warn(`[send-otp] Falling back — code for ${email}: ${code}`);
    if (isDev) {
      return NextResponse.json({
        ok: true,
        devCode: code,
        devReason: `SMTP send failed: ${(e as Error).message}`,
      });
    }
    return NextResponse.json(
      { error: "Could not send verification email. Check SMTP settings." },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true });
}
