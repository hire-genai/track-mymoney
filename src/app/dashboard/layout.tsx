import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { FinanceProvider } from "@/context/FinanceContext";
import { CurrencyProvider } from "@/context/CurrencyContext";
import { HideAmountsProvider } from "@/context/HideAmountsContext";
import { SpendingPlanProvider } from "@/context/SpendingPlanContext";
import { loadUserData } from "@/lib/user-data";

export const instant = false;

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const { txns, unparsed, importsByPerson } = await loadUserData(user.id);

  return (
    <CurrencyProvider>
      <HideAmountsProvider>
        <SpendingPlanProvider>
          <FinanceProvider initialTxns={txns} initialUnparsed={unparsed} importsByPerson={importsByPerson} userId={user.id} authenticated>
            {children}
          </FinanceProvider>
        </SpendingPlanProvider>
      </HideAmountsProvider>
    </CurrencyProvider>
  );
}
