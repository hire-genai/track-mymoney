"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { AuthUser } from "@/lib/types";
import TopBar from "./TopBar";
import StatementsSection from "./StatementsSection";
import MonthsTab from "./MonthsTab";
import ComparisonTab from "./ComparisonTab";
import HouseholdTab from "./HouseholdTab";
import GoalsTab from "./GoalsTab";
import Icon, { type IconName } from "@/components/Icon";
import styles from "./dashboard.module.css";

// Dashboard tab dropped per user request — Insights is the single overview.
// URL keys preserved for back-compat; `?tab=dashboard` resolves to Insights.
type TabKey = "comparison" | "months" | "goals" | "couple" | "statements";

const TABS: Array<{ key: TabKey; label: string; icon: IconName }> = [
  { key: "months", label: "Smart Budget", icon: "calendar" },
  { key: "comparison", label: "Action Plan", icon: "line-chart" },
  { key: "goals", label: "Goals", icon: "target" },
  { key: "couple", label: "Household", icon: "heart" },
  { key: "statements", label: "Documents", icon: "file" },
];

const TAB_KEYS: readonly TabKey[] = ["months", "comparison", "goals", "couple", "statements"];

function parseTab(v: string | null): TabKey {
  // Legacy `?tab=dashboard` folds into Smart Budget (now the landing tab).
  if (v === "dashboard" || v === null || v === "") return "months";
  return (TAB_KEYS as readonly string[]).includes(v) ? (v as TabKey) : "months";
}

export default function DashboardApp({ user }: { user: AuthUser | null }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const urlTab = parseTab(searchParams.get("tab"));
  const [tab, setTab] = useState<TabKey>(urlTab);

  // Keep local tab state in sync with the URL so back/forward and deep links work.
  useEffect(() => {
    if (urlTab !== tab) setTab(urlTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlTab]);

  const switchTab = useCallback(
    (next: TabKey) => {
      if (next === tab) return;
      setTab(next);
      const params = new URLSearchParams(searchParams.toString());
      if (next === "comparison") params.delete("tab");
      else params.set("tab", next);
      const qs = params.toString();
      router.replace(qs ? `/dashboard?${qs}` : "/dashboard", { scroll: false });
    },
    [tab, router, searchParams],
  );

  return (
    <div className={styles.app}>
      <div className={styles.stickyShell}>
        <TopBar user={user} />
        <nav className={styles.tabBar} role="tablist" aria-label="Sections">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              aria-label={t.label}
              title={t.label}
              className={`${styles.tabBtn} ${tab === t.key ? styles.tabBtnActive : ""}`}
              onClick={() => switchTab(t.key)}
            >
              <Icon name={t.icon} size={16} />
              <span className={styles.tabBtnLabel}>{t.label}</span>
            </button>
          ))}
        </nav>
      </div>

      {/* Mount all panes once and toggle visibility — avoids unmount/remount
          churn when switching tabs, which was making the UI feel sluggish. */}
      <div style={{ display: tab === "comparison" ? "block" : "none" }}>
        <ComparisonTab />
      </div>
      <div style={{ display: tab === "months" ? "block" : "none" }}>
        <MonthsTab />
      </div>
      <div style={{ display: tab === "couple" ? "block" : "none" }}>
        <HouseholdTab />
      </div>
      <div style={{ display: tab === "goals" ? "block" : "none" }}>
        <GoalsTab />
      </div>
      <div style={{ display: tab === "statements" ? "block" : "none" }}>
        <StatementsSection />
      </div>
    </div>
  );
}
