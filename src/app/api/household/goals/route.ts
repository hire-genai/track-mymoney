import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { getHouseholdContext } from "@/lib/assets";
import { sql } from "@/lib/db";

const sharedGoalSchema = z.object({
  id: z.string(),
  name: z.string().min(1).max(200),
  subCat: z.string().min(1).max(100),
  icon: z.string(),
  color: z.string(),
  target: z.number().positive(),
  deadline: z.string(),
  status: z.enum(["inprogress", "onhold", "completed", "cancelled"]),
  monthlyContribution: z.number().nonnegative().optional(),
  partnerContribution: z.number().nonnegative().optional(),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const ctx = await getHouseholdContext(user.id);
  if (ctx.access === "none") {
    return NextResponse.json({ goals: [] });
  }

  try {
    const q = sql();
    // Get shared goals for this household
    const goals = (await q`
      SELECT id, name, sub_cat, icon, color, target, deadline, status,
             my_contribution, partner_contribution, created_at, updated_at
      FROM household_shared_goals
      WHERE household_owner_id = ${ctx.ownerId}
      ORDER BY updated_at DESC
    `) as any[];

    return NextResponse.json({
      ok: true,
      goals: goals.map((g) => ({
        id: g.id,
        name: g.name,
        subCat: g.sub_cat,
        icon: g.icon,
        color: g.color,
        target: g.target,
        deadline: g.deadline,
        status: g.status,
        monthlyContribution: g.my_contribution,
        partnerContribution: g.partner_contribution,
        shared: true,
      })),
    });
  } catch (err) {
    console.error("Failed to fetch shared goals", err);
    return NextResponse.json(
      { error: "Failed to fetch goals", code: "FETCH_ERROR" },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const ctx = await getHouseholdContext(user.id);
  // Only the initiator (not partner-side) with edit access can create
  if (ctx.access !== "edit" || ctx.viewerIsPartner) {
    return NextResponse.json(
      { error: "Only household initiators can create shared goals", code: "FORBIDDEN" },
      { status: 403 },
    );
  }

  const payload = await request.json().catch(() => ({}));
  const parsed = sharedGoalSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payload", code: "BAD_PAYLOAD", detail: parsed.error.message },
      { status: 400 },
    );
  }

  try {
    const q = sql();
    const goal = parsed.data;
    const now = new Date().toISOString();

    const result = (await q`
      INSERT INTO household_shared_goals
        (household_owner_id, id, name, sub_cat, icon, color, target, deadline, status,
         my_contribution, partner_contribution, created_at, updated_at)
      VALUES
        (${ctx.ownerId}, ${goal.id}, ${goal.name}, ${goal.subCat}, ${goal.icon}, ${goal.color},
         ${goal.target}, ${goal.deadline}, ${goal.status},
         ${goal.monthlyContribution ?? 0}, ${goal.partnerContribution ?? 0}, ${now}, ${now})
      RETURNING id
    `) as any[];

    return NextResponse.json({
      ok: true,
      id: result[0]?.id,
    });
  } catch (err) {
    console.error("Failed to create shared goal", err);
    return NextResponse.json(
      { error: "Failed to create goal", code: "CREATE_ERROR" },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const ctx = await getHouseholdContext(user.id);
  if (ctx.access === "none") {
    return NextResponse.json({ error: "No access", code: "FORBIDDEN" }, { status: 403 });
  }

  const payload = await request.json().catch(() => ({}));
  const parsed = z.object({
    id: z.string(),
    monthlyContribution: z.number().nonnegative().optional(),
    status: z.enum(["inprogress", "onhold", "completed", "cancelled"]).optional(),
  }).safeParse(payload);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid payload", code: "BAD_PAYLOAD" },
      { status: 400 },
    );
  }

  try {
    const q = sql();
    const { id, monthlyContribution, status } = parsed.data;
    const now = new Date().toISOString();

    // Update only the user's contribution and status
    const result = (await q`
      UPDATE household_shared_goals
      SET my_contribution = COALESCE(${monthlyContribution ?? null}, my_contribution),
          status = COALESCE(${status ?? null}, status),
          updated_at = ${now}
      WHERE id = ${id} AND household_owner_id = ${ctx.ownerId}
      RETURNING id
    `) as any[];

    if (!result.length) {
      return NextResponse.json(
        { error: "Goal not found", code: "NOT_FOUND" },
        { status: 404 },
      );
    }

    return NextResponse.json({ ok: true, id: result[0]?.id });
  } catch (err) {
    console.error("Failed to update shared goal", err);
    return NextResponse.json(
      { error: "Failed to update goal", code: "UPDATE_ERROR" },
      { status: 500 },
    );
  }
}
