import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import SubscribeClient from "./SubscribeClient";
import type { PlanKey } from "@/lib/stripe";

export const instant = false;

type Search = { plan?: string; canceled?: string; card?: string };

function parsePlan(v: string | undefined): PlanKey {
  if (v === "pro_monthly" || v === "pro_annual" || v === "free") return v;
  return "free";
}

export default async function SubscribePage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const user = await getSessionUser();
  const sp = await searchParams;
  const plan = parsePlan(sp.plan);

  if (!user) {
    const next = encodeURIComponent(`/subscribe?plan=${plan}`);
    redirect(`/login?next=${next}`);
  }

  return (
    <SubscribeClient
      plan={plan}
      canceled={sp.canceled === "1"}
      cardReady={sp.card === "ready"}
      userEmail={user.email}
      userName={user.name}
    />
  );
}
