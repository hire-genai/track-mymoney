import "server-only";
import { ensureSchema, sql } from "./db";

export interface MfaState {
  enrolled: boolean;
  gracePastDue: boolean;
  graceUntil: string | null;
}

export async function getMfaState(userId: number): Promise<MfaState> {
  await ensureSchema();
  const q = sql();
  const rows = (await q`
    SELECT totp_enabled_at, mfa_grace_until
    FROM users WHERE id = ${userId}
  `) as unknown as Array<{ totp_enabled_at: string | null; mfa_grace_until: string | null }>;
  const r = rows[0];
  if (!r) return { enrolled: false, gracePastDue: false, graceUntil: null };
  const enrolled = r.totp_enabled_at != null;
  const graceUntil = r.mfa_grace_until;
  const gracePastDue = !enrolled && (graceUntil == null || new Date(graceUntil).getTime() < Date.now());
  return { enrolled, gracePastDue, graceUntil };
}

export async function getUserTotpSecret(userId: number): Promise<string | null> {
  await ensureSchema();
  const q = sql();
  const rows = (await q`SELECT totp_secret FROM users WHERE id = ${userId}`) as unknown as Array<{ totp_secret: string | null }>;
  return rows[0]?.totp_secret ?? null;
}
