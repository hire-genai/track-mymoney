import {
  NEEDS_BUCKET_SUBS,
  SAVINGS_BUCKET_SUBS,
  WANTS_BUCKET_SUBS,
} from "./finance-data";
import { ensureSchema, sql } from "./db";
import { PLAN_LIMITS } from "./plans";

export interface AdminKpis {
  totalUsers: number;
  newUsers7d: number;
  newUsers30d: number;
  activeUsers7d: number;
  paidUsers: number;
  freeUsers: number;
  pastDueUsers: number;
  partneredUsers: number;
  totalImports: number;
  totalTransactions: number;
  totalManualTxns: number;
  importsLast30d: number;
  estMrrUsd: number;
  totalTrackedIncomeUsd: number;
  totalTrackedSavingsUsd: number;
  totalTrackedNeedsUsd: number;
  totalTrackedWantsUsd: number;
  // LLM spend
  llmSpendTodayUsd: number;
  llmSpend30dUsd: number;
  llmSpendAllTimeUsd: number;
  llmCallsToday: number;
  llmTokensToday: number;
  llmBudgetUsd: number | null;
  llmDisabled: boolean;
  llmModel: string;
}

export interface LlmUsageByFeature {
  feature: string;
  calls: number;
  tokens: number;
  costUsd: number;
}

export interface LlmTopUser {
  userId: number | null;
  email: string | null;
  calls: number;
  tokens: number;
  costUsd: number;
}

export interface SignupPoint {
  day: string;
  count: number;
}

export interface PlanBreakdown {
  plan: string;
  count: number;
}

export type IncomeTier = "unknown" | "low" | "mid" | "high" | "elite";

export interface AdminCustomer {
  id: number;
  email: string;
  name: string;
  plan: string;
  planStatus: string | null;
  planPeriodEnd: string | null;
  createdAt: string;
  lastLoginAt: string | null;
  partnered: boolean;
  isAdmin: boolean;
  importCount: number;
  txnCount: number;
  manualTxnCount: number;
  lastImportAt: string | null;
  // Finance intelligence
  location: string;
  monthlyIncome: number;
  incomeTier: IncomeTier;
  savingsAmount: number;
  needsAmount: number;
  wantsAmount: number;
  savingsRate: number;
  needsRate: number;
  wantsRate: number;
  // Deeper product signals
  investmentSpend: number;
  retirementSpend: number;
  insuranceSpend: number;
  emergencyFundSpend: number;
  housingSpend: number;
  loanSpend: number;
  idleCashEstimate: number; // income - total tracked spend
  debtBurden: number; // (housing+loan) / income, 0..1
  discretionaryRatio: number; // wants / income
  lifeStage: "young-pro" | "family" | "established" | "unknown";
  // Product-owner signals
  promoteAction: PromoteAction | null;
  recommendedProducts: ProductRecommendation[];
  unreadNotifications: number;
  // Rolling 30-day quota usage snapshot (Phase 7).
  statementsUsed: number;
  receiptsUsed: number;
  llmSpend30dUsd: number;
}

export interface PromoteAction {
  product: string;
  reason: string;
  tier: "hot" | "warm" | "cold";
}

export interface ProductRecommendation {
  product: string; // "Fixed Deposit", "Mutual Fund SIP", "Term Insurance"…
  reason: string;
  score: number; // 0..100
}

export interface RecentImport {
  id: number;
  userId: number;
  email: string;
  filename: string;
  person: string;
  rowCount: number;
  createdAt: string;
}

export interface PlanLimitsSnapshot {
  statements: number | null;
  receipts: number | null;
  llmBudgetUsd: number | null;
}

export interface AdminOverview {
  kpis: AdminKpis;
  signups: SignupPoint[];
  plans: PlanBreakdown[];
  customers: AdminCustomer[];
  recentImports: RecentImport[];
  adminEmails: string[];
  llmByFeature: LlmUsageByFeature[];
  llmTopUsers: LlmTopUser[];
  /** Plan limits as seen by the server at request time (env-overridden).
   *  Passed to the client so the admin table shows the LIVE caps, not
   *  hard-coded defaults that drift the moment someone edits .env. */
  planLimits: Record<string, PlanLimitsSnapshot>;
}

function parseAdminEmails(): Set<string> {
  const raw = process.env.ADMIN_EMAILS ?? "";
  return new Set(
    raw
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

const PLAN_PRICE_USD: Record<string, number> = {
  free: 0,
  plus: 4,
  pro: 9,
  pro_monthly: 9,
  pro_annual: 90,
  premium: 9,
};

// Heuristic location from the email TLD/local-part. The app doesn't capture
// geo today — this is a best-effort stand-in so the admin sees SOMETHING, and
// is replaced the moment we add a real profile.country field.
function guessLocation(email: string): string {
  const e = email.toLowerCase();
  const domain = e.split("@")[1] ?? "";
  const tld = domain.split(".").pop() ?? "";
  const map: Record<string, string> = {
    in: "India",
    sg: "Singapore",
    uk: "United Kingdom",
    au: "Australia",
    ca: "Canada",
    de: "Germany",
    fr: "France",
    nl: "Netherlands",
    jp: "Japan",
    br: "Brazil",
  };
  if (map[tld]) return map[tld];
  if (domain.endsWith(".co.in")) return "India";
  if (domain.endsWith(".com.sg")) return "Singapore";
  if (domain.endsWith(".com.au")) return "Australia";
  // Common free-mail providers → unknown geography.
  if (/gmail|outlook|hotmail|yahoo|icloud|proton/.test(domain)) return "—";
  // Corporate domain — show the domain as a weak signal.
  return domain || "—";
}

const EMERGENCY_CATS = ["emergency fund", "long term emergency fund"];
const RETIREMENT_CATS = ["retirement (cpf/srs)", "post-tax retirement savings"];
const INSURANCE_CATS = ["insurance premiums"];
const INVESTMENT_CATS = ["investments", "stocks"];
const HOUSING_CATS = ["housing loan / rent"];
const LOAN_CATS = ["loan payments (car, etc.)"];
const KIDS_CATS = ["kids' education", "school fees / tuition"];

function recommendProducts(ctx: {
  monthlyIncome: number;
  idleCash: number;
  investmentSpend: number;
  retirementSpend: number;
  insuranceSpend: number;
  emergencyFundSpend: number;
  needsAmount: number;
  wantsRate: number;
  savingsRate: number;
  debtBurden: number;
  lifeStage: string;
  partnered: boolean;
}): ProductRecommendation[] {
  const recs: ProductRecommendation[] = [];
  const inc = ctx.monthlyIncome;

  // Fixed Deposit — idle cash with nowhere to go.
  if (ctx.idleCash > 1000 && ctx.investmentSpend < inc * 0.5) {
    recs.push({
      product: "Fixed Deposit",
      reason: `~$${Math.round(ctx.idleCash).toLocaleString()} idle, low investing activity`,
      score: Math.min(95, 40 + Math.floor(ctx.idleCash / 100)),
    });
  }

  // Mutual Fund SIP — stable income, savings habit forming.
  if (inc >= 2000 && ctx.savingsRate > 0.05 && ctx.investmentSpend < inc * 2) {
    recs.push({
      product: "Mutual Fund SIP",
      reason: `${(ctx.savingsRate * 100).toFixed(0)}% saving rate · stable $${Math.round(inc).toLocaleString()}/mo income`,
      score: Math.min(90, 50 + Math.floor(ctx.savingsRate * 100)),
    });
  }

  // Term Insurance — any earner with no visible premium spend.
  if (inc >= 1500 && ctx.insuranceSpend < inc * 0.3) {
    recs.push({
      product: "Term Insurance",
      reason: "No/low insurance premium spend detected",
      score: ctx.partnered ? 85 : 70,
    });
  }

  // Health insurance — family stage, low premiums.
  if (ctx.lifeStage === "family" && ctx.insuranceSpend < inc * 0.5) {
    recs.push({
      product: "Family Health Insurance",
      reason: "Family stage, insurance spend looks thin",
      score: 80,
    });
  }

  // Emergency fund gap — low emergency buffer vs 6× needs.
  const targetEmergency = ctx.needsAmount > 0 ? ctx.needsAmount * 6 : inc * 3;
  if (ctx.emergencyFundSpend < targetEmergency * 0.2 && inc > 0) {
    recs.push({
      product: "Emergency Fund (high-yield savings)",
      reason: `Buffer ~$${Math.round(ctx.emergencyFundSpend).toLocaleString()} vs target ~$${Math.round(targetEmergency).toLocaleString()}`,
      score: 75,
    });
  }

  // Retirement account — young pro / established with no retirement flow.
  if (inc >= 2500 && ctx.retirementSpend < inc * 0.6) {
    recs.push({
      product: "Retirement / NPS top-up",
      reason: "Retirement contribution well below 15% of income",
      score: ctx.lifeStage === "established" ? 85 : 65,
    });
  }

  // Education plan — kids category present.
  if (ctx.lifeStage === "family") {
    recs.push({
      product: "Child Education Plan",
      reason: "Kids/education category active in budget",
      score: 78,
    });
  }

  // Credit-card rewards — high discretionary spender.
  if (ctx.wantsRate > 0.3 && inc >= 2000) {
    recs.push({
      product: "Rewards Credit Card",
      reason: `${(ctx.wantsRate * 100).toFixed(0)}% of spend on wants`,
      score: 60,
    });
  }

  // Debt-consolidation — high debt burden.
  if (ctx.debtBurden > 0.45) {
    recs.push({
      product: "Debt Consolidation Loan",
      reason: `${(ctx.debtBurden * 100).toFixed(0)}% income going to housing+loans`,
      score: 85,
    });
  }

  return recs.sort((a, b) => b.score - a.score).slice(0, 4);
}

function inferLifeStage(ctx: {
  hasKidsSpend: boolean;
  monthlyIncome: number;
  partnered: boolean;
  tenureDays: number;
}): "young-pro" | "family" | "established" | "unknown" {
  if (ctx.hasKidsSpend) return "family";
  if (ctx.monthlyIncome >= 8000 && ctx.tenureDays > 60) return "established";
  if (ctx.monthlyIncome > 0) return "young-pro";
  return "unknown";
}

function tierForIncome(monthly: number): IncomeTier {
  if (monthly <= 0) return "unknown";
  if (monthly < 2000) return "low";
  if (monthly < 6000) return "mid";
  if (monthly < 15000) return "high";
  return "elite";
}

function promoteFor(c: {
  plan: string;
  partnered: boolean;
  monthlyIncome: number;
  savingsRate: number;
  wantsRate: number;
  importCount: number;
  lastLoginAt: string | null;
  isAdmin: boolean;
}): PromoteAction | null {
  if (c.isAdmin) return null;

  const daysSinceLogin = c.lastLoginAt
    ? (Date.now() - new Date(c.lastLoginAt).getTime()) / 86_400_000
    : Infinity;

  // Dormant — don't upsell, re-engage first.
  if (daysSinceLogin > 30 && c.importCount > 0) {
    return {
      product: "Re-engagement email",
      reason: `Inactive ${Math.floor(daysSinceLogin)}d · has ${c.importCount} imports`,
      tier: "warm",
    };
  }

  // High-income free user — the money shot.
  if (c.plan === "free" && c.monthlyIncome >= 6000) {
    return {
      product: "Upsell → Pro Annual",
      reason: `$${Math.round(c.monthlyIncome).toLocaleString()}/mo income · still on Free`,
      tier: "hot",
    };
  }

  // Power user on Free — likely to convert.
  if (c.plan === "free" && c.importCount >= 3) {
    return {
      product: "Upsell → Pro Monthly",
      reason: `${c.importCount} imports on Free tier`,
      tier: "hot",
    };
  }

  // Overspender — pitch the Savings coach / goals.
  if (c.monthlyIncome > 0 && c.savingsRate < 0.1 && c.wantsRate > 0.35) {
    return {
      product: "Savings Coach add-on",
      reason: `Only ${(c.savingsRate * 100).toFixed(0)}% saved · ${(c.wantsRate * 100).toFixed(0)}% on wants`,
      tier: "warm",
    };
  }

  // Solo user with enough signal — nudge Household.
  if (!c.partnered && c.importCount >= 2 && c.plan !== "free") {
    return {
      product: "Invite partner / Household",
      reason: "Active paid solo user — expand to 2 seats",
      tier: "warm",
    };
  }

  // New signup with no activity — onboarding nudge.
  if (c.importCount === 0) {
    return {
      product: "Onboarding: upload first statement",
      reason: "Signed up but hasn't imported yet",
      tier: "cold",
    };
  }

  return null;
}

export async function loadAdminOverview(): Promise<AdminOverview> {
  await ensureSchema();
  const q = sql();

  const savingsCats = SAVINGS_BUCKET_SUBS;
  const needsCats = NEEDS_BUCKET_SUBS;
  const wantsCats = WANTS_BUCKET_SUBS;

  const [
    userStats,
    planRows,
    signupRows,
    importAgg,
    manualAgg,
    customers,
    recentImports,
    financeAgg,
    notifAgg,
    llmStats,
    llmFeatureRows,
    llmUserRows,
  ] = await Promise.all([
    q`
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '7 days')::int AS new7,
        COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '30 days')::int AS new30,
        COUNT(*) FILTER (WHERE last_login_at >= NOW() - INTERVAL '7 days')::int AS active7,
        COUNT(*) FILTER (WHERE plan IS NOT NULL AND plan <> 'free')::int AS paid,
        COUNT(*) FILTER (WHERE plan IS NULL OR plan = 'free')::int AS free_count,
        COUNT(*) FILTER (WHERE plan_status = 'past_due')::int AS past_due,
        COUNT(*) FILTER (WHERE partner_user_id IS NOT NULL)::int AS partnered
      FROM users
    `,
    q`SELECT COALESCE(plan, 'free') AS plan, COUNT(*)::int AS count FROM users GROUP BY 1 ORDER BY 2 DESC`,
    q`
      SELECT to_char(day, 'YYYY-MM-DD') AS day, COALESCE(c, 0)::int AS count
      FROM generate_series(CURRENT_DATE - INTERVAL '29 days', CURRENT_DATE, '1 day') AS day
      LEFT JOIN (
        SELECT date_trunc('day', created_at)::date AS d, COUNT(*)::int AS c
        FROM users
        WHERE created_at >= CURRENT_DATE - INTERVAL '29 days'
        GROUP BY 1
      ) u ON u.d = day::date
      ORDER BY day
    `,
    q`
      SELECT
        COUNT(*)::int AS imports,
        COALESCE(SUM(jsonb_array_length(transactions)), 0)::int AS txns,
        COUNT(*) FILTER (WHERE created_at >= NOW() - INTERVAL '30 days')::int AS imports_30
      FROM imports
    `,
    q`SELECT COUNT(*)::int AS manual FROM manual_transactions`,
    q`
      SELECT
        u.id, u.email, u.name,
        COALESCE(u.plan, 'free') AS plan,
        u.plan_status,
        u.plan_period_end,
        u.created_at,
        u.last_login_at,
        (u.partner_user_id IS NOT NULL) AS partnered,
        COALESCE(i.import_count, 0)::int AS import_count,
        COALESCE(i.txn_count, 0)::int AS txn_count,
        COALESCE(m.manual_count, 0)::int AS manual_txn_count,
        COALESCE(q30.statements_30d, 0)::int AS statements_30d,
        COALESCE(q30.receipts_30d, 0)::int AS receipts_30d,
        COALESCE(lu.llm_spend_30d, 0)::float AS llm_spend_30d,
        i.last_import_at
      FROM users u
      LEFT JOIN (
        SELECT user_id,
          COUNT(*)::int AS import_count,
          COALESCE(SUM(jsonb_array_length(transactions)), 0)::int AS txn_count,
          MAX(created_at) AS last_import_at
        FROM imports GROUP BY user_id
      ) i ON i.user_id = u.id
      LEFT JOIN (
        SELECT user_id, COUNT(*)::int AS manual_count
        FROM manual_transactions GROUP BY user_id
      ) m ON m.user_id = u.id
      LEFT JOIN (
        -- INVARIANT: no deleted_at filter. Admin usage must mirror the quota
        -- counter in src/lib/plans.ts countDocsForPeriod — otherwise the
        -- admin number drifts from what actually blocks the user's upload.
        SELECT user_id,
          COUNT(*) FILTER (WHERE kind = 'statement' AND created_at >= NOW() - INTERVAL '30 days')::int AS statements_30d,
          COUNT(*) FILTER (WHERE kind = 'receipt'   AND created_at >= NOW() - INTERVAL '30 days')::int AS receipts_30d
        FROM imports GROUP BY user_id
      ) q30 ON q30.user_id = u.id
      LEFT JOIN (
        SELECT user_id, COALESCE(SUM(cost_usd), 0)::float AS llm_spend_30d
        FROM llm_usage
        WHERE created_at >= NOW() - INTERVAL '30 days'
        GROUP BY user_id
      ) lu ON lu.user_id = u.id
      ORDER BY u.created_at DESC
      LIMIT 500
    `,
    q`
      SELECT i.id, i.user_id, u.email, i.filename, i.person, i.row_count, i.created_at
      FROM imports i JOIN users u ON u.id = i.user_id
      ORDER BY i.created_at DESC
      LIMIT 20
    `,
    q`
      WITH tx AS (
        SELECT
          i.user_id,
          LOWER(COALESCE(t->>'category', '')) AS cat,
          (t->>'type') AS typ,
          COALESCE((t->>'amount')::numeric, 0) AS amt,
          i.created_at::date AS d
        FROM imports i, jsonb_array_elements(i.transactions) t
      )
      SELECT
        user_id,
        SUM(CASE WHEN typ = 'credit' THEN amt ELSE 0 END) AS income_total,
        SUM(CASE WHEN typ = 'debit' AND cat = ANY(${savingsCats.map((s) => s.toLowerCase())}) THEN amt ELSE 0 END) AS savings_total,
        SUM(CASE WHEN typ = 'debit' AND cat = ANY(${needsCats.map((s) => s.toLowerCase())}) THEN amt ELSE 0 END) AS needs_total,
        SUM(CASE WHEN typ = 'debit' AND cat = ANY(${wantsCats.map((s) => s.toLowerCase())}) THEN amt ELSE 0 END) AS wants_total,
        SUM(CASE WHEN typ = 'debit' AND cat = ANY(${INVESTMENT_CATS}) THEN amt ELSE 0 END) AS investment_total,
        SUM(CASE WHEN typ = 'debit' AND cat = ANY(${RETIREMENT_CATS}) THEN amt ELSE 0 END) AS retirement_total,
        SUM(CASE WHEN typ = 'debit' AND cat = ANY(${INSURANCE_CATS}) THEN amt ELSE 0 END) AS insurance_total,
        SUM(CASE WHEN typ = 'debit' AND cat = ANY(${EMERGENCY_CATS}) THEN amt ELSE 0 END) AS emergency_total,
        SUM(CASE WHEN typ = 'debit' AND cat = ANY(${HOUSING_CATS}) THEN amt ELSE 0 END) AS housing_total,
        SUM(CASE WHEN typ = 'debit' AND cat = ANY(${LOAN_CATS}) THEN amt ELSE 0 END) AS loan_total,
        SUM(CASE WHEN typ = 'debit' AND cat = ANY(${KIDS_CATS}) THEN amt ELSE 0 END) AS kids_total,
        GREATEST(COUNT(DISTINCT date_trunc('month', d)), 1) AS months_seen
      FROM tx
      GROUP BY user_id
    `,
    q`
      SELECT user_id, COUNT(*)::int AS unread
      FROM notifications
      WHERE dismissed_at IS NULL
      GROUP BY user_id
    `,
    q`
      SELECT
        COALESCE(SUM(cost_usd) FILTER (WHERE created_at >= DATE_TRUNC('day', NOW())), 0)::float AS spend_today,
        COALESCE(SUM(cost_usd) FILTER (WHERE created_at >= NOW() - INTERVAL '30 days'), 0)::float AS spend_30d,
        COALESCE(SUM(cost_usd), 0)::float AS spend_all,
        COALESCE(SUM(calls) FILTER (WHERE created_at >= DATE_TRUNC('day', NOW())), 0)::int AS calls_today,
        COALESCE(SUM(total_tokens) FILTER (WHERE created_at >= DATE_TRUNC('day', NOW())), 0)::int AS tokens_today,
        (SELECT model FROM llm_usage ORDER BY created_at DESC LIMIT 1) AS last_model
      FROM llm_usage
    `,
    q`
      SELECT feature,
        COALESCE(SUM(calls), 0)::int AS calls,
        COALESCE(SUM(total_tokens), 0)::int AS tokens,
        COALESCE(SUM(cost_usd), 0)::float AS cost
      FROM llm_usage
      WHERE created_at >= NOW() - INTERVAL '30 days'
      GROUP BY feature
      ORDER BY cost DESC
    `,
    q`
      SELECT l.user_id, u.email,
        COALESCE(SUM(l.calls), 0)::int AS calls,
        COALESCE(SUM(l.total_tokens), 0)::int AS tokens,
        COALESCE(SUM(l.cost_usd), 0)::float AS cost
      FROM llm_usage l
      LEFT JOIN users u ON u.id = l.user_id
      WHERE l.created_at >= NOW() - INTERVAL '30 days'
      GROUP BY l.user_id, u.email
      ORDER BY cost DESC
      LIMIT 10
    `,
  ]);

  const s = (userStats as Array<Record<string, number>>)[0] ?? {};
  const imp = (importAgg as Array<Record<string, number>>)[0] ?? {};
  const man = (manualAgg as Array<Record<string, number>>)[0] ?? {};

  const plans: PlanBreakdown[] = (planRows as Array<{ plan: string; count: number }>).map((r) => ({
    plan: r.plan,
    count: r.count,
  }));

  const estMrrUsd = plans.reduce((sum, p) => sum + (PLAN_PRICE_USD[p.plan] ?? 0) * p.count, 0);

  const adminSet = parseAdminEmails();

  const financeByUser = new Map<number, {
    income: number;
    savings: number;
    needs: number;
    wants: number;
    investment: number;
    retirement: number;
    insurance: number;
    emergency: number;
    housing: number;
    loan: number;
    kids: number;
    months: number;
  }>();
  for (const r of financeAgg as Array<Record<string, unknown>>) {
    financeByUser.set(Number(r.user_id), {
      income: Number(r.income_total) || 0,
      savings: Number(r.savings_total) || 0,
      needs: Number(r.needs_total) || 0,
      wants: Number(r.wants_total) || 0,
      investment: Number(r.investment_total) || 0,
      retirement: Number(r.retirement_total) || 0,
      insurance: Number(r.insurance_total) || 0,
      emergency: Number(r.emergency_total) || 0,
      housing: Number(r.housing_total) || 0,
      loan: Number(r.loan_total) || 0,
      kids: Number(r.kids_total) || 0,
      months: Number(r.months_seen) || 1,
    });
  }

  const unreadByUser = new Map<number, number>();
  for (const r of notifAgg as Array<Record<string, unknown>>) {
    unreadByUser.set(Number(r.user_id), Number(r.unread) || 0);
  }

  let totalIncome = 0;
  let totalSavings = 0;
  let totalNeeds = 0;
  let totalWants = 0;

  const customerRows: AdminCustomer[] = (customers as Array<Record<string, unknown>>).map((r) => {
    const email = String(r.email);
    const fin = financeByUser.get(Number(r.id));
    const income = fin?.income ?? 0;
    const savings = fin?.savings ?? 0;
    const needs = fin?.needs ?? 0;
    const wants = fin?.wants ?? 0;
    const investmentSpend = fin?.investment ?? 0;
    const retirementSpend = fin?.retirement ?? 0;
    const insuranceSpend = fin?.insurance ?? 0;
    const emergencyFundSpend = fin?.emergency ?? 0;
    const housingSpend = fin?.housing ?? 0;
    const loanSpend = fin?.loan ?? 0;
    const kidsSpend = fin?.kids ?? 0;
    const months = fin?.months ?? 1;
    const monthlyIncome = income / months;
    const spend = savings + needs + wants;
    const base = spend > 0 ? spend : 1;

    totalIncome += income;
    totalSavings += savings;
    totalNeeds += needs;
    totalWants += wants;

    const isAdmin = adminSet.has(email.trim().toLowerCase());
    const plan = String(r.plan);
    const partnered = Boolean(r.partnered);
    const importCount = Number(r.import_count);
    const createdAt = new Date(r.created_at as string).toISOString();
    const lastLoginAt = r.last_login_at ? new Date(r.last_login_at as string).toISOString() : null;
    const savingsRate = savings / base;
    const needsRate = needs / base;
    const wantsRate = wants / base;
    const idleCashEstimate = Math.max(0, income - spend);
    const incomeMonthly = monthlyIncome;
    const debtBurden = incomeMonthly > 0 ? (housingSpend + loanSpend) / (incomeMonthly * months) : 0;
    const discretionaryRatio = incomeMonthly > 0 ? wants / (incomeMonthly * months) : 0;
    const tenureDays = (Date.now() - new Date(createdAt).getTime()) / 86_400_000;
    const lifeStage = inferLifeStage({
      hasKidsSpend: kidsSpend > 0,
      monthlyIncome,
      partnered,
      tenureDays,
    });

    const recommendedProducts = recommendProducts({
      monthlyIncome,
      idleCash: idleCashEstimate,
      investmentSpend,
      retirementSpend,
      insuranceSpend,
      emergencyFundSpend,
      needsAmount: needs,
      wantsRate,
      savingsRate,
      debtBurden,
      lifeStage,
      partnered,
    });

    return {
      id: Number(r.id),
      email,
      name: String(r.name),
      plan,
      planStatus: (r.plan_status as string | null) ?? null,
      planPeriodEnd: r.plan_period_end ? new Date(r.plan_period_end as string).toISOString() : null,
      createdAt,
      lastLoginAt,
      partnered,
      isAdmin,
      importCount,
      txnCount: Number(r.txn_count),
      manualTxnCount: Number(r.manual_txn_count),
      lastImportAt: r.last_import_at ? new Date(r.last_import_at as string).toISOString() : null,
      location: guessLocation(email),
      monthlyIncome,
      incomeTier: tierForIncome(monthlyIncome),
      savingsAmount: savings,
      needsAmount: needs,
      wantsAmount: wants,
      savingsRate,
      needsRate,
      wantsRate,
      investmentSpend,
      retirementSpend,
      insuranceSpend,
      emergencyFundSpend,
      housingSpend,
      loanSpend,
      idleCashEstimate,
      debtBurden,
      discretionaryRatio,
      lifeStage,
      promoteAction: promoteFor({
        plan,
        partnered,
        monthlyIncome,
        savingsRate,
        wantsRate,
        importCount,
        lastLoginAt,
        isAdmin,
      }),
      recommendedProducts,
      unreadNotifications: unreadByUser.get(Number(r.id)) ?? 0,
      statementsUsed: Number(r.statements_30d ?? 0),
      receiptsUsed: Number(r.receipts_30d ?? 0),
      llmSpend30dUsd: Number(r.llm_spend_30d ?? 0),
    };
  });

  return {
    kpis: {
      totalUsers: s.total ?? 0,
      newUsers7d: s.new7 ?? 0,
      newUsers30d: s.new30 ?? 0,
      activeUsers7d: s.active7 ?? 0,
      paidUsers: s.paid ?? 0,
      freeUsers: s.free_count ?? 0,
      pastDueUsers: s.past_due ?? 0,
      partneredUsers: s.partnered ?? 0,
      totalImports: imp.imports ?? 0,
      totalTransactions: imp.txns ?? 0,
      totalManualTxns: man.manual ?? 0,
      importsLast30d: imp.imports_30 ?? 0,
      estMrrUsd,
      totalTrackedIncomeUsd: totalIncome,
      totalTrackedSavingsUsd: totalSavings,
      totalTrackedNeedsUsd: totalNeeds,
      totalTrackedWantsUsd: totalWants,
      llmSpendTodayUsd: Number((llmStats as Array<Record<string, unknown>>)[0]?.spend_today ?? 0),
      llmSpend30dUsd: Number((llmStats as Array<Record<string, unknown>>)[0]?.spend_30d ?? 0),
      llmSpendAllTimeUsd: Number((llmStats as Array<Record<string, unknown>>)[0]?.spend_all ?? 0),
      llmCallsToday: Number((llmStats as Array<Record<string, unknown>>)[0]?.calls_today ?? 0),
      llmTokensToday: Number((llmStats as Array<Record<string, unknown>>)[0]?.tokens_today ?? 0),
      llmBudgetUsd: Number.isFinite(Number(process.env.LLM_DAILY_BUDGET_USD)) && Number(process.env.LLM_DAILY_BUDGET_USD) > 0
        ? Number(process.env.LLM_DAILY_BUDGET_USD) : null,
      llmDisabled: (process.env.DISABLE_LLM ?? "").toLowerCase() === "true",
      llmModel: String(
        (llmStats as Array<Record<string, unknown>>)[0]?.last_model
          ?? process.env.AZURE_OPENAI_MODEL ?? "gpt-5.1",
      ),
    },
    signups: signupRows as SignupPoint[],
    plans,
    customers: customerRows,
    recentImports: (recentImports as Array<Record<string, unknown>>).map((r) => ({
      id: Number(r.id),
      userId: Number(r.user_id),
      email: String(r.email),
      filename: String(r.filename),
      person: String(r.person),
      rowCount: Number(r.row_count),
      createdAt: new Date(r.created_at as string).toISOString(),
    })),
    adminEmails: [...adminSet],
    llmByFeature: (llmFeatureRows as Array<Record<string, unknown>>).map((r) => ({
      feature: String(r.feature),
      calls: Number(r.calls),
      tokens: Number(r.tokens),
      costUsd: Number(r.cost),
    })),
    llmTopUsers: (llmUserRows as Array<Record<string, unknown>>).map((r) => ({
      userId: r.user_id == null ? null : Number(r.user_id),
      email: r.email == null ? null : String(r.email),
      calls: Number(r.calls),
      tokens: Number(r.tokens),
      costUsd: Number(r.cost),
    })),
    planLimits: Object.fromEntries(
      (Object.keys(PLAN_LIMITS) as Array<keyof typeof PLAN_LIMITS>).map((k) => [
        k,
        {
          statements: PLAN_LIMITS[k].statementsPerPeriod,
          receipts: PLAN_LIMITS[k].receiptsPerPeriod,
          llmBudgetUsd: PLAN_LIMITS[k].monthlyLlmBudgetUsd,
        },
      ]),
    ),
  };
}
