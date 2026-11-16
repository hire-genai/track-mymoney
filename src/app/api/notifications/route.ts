import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { ensureSchema, sql } from "@/lib/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ notifications: [] });

  await ensureSchema();
  const q = sql();
  const rows = await q`
    SELECT id, kind, title, body, cta_label, cta_url, created_at, read_at
    FROM notifications
    WHERE user_id = ${user.id} AND dismissed_at IS NULL
    ORDER BY created_at DESC
    LIMIT 10
  `;
  return NextResponse.json({
    notifications: (rows as Array<Record<string, unknown>>).map((r) => ({
      id: Number(r.id),
      kind: String(r.kind),
      title: String(r.title),
      body: String(r.body),
      ctaLabel: (r.cta_label as string | null) ?? null,
      ctaUrl: (r.cta_url as string | null) ?? null,
      createdAt: new Date(r.created_at as string).toISOString(),
      readAt: r.read_at ? new Date(r.read_at as string).toISOString() : null,
    })),
  });
}
