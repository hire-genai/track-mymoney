import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { isAdmin } from "@/lib/admin";
import { ensureSchema, sql } from "@/lib/db";
import { sendCampaignEmail, type CampaignTemplate } from "@/lib/mailer";

const TEMPLATES = ["upload_reminder", "receipt_habit", "asset_vault_loved_one", "reactivate"] as const;

const filterSchema = z.object({
  noUploadsSinceDays: z.number().int().min(1).max(365).optional(),
  noReceiptsSinceDays: z.number().int().min(1).max(365).optional(),
  lastLoginOlderThanDays: z.number().int().min(1).max(365).optional(),
  plan: z.enum(["free", "pro_monthly", "pro_annual"]).optional(),
});

const previewSchema = z.object({
  template: z.enum(TEMPLATES),
  filter: filterSchema,
});

const sendSchema = previewSchema.extend({
  confirm: z.literal(true),
});

async function pickAudience(filter: z.infer<typeof filterSchema>): Promise<Array<{ id: number; email: string; name: string }>> {
  await ensureSchema();
  const q = sql();
  // Build predicates in-SQL to keep it one round-trip. SELECT every user and
  // let Postgres filter — <500 LIMIT keeps result bounded for any UI.
  const rows = (await q`
    SELECT u.id, u.email, u.name
    FROM users u
    LEFT JOIN (
      SELECT user_id,
        MAX(CASE WHEN kind='statement' THEN created_at END) AS last_stmt,
        MAX(CASE WHEN kind='receipt'   THEN created_at END) AS last_rcpt
      FROM imports GROUP BY user_id
    ) i ON i.user_id = u.id
    WHERE
      (${filter.noUploadsSinceDays ?? null}::int IS NULL
        OR i.last_stmt IS NULL
        OR i.last_stmt < NOW() - (${filter.noUploadsSinceDays ?? 7} || ' days')::interval)
      AND (${filter.noReceiptsSinceDays ?? null}::int IS NULL
        OR i.last_rcpt IS NULL
        OR i.last_rcpt < NOW() - (${filter.noReceiptsSinceDays ?? 7} || ' days')::interval)
      AND (${filter.lastLoginOlderThanDays ?? null}::int IS NULL
        OR u.last_login_at IS NULL
        OR u.last_login_at < NOW() - (${filter.lastLoginOlderThanDays ?? 30} || ' days')::interval)
      AND (${filter.plan ?? null}::text IS NULL OR COALESCE(u.plan,'free') = ${filter.plan ?? "free"})
    ORDER BY u.id ASC
    LIMIT 500
  `) as unknown as Array<{ id: number; email: string; name: string }>;
  return rows;
}

function appOrigin(request: Request): string {
  const env = process.env.APP_ORIGIN;
  if (env) return env.replace(/\/+$/, "");
  const u = new URL(request.url);
  return `${u.protocol}//${u.host}`;
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || !isAdmin(user)) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const payload = await request.json().catch(() => ({}));
  const mode = new URL(request.url).searchParams.get("mode") ?? "preview";

  if (mode === "preview") {
    const parsed = previewSchema.safeParse(payload);
    if (!parsed.success) return NextResponse.json({ error: "Invalid payload", code: "BAD_PAYLOAD" }, { status: 400 });
    const audience = await pickAudience(parsed.data.filter);
    return NextResponse.json({ ok: true, count: audience.length, sample: audience.slice(0, 5) });
  }

  // send
  const parsed = sendSchema.safeParse(payload);
  if (!parsed.success) return NextResponse.json({ error: "Invalid payload", code: "BAD_PAYLOAD" }, { status: 400 });
  const audience = await pickAudience(parsed.data.filter);
  const template = parsed.data.template as CampaignTemplate;
  await ensureSchema();
  const q = sql();

  const rows = (await q`
    INSERT INTO email_campaigns (created_by, template, audience, sent_count)
    VALUES (${user.id}, ${template}, ${JSON.stringify({ filter: parsed.data.filter, estSize: audience.length })}::jsonb, 0)
    RETURNING id
  `) as unknown as Array<{ id: number }>;
  const campaignId = rows[0]?.id;

  const origin = appOrigin(request);
  let sent = 0;
  let skipped = 0;
  for (const u of audience) {
    // De-dupe: skip if we sent this template to this user within 24h.
    const recent = (await q`
      SELECT 1 FROM email_campaign_sends
      WHERE user_id = ${u.id} AND template = ${template}
        AND sent_at > NOW() - INTERVAL '24 hours'
      LIMIT 1
    `) as unknown as Array<{ "?column?": number }>;
    if (recent.length > 0) { skipped++; continue; }
    try {
      await sendCampaignEmail({ toEmail: u.email, name: u.name, template, appOrigin: origin });
      await q`
        INSERT INTO email_campaign_sends (campaign_id, user_id, template)
        VALUES (${campaignId}, ${u.id}, ${template})
        ON CONFLICT (campaign_id, user_id) DO NOTHING
      `;
      sent++;
    } catch (e) {
      console.error(`[campaign] send to ${u.email} failed: ${(e as Error).message}`);
    }
  }
  await q`UPDATE email_campaigns SET sent_count = ${sent} WHERE id = ${campaignId}`;
  return NextResponse.json({ ok: true, campaignId, sent, skipped, audienceSize: audience.length });
}
