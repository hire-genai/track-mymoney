import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { requireMfaVerifiedPage } from "@/lib/mfa-guard";
import { FinanceProvider } from "@/context/FinanceContext";
import { CurrencyProvider } from "@/context/CurrencyContext";
import { HideAmountsProvider } from "@/context/HideAmountsContext";
import { SpendingPlanProvider } from "@/context/SpendingPlanContext";
import { loadUserData } from "@/lib/user-data";
import { getUserPlan, PLAN_LIMITS } from "@/lib/plans";

export const instant = false;

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser({ allowUnverified: true });
  if (!user) redirect("/login");
  await requireMfaVerifiedPage(user);

  const { txns, unparsed, importsByPerson } = await loadUserData(user.id);
  const userPlan = await getUserPlan(user.id);
  const planFeatures = PLAN_LIMITS[userPlan.plan].features;

  return (
    <CurrencyProvider>
      <HideAmountsProvider>
        <SpendingPlanProvider>
          <FinanceProvider
            initialTxns={txns}
            initialUnparsed={unparsed}
            importsByPerson={importsByPerson}
            userId={user.id}
            plan={userPlan.plan}
            planFeatures={planFeatures}
            authenticated
          >
            {children}
          </FinanceProvider>
        </SpendingPlanProvider>
      </HideAmountsProvider>
    </CurrencyProvider>
  );
}
