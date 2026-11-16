import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { isAdmin } from "@/lib/admin";
import { ensureSchema, sql } from "@/lib/db";

interface SendBody {
  userId?: number;
  userIds?: number[];
  title?: string;
  body?: string;
  kind?: string;
  ctaLabel?: string;
  ctaUrl?: string;
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!isAdmin(user)) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  let body: SendBody;
  try {
    body = (await req.json()) as SendBody;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const title = (body.title ?? "").trim();
  const text = (body.body ?? "").trim();
  if (!title || !text) {
    return NextResponse.json({ error: "title_and_body_required" }, { status: 400 });
  }
  if (title.length > 120 || text.length > 1000) {
    return NextResponse.json({ error: "too_long" }, { status: 400 });
  }

  const targets = body.userIds?.length ? body.userIds : body.userId ? [body.userId] : [];
  if (targets.length === 0) {
    return NextResponse.json({ error: "no_targets" }, { status: 400 });
  }
  if (targets.length > 500) {
    return NextResponse.json({ error: "too_many_targets" }, { status: 400 });
  }

  const kind = (body.kind ?? "suggestion").trim().slice(0, 32);
  const ctaLabel = body.ctaLabel ? body.ctaLabel.trim().slice(0, 64) : null;
  const ctaUrl = body.ctaUrl ? body.ctaUrl.trim().slice(0, 512) : null;

  await ensureSchema();
  const q = sql();

  const inserted = await q`
    INSERT INTO notifications (user_id, kind, title, body, cta_label, cta_url, created_by)
    SELECT u_id, ${kind}, ${title}, ${text}, ${ctaLabel}, ${ctaUrl}, ${user.id}
    FROM unnest(${targets}::int[]) AS u_id
    RETURNING id
  `;

  return NextResponse.json({ ok: true, sent: (inserted as unknown[]).length });
}
