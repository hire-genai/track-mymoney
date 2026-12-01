#!/usr/bin/env tsx
/**
 * Wipe all data from the database while preserving schema.
 *
 * Usage: npx tsx --env-file=.env scripts/wipe-data.ts
 *
 * This TRUNCATEs every user-data table with CASCADE and RESTART IDENTITY so
 * that:
 *   - All rows are deleted from every table
 *   - Table structures remain intact
 *   - Foreign-key dependencies are resolved automatically (CASCADE)
 *   - Auto-increment IDs restart from 1 (RESTART IDENTITY)
 *
 * Safe to re-run. Use this when you want to test the app end-to-end from a
 * clean slate without dropping or recreating tables.
 */

import { neon } from "@neondatabase/serverless";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("❌ DATABASE_URL is not configured in .env");
  process.exit(1);
}

const sql = neon(url);

// Neon requires template literals for identifiers; use sql.query for dynamic SQL
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const query = (text: string): Promise<any[]> => (sql as any).query(text);

// Order doesn't matter when using CASCADE, but listing every user-data table
// makes this explicit and auditable.
const TABLES = [
  "household_shared_goals",
  "email_campaign_sends",
  "email_campaigns",
  "asset_people",
  "asset_entries",
  "llm_usage",
  "rate_limit_hits",
  "notifications",
  "user_spending_plans",
  "manual_transactions",
  "partner_invites",
  "imports",
  "otps",
  "users",
];

async function main() {
  console.log("🧹 Wiping all data from database (preserving schema)...\n");

  // Discover which of our target tables actually exist in the database
  const existingRows = (await query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public'
       AND table_name = ANY(ARRAY[${TABLES.map((t) => `'${t}'`).join(", ")}])`,
  )) as Array<{ table_name: string }>;
  const existing = new Set(existingRows.map((r) => r.table_name));

  if (existing.size === 0) {
    console.log("ℹ️  No user-data tables exist in this database yet.");
    console.log("    Schema will be created on first app request (ensureSchema).");
    console.log("    Nothing to wipe. ✨\n");
    return;
  }

  const tablesToWipe = TABLES.filter((t) => existing.has(t));

  // Show counts BEFORE
  console.log("📊 Row counts BEFORE wipe:");
  let totalBefore = 0;
  for (const table of tablesToWipe) {
    const result = (await query(`SELECT COUNT(*)::int AS count FROM ${table}`)) as Array<{ count: number }>;
    totalBefore += result[0].count;
    console.log(`   ${table.padEnd(30)} ${result[0].count} rows`);
  }
  console.log(`   ${"TOTAL".padEnd(30)} ${totalBefore} rows\n`);

  if (totalBefore === 0) {
    console.log("✨ Database is already empty. Nothing to wipe.");
    return;
  }

  console.log("⚠️  Truncating all tables with CASCADE and RESTART IDENTITY...");

  // TRUNCATE with CASCADE handles FK dependencies automatically.
  // RESTART IDENTITY resets SERIAL counters to 1.
  const tableList = tablesToWipe.join(", ");
  try {
    await query(`TRUNCATE TABLE ${tableList} RESTART IDENTITY CASCADE`);
    console.log("✅ All tables truncated successfully.\n");
  } catch (e) {
    console.error("❌ Truncate failed:", e);
    process.exit(1);
  }

  // Show counts AFTER
  console.log("📊 Row counts AFTER wipe:");
  for (const table of tablesToWipe) {
    const result = (await query(`SELECT COUNT(*)::int AS count FROM ${table}`)) as Array<{ count: number }>;
    console.log(`   ${table.padEnd(30)} ${result[0].count} rows`);
  }

  console.log("\n✨ Database wiped clean. Ready for fresh testing.");
}

main().catch((err) => {
  console.error("❌ Script failed:", err);
  process.exit(1);
});
