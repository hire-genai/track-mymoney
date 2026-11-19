import { NextResponse } from "next/server";
import { ensureSchema, sql } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { loadUserData } from "@/lib/user-data";
import { buildMultiMonthInsights } from "@/lib/insights";

/**
 * Household comparison. Returns aggregates only — never raw transactions,
 * never merchant names. The user's own full data is already in-memory from
 * loadUserData; here we fetch the same shape for the partner and strip it
 * down to monthly bucket totals + the top-3 sub-category totals per bucket.
 */
export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  await ensureSchema();
  const q = sql();

  const [me] = (await q`
    SELECT u.partner_user_id, p.name AS partner_name, p.email AS partner_email
    FROM users u LEFT JOIN users p ON p.id = u.partner_user_id
    WHERE u.id = ${user.id}
  `) as unknown as Array<{ partner_user_id: number | null; partner_name: string | null; partner_email: string | null }>;

  if (!me?.partner_user_id) {
    return NextResponse.json({ partner: null, months: [], perMonth: [] });
  }

  const url = new URL(request.url);
  const monthsParam = url.searchParams.get("months");
  const monthsFilter = monthsParam ? new Set(monthsParam.split(",").map((s) => s.trim())) : null;

  const partnerData = await loadUserData(me.partner_user_id);
  // Partner owns rows in both A and B (legacy person column). Both sub-stores
  // pre-populate every month key with [], so object spread would let B's empty
  // arrays overwrite A's filled arrays. Concatenate per month instead.
  const allTxns: Record<string, typeof partnerData.txns.A[string]> = {};
  const monthKeys = new Set([
    ...Object.keys(partnerData.txns.A),
    ...Object.keys(partnerData.txns.B),
  ]);
  for (const m of monthKeys) {
    allTxns[m] = [
      ...(partnerData.txns.A[m] ?? []),
      ...(partnerData.txns.B[m] ?? []),
    ];
  }

  const months = Array.from(
    new Set(Object.keys(allTxns).filter((m) => (allTxns[m] ?? []).length > 0))
  ).sort((a, b) => new Date(`1 ${b}`).getTime() - new Date(`1 ${a}`).getTime());

  const window = monthsFilter ? months.filter((m) => monthsFilter.has(m)) : months;
  const windowAsc = [...window].reverse();

  const multi = buildMultiMonthInsights(windowAsc, (m) => allTxns[m] ?? []);

  const perMonth = multi.perMonth.map((m) => ({
    month: m.month,
    income: Math.round(m.income),
    buckets: {
      savings: {
        actual: Math.round(m.buckets.savings.actual),
        target: Math.round(m.buckets.savings.target),
        topSubs: m.buckets.savings.topCuts.slice(0, 3).map((c) => ({ sub: c.sub, amount: Math.round(c.amount) })),
      },
      needs: {
        actual: Math.round(m.buckets.needs.actual),
        target: Math.round(m.buckets.needs.target),
        topSubs: m.buckets.needs.topCuts.slice(0, 3).map((c) => ({ sub: c.sub, amount: Math.round(c.amount) })),
      },
      wants: {
        actual: Math.round(m.buckets.wants.actual),
        target: Math.round(m.buckets.wants.target),
        topSubs: m.buckets.wants.topCuts.slice(0, 3).map((c) => ({ sub: c.sub, amount: Math.round(c.amount) })),
      },
    },
    savingsRate: Number(m.health.savingsRate.toFixed(4)),
  }));

  return NextResponse.json({
    partner: { id: me.partner_user_id, name: me.partner_name, email: me.partner_email },
    months: windowAsc,
    perMonth,
  });
}
