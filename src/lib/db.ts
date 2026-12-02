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
  // kind discriminator — 'statement' or 'receipt'. Existing rows default to 'statement'.
  await q`ALTER TABLE imports ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'statement'`;
  await q`CREATE INDEX IF NOT EXISTS idx_imports_user_kind ON imports(user_id, kind, created_at DESC)`;
  // Soft-delete so deleting a document DOESN'T reset quota — the row survives
  // with deleted_at set; all data-plane reads must filter on deleted_at IS NULL,
  // and quota counters deliberately count everything regardless of deletion.
  await q`ALTER TABLE imports ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ`;
  await q`CREATE INDEX IF NOT EXISTS idx_imports_user_active ON imports(user_id) WHERE deleted_at IS NULL`;

  // The per-row `transactions` table was retired — all transactions now live
  // inside imports.transactions (JSONB). Drop it if an older deployment still
  // has it so the schema stays single-source.
  await q`DROP TABLE IF EXISTS transactions`;

  // Partnership (Household). A user can have at most ONE partner — stored as a
  // single pointer on `users`. No "leave" endpoint: once accepted, the bond is
  // permanent. Invite lifecycle lives in partner_invites.
  await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS partner_user_id INT REFERENCES users(id) ON DELETE SET NULL`;
  await q`CREATE INDEX IF NOT EXISTS idx_users_partner ON users(partner_user_id)`;

  // TOTP 2FA columns. Enrollment is a 2-step flow: /setup returns a secret +
  // otpauth URL (no persist), /verify-setup persists after the user enters a
  // code that proves they scanned the QR. backup_codes_hash stores sha256s of
  // 10 one-time codes shown once at enrollment. mfa_grace_until is set at user
  // creation: now() for new accounts (immediate enforcement), now()+7d for
  // migrating accounts via a backfill below.
  await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret TEXT`;
  await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_enabled_at TIMESTAMPTZ`;
  await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_backup_codes_hash TEXT[]`;
  await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_grace_until TIMESTAMPTZ`;
  // Backfill existing rows once: give everyone 7 days to enroll.
  await q`UPDATE users SET mfa_grace_until = NOW() + INTERVAL '7 days' WHERE mfa_grace_until IS NULL AND totp_enabled_at IS NULL`;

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
  // Asset Vault access the Initiator grants at invite time — 'view' | 'edit' | 'none'.
  // Mirrored onto users.partner_asset_access when the invite is accepted so
  // the Initiator can change it after accept (without issuing a new invite).
  await q`ALTER TABLE partner_invites ADD COLUMN IF NOT EXISTS asset_access TEXT NOT NULL DEFAULT 'view'`;
  await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS partner_asset_access TEXT NOT NULL DEFAULT 'view'`;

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
  await q`ALTER TABLE users ADD COLUMN IF NOT EXISTS plan_cancel_at_period_end BOOLEAN NOT NULL DEFAULT FALSE`;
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

  // LLM usage ledger — one row per LLM call so the admin portal can see
  // per-user, per-feature token consumption and estimated $ cost over time.
  await q`
    CREATE TABLE IF NOT EXISTS llm_usage (
      id BIGSERIAL PRIMARY KEY,
      user_id INT,
      feature TEXT NOT NULL,
      model TEXT NOT NULL,
      prompt_tokens INT NOT NULL DEFAULT 0,
      completion_tokens INT NOT NULL DEFAULT 0,
      total_tokens INT NOT NULL DEFAULT 0,
      cost_usd NUMERIC(12, 6) NOT NULL DEFAULT 0,
      calls INT NOT NULL DEFAULT 1,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await q`CREATE INDEX IF NOT EXISTS idx_llm_usage_user ON llm_usage(user_id)`;
  await q`CREATE INDEX IF NOT EXISTS idx_llm_usage_created ON llm_usage(created_at DESC)`;

  // Household-shared Asset Vault entries. One row per asset, owned by the
  // household initiator. The partner reads/writes via the same row keyed on
  // household_owner_id so both sides see one source of truth.
  await q`
    CREATE TABLE IF NOT EXISTS asset_entries (
      id BIGSERIAL PRIMARY KEY,
      household_owner_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      person_label TEXT NOT NULL DEFAULT '',
      data JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_by INT REFERENCES users(id) ON DELETE SET NULL
    )
  `;
  await q`CREATE INDEX IF NOT EXISTS idx_asset_entries_owner ON asset_entries(household_owner_id, kind)`;

  // Personal docs: Family members (spouse, children, etc.) for grouping personal documents.
  await q`
    CREATE TABLE IF NOT EXISTS asset_people (
      id BIGSERIAL PRIMARY KEY,
      household_owner_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT '',
      dob TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_by INT REFERENCES users(id) ON DELETE SET NULL
    )
  `;
  await q`CREATE INDEX IF NOT EXISTS idx_asset_people_owner ON asset_people(household_owner_id)`;

  // Ledger of Asset Vault CSV imports. Shared across the household so both
  // partners see every imported file, but delete is scoped to the uploader.
  await q`
    CREATE TABLE IF NOT EXISTS asset_vault_uploads (
      id TEXT PRIMARY KEY,
      household_owner_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      uploaded_by INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      filename TEXT NOT NULL,
      size INT NOT NULL DEFAULT 0,
      entry_count INT NOT NULL DEFAULT 0,
      person_count INT NOT NULL DEFAULT 0,
      uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await q`CREATE INDEX IF NOT EXISTS idx_asset_vault_uploads_owner ON asset_vault_uploads(household_owner_id, uploaded_at DESC)`;

  // Admin-triggered email campaigns + one-row-per-recipient send ledger.
  // The ledger de-dupes repeat sends of the same template within 24h.
  await q`
    CREATE TABLE IF NOT EXISTS email_campaigns (
      id BIGSERIAL PRIMARY KEY,
      created_by INT REFERENCES users(id) ON DELETE SET NULL,
      template TEXT NOT NULL,
      audience JSONB NOT NULL,
      sent_count INT NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await q`
    CREATE TABLE IF NOT EXISTS email_campaign_sends (
      campaign_id BIGINT NOT NULL REFERENCES email_campaigns(id) ON DELETE CASCADE,
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      template TEXT NOT NULL,
      PRIMARY KEY (campaign_id, user_id)
    )
  `;
  await q`CREATE INDEX IF NOT EXISTS idx_campaign_sends_user ON email_campaign_sends(user_id, template, sent_at DESC)`;

  // Household-shared goals for coupled saving initiatives. Both partners can
  // contribute and see progress. Owned by the household initiator's user_id.
  await q`
    CREATE TABLE IF NOT EXISTS household_shared_goals (
      id TEXT PRIMARY KEY,
      household_owner_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      sub_cat TEXT NOT NULL,
      icon TEXT NOT NULL,
      color TEXT NOT NULL,
      target NUMERIC(14,2) NOT NULL,
      deadline TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'inprogress',
      my_contribution NUMERIC(14,2) NOT NULL DEFAULT 0,
      partner_contribution NUMERIC(14,2) NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await q`CREATE INDEX IF NOT EXISTS idx_household_goals_owner ON household_shared_goals(household_owner_id, updated_at DESC)`;

  ensured = true;
}
