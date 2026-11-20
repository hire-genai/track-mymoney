import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { getUserPlan, checkUploadQuota, PLAN_LIMITS } from "@/lib/plans";
import { reconcileUserBilling } from "@/lib/billing-reconcile";
import ProfileClient from "./ProfileClient";

export const instant = false;

type Search = { billing?: string };

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const user = await getSessionUser();
  if (!user) redirect("/login?next=/profile");

  const sp = await searchParams;

  // Self-heal: pull latest sub state from Stripe (handles missed webhooks).
  await reconcileUserBilling(user.id).catch(() => undefined);

  const plan = await getUserPlan(user.id);
  const quota = await checkUploadQuota(user.id);
  const features = PLAN_LIMITS[plan.plan].features;

  return (
    <ProfileClient
      user={user}
      subscription={{
        plan: plan.plan,
        status: plan.status,
        periodEnd: plan.periodEnd ? plan.periodEnd.toISOString() : null,
        hasCustomer: Boolean(plan.stripeCustomerId),
        hasSubscription: Boolean(plan.stripeSubscriptionId),
        uploads: {
          used: quota.used,
          limit: quota.limit,
          remaining: quota.limit == null ? null : Math.max(0, quota.limit - quota.used),
        },
        features,
        inheritedFrom: plan.inheritedFromUserId
          ? { userId: plan.inheritedFromUserId, name: plan.inheritedFromName ?? "your household initiator" }
          : null,
      }}
      flashBillingSetup={sp.billing === "setup_success"}
      flashBillingSuccess={sp.billing === "success"}
    />
  );
}
