import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

let cached: NeonQueryFunction<false, false> | null = null;
let ensured = false;

export function sql() {
  if (cached) return cached;
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL is not configured");
  }
  cached = neon(url);
  return cached;
}

export async function ensureSchema(): Promise<void> {
  if (ensured) return;
  const q = sql();
  await q`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      last_login_at TIMESTAMPTZ
    )
  `;
  await q`
    CREATE TABLE IF NOT EXISTS otps (
      id SERIAL PRIMARY KEY,
      email TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      consumed BOOLEAN NOT NULL DEFAULT FALSE,
      attempts INT NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;
  await q`CREATE INDEX IF NOT EXISTS idx_otps_email ON otps(email)`;

  await q`
    CREATE TABLE IF NOT EXISTS imports (
      id BIGSERIAL PRIMARY KEY,
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      person CHAR(1) NOT NULL,
      filename TEXT NOT NULL,
      mime TEXT NOT NULL,
      row_count INT NOT NULL DEFAULT 0,
      raw_response JSONB,
      transactions JSONB NOT NULL DEFAULT '[]'::jsonb,
      file_hash TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )
  `;
  await q`CREATE INDEX IF NOT EXISTS idx_imports_user ON imports(user_id)`;
  // Idempotent migrations for existing databases that pre-date the JSONB redesign.
  await q`ALTER TABLE imports ADD COLUMN IF NOT EXISTS transactions JSONB NOT NULL DEFAULT '[]'::jsonb`;
  await q`ALTER TABLE imports ADD COLUMN IF NOT EXISTS file_hash TEXT`;
  await q`ALTER TABLE imports ADD COLUMN IF NOT EXISTS unparsed JSONB NOT NULL DEFAULT '[]'::jsonb`;
  await q`CREATE UNIQUE INDEX IF NOT EXISTS idx_imports_user_file_hash ON imports(user_id, file_hash) WHERE file_hash IS NOT NULL`;

  // The per-row `transactions` table was retired — all transactions now live
  // inside imports.transactions (JSONB). Drop it if an older deployment still
  // has it so the schema stays single-source.
  await q`DROP TABLE IF EXISTS transactions`;

  // Partnership (Household). A user can have at most ONE partner — stored as a
  // single pointer on `users`. No "leave" endpoint: once accepted, the bond is
  // permanent. Invite lifecycle lives in partner_invites.
  await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS partner_user_id INT REFERENCES users(id) ON DELETE SET NULL`;
  await q`CREATE INDEX IF NOT EXISTS idx_users_partner ON users(partner_user_id)`;

  // partner_invites: at most one outstanding invite from a given user. Token
  // is the URL claim. Expires_at = created_at + 7 days (enforced in app).
  await q`
    CREATE TABLE IF NOT EXISTS partner_invites (
      id BIGSERIAL PRIMARY KEY,
      from_user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      to_email TEXT NOT NULL,
      token TEXT UNIQUE NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      accepted_at TIMESTAMPTZ,
      revoked_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await q`CREATE INDEX IF NOT EXISTS idx_partner_invites_from ON partner_invites(from_user_id) WHERE accepted_at IS NULL AND revoked_at IS NULL`;
  await q`CREATE INDEX IF NOT EXISTS idx_partner_invites_token ON partner_invites(token)`;

  // User-entered manual transactions that aren't tied to a bank statement.
  // Kept separate from imports.transactions so the user can freely delete a
  // duplicate they created by hand without touching bank-sourced rows.
  await q`
    CREATE TABLE IF NOT EXISTS manual_transactions (
      id BIGSERIAL PRIMARY KEY,
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      person CHAR(1) NOT NULL,
      month TEXT NOT NULL,
      iso_date TEXT NOT NULL,
      date_display TEXT NOT NULL,
      particulars TEXT NOT NULL,
      category TEXT NOT NULL,
      type TEXT NOT NULL,
      amount NUMERIC(14,2) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await q`CREATE INDEX IF NOT EXISTS idx_manual_txns_user ON manual_transactions(user_id, person, month)`;

  // One row per user; the whole spending-plan target list lives in a JSONB
  // column. Keeps the lock state (and per-target lockedUntil) persistent so
  // the UI can rehydrate on login.
  await q`
    CREATE TABLE IF NOT EXISTS user_spending_plans (
      user_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      targets JSONB NOT NULL DEFAULT '[]'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  // Stripe subscription columns on users. `plan` is the source of truth the
  // app reads; `plan_status` reflects Stripe's state so we can gate features
  // when a payment fails. Fields stay NULL for users who never upgraded.
  await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS plan TEXT NOT NULL DEFAULT 'free'`;
  await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS plan_status TEXT`;
  await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS plan_period_end TIMESTAMPTZ`;
  await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS stripe_customer_id TEXT`;
  await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS stripe_subscription_id TEXT`;
  await q`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_stripe_customer ON users(stripe_customer_id) WHERE stripe_customer_id IS NOT NULL`;

  // Admin-pushed notifications. One row per user per push. `kind` lets us
  // style suggestion/promotion/system differently. `dismissed_at` is set when
  // the user X's the banner; `read_at` when they click the CTA.
  await q`
    CREATE TABLE IF NOT EXISTS notifications (
      id BIGSERIAL PRIMARY KEY,
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL DEFAULT 'suggestion',
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      cta_label TEXT,
      cta_url TEXT,
      created_by INT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      read_at TIMESTAMPTZ,
      dismissed_at TIMESTAMPTZ
    )
  `;
  await q`CREATE INDEX IF NOT EXISTS idx_notifications_user_active ON notifications(user_id) WHERE dismissed_at IS NULL`;

  // Rate limiter: one row per (key, bucket_start). Bucket is a fixed-window
  // (second-granularity) counter. Old rows are opportunistically pruned.
  await q`
    CREATE TABLE IF NOT EXISTS rate_limit_hits (
      bucket_key TEXT NOT NULL,
      bucket_start TIMESTAMPTZ NOT NULL,
      hits INT NOT NULL DEFAULT 0,
      PRIMARY KEY (bucket_key, bucket_start)
    )
  `;
  await q`CREATE INDEX IF NOT EXISTS idx_rate_limit_bucket_start ON rate_limit_hits(bucket_start)`;

  ensured = true;
}
