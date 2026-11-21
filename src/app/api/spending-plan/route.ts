import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureSchema, sql } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { requireFeature } from "@/lib/plans";

const targetSchema = z.object({
  bucket: z.enum(["needs", "wants"]),
  sub: z.string().min(1).max(120),
  month: z.string().min(3).max(16),
  target: z.number().finite().nonnegative(),
  locked: z.boolean().optional(),
  lockedUntil: z.string().min(3).max(16).nullable().optional(),
  createdAt: z.number().int().nonnegative().optional(),
});

const bodySchema = z.object({
  targets: z.array(targetSchema).max(5000),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }
  try {
    await ensureSchema();
  } catch (e) {
    console.error("DB schema error", e);
    return NextResponse.json({ error: "Database not configured", code: "DB_UNAVAILABLE" }, { status: 500 });
  }
  const q = sql();
  const rows = (await q`
    SELECT targets, updated_at FROM user_spending_plans WHERE user_id = ${user.id}
  `) as unknown as Array<{ targets: unknown; updated_at: string }>;
  if (rows.length === 0) {
    return NextResponse.json({ targets: [], updatedAt: null });
  }
  const targets = Array.isArray(rows[0].targets) ? rows[0].targets : [];
  return NextResponse.json({ targets, updatedAt: new Date(rows[0].updated_at).getTime() });
}

export async function PUT(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }

  const gate = await requireFeature(user.id, "actionPlan");
  if (!gate.ok) {
    return NextResponse.json(
      {
        error: "Action Plan requires Pro",
        code: "FEATURE_LOCKED",
        detail: "Saving a monthly spending plan is a Pro feature. Upgrade to lock caps and carry them forward.",
        feature: "actionPlan",
        plan: gate.plan,
        required: gate.required,
      },
      { status: 402 },
    );
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body", code: "BAD_JSON" }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payload", code: "BAD_PAYLOAD", detail: parsed.error.message },
      { status: 400 },
    );
  }

  try {
    await ensureSchema();
  } catch (e) {
    console.error("DB schema error", e);
    return NextResponse.json({ error: "Database not configured", code: "DB_UNAVAILABLE" }, { status: 500 });
  }

  const q = sql();
  const json = JSON.stringify(parsed.data.targets);
  const rows = (await q`
    INSERT INTO user_spending_plans (user_id, targets, updated_at)
    VALUES (${user.id}, ${json}::jsonb, NOW())
    ON CONFLICT (user_id) DO UPDATE
      SET targets = EXCLUDED.targets, updated_at = NOW()
    RETURNING updated_at
  `) as unknown as Array<{ updated_at: string }>;

  return NextResponse.json({
    ok: true,
    updatedAt: rows.length ? new Date(rows[0].updated_at).getTime() : Date.now(),
  });
}
