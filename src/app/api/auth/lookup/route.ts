import { NextResponse } from "next/server";
import { ensureSchema, sql } from "@/lib/db";
import { isValidEmail, normalizeEmail } from "@/lib/auth";
import { ADMIN_RESTRICTED_MESSAGE, isAdminEmail, isAdminIntent } from "@/lib/admin";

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

  // When the login is destined for /admin, refuse non-admin emails before
  // any OTP is generated or emailed. Keeps the admin surface invisible to
  // ordinary users and prevents OTP spam targeted at admin-only flows.
  const next = typeof b?.next === "string" ? b.next : null;
  if (isAdminIntent(next) && !isAdminEmail(email)) {
    return NextResponse.json(
      { error: ADMIN_RESTRICTED_MESSAGE, restricted: true },
      { status: 403 },
    );
  }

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
  const rows = (await q`
    SELECT id FROM users WHERE email = ${email} LIMIT 1
  `) as unknown as { id: number }[];

  return NextResponse.json({ exists: rows.length > 0 });
}
