"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import styles from "./dashboard.module.css";

type PlanKey = "free" | "pro_monthly" | "pro_annual";

interface PlanResp {
  plan: PlanKey;
  status: string | null;
  periodEnd: string | null;
}

const PLAN_LABEL: Record<PlanKey, string> = {
  free: "Free",
  pro_monthly: "Pro Monthly",
  pro_annual: "Pro Annual",
};

export default function PlanChip() {
  const [plan, setPlan] = useState<PlanResp | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/billing/plan")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: PlanResp | null) => { if (!cancelled && d) setPlan(d); })
      .catch(() => { /* silent */ });
    return () => { cancelled = true; };
  }, []);

  if (!plan) return null;
  const isPaid = plan.plan !== "free";
  const active = plan.status != null && ["active", "trialing"].includes(plan.status);
  const variant = !isPaid ? "free" : active ? "active" : "warn";

  const title = isPaid
    ? `${PLAN_LABEL[plan.plan]}${plan.periodEnd ? ` · renews ${new Date(plan.periodEnd).toLocaleDateString()}` : ""}`
    : "Free plan — upgrade to unlock everything";

  return (
    <Link href="/profile" className={`${styles.planChip} ${styles[`planChip_${variant}`]}`} title={title}>
      <span className={styles.planChipDot} />
      <span className={styles.planChipText}>{PLAN_LABEL[plan.plan]}</span>
      {!isPaid && <span className={styles.planChipCta}>Upgrade</span>}
    </Link>
  );
}
