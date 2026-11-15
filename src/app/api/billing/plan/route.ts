import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { checkUploadQuota, getUserPlan, PLAN_LIMITS } from "@/lib/plans";

/**
 * GET /api/billing/plan
 * Returns the current user's effective plan, status, period end, and the
 * remaining statement upload quota for the current billing period.
 */
export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized", code: "UNAUTHORIZED" }, { status: 401 });
  }
  const plan = await getUserPlan(user.id);
  const quota = await checkUploadQuota(user.id);
  const features = PLAN_LIMITS[plan.plan].features;
  return NextResponse.json({
    plan: plan.plan,
    status: plan.status,
    periodEnd: plan.periodEnd?.toISOString() ?? null,
    hasCustomer: Boolean(plan.stripeCustomerId),
    hasSubscription: Boolean(plan.stripeSubscriptionId),
    uploads: { used: quota.used, limit: quota.limit, remaining: quota.limit == null ? null : Math.max(0, quota.limit - quota.used) },
    features,
  });
}
