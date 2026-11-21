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

  // Post-login deep-link into Stripe Checkout. The pricing CTAs on the landing
  // bounce unauthenticated users to /login?next=/dashboard?subscribe=plan_X;
  // once they land here we start checkout and strip the query so a refresh
  // doesn't re-trigger it.
  useEffect(() => {
    const subscribe = searchParams.get("subscribe");
    if (!subscribe) return;
    if (subscribe !== "pro_monthly" && subscribe !== "pro_annual") return;
    if (!user) return;
    void (async () => {
      try {
        const res = await fetch("/api/billing/checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ plan: subscribe }),
        });
        const data = (await res.json()) as { url?: string };
        if (data.url) window.location.href = data.url;
      } catch { /* silent — user can retry from /pricing */ }
    })();
    const params = new URLSearchParams(searchParams.toString());
    params.delete("subscribe");
    router.replace(`/dashboard${params.toString() ? `?${params.toString()}` : ""}`, { scroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // The in-app tour (mounted in TopBar) dispatches this event to jump the user
  // to the tab a given slide is describing, so the spotlight can highlight it.
  useEffect(() => {
    function onTourSwitch(e: Event) {
      const detail = (e as CustomEvent<{ tab?: string }>).detail;
      const next = detail?.tab;
      if (!next) return;
      if ((TAB_KEYS as readonly string[]).includes(next)) {
        setTab(next as TabKey);
        const params = new URLSearchParams(searchParams.toString());
        if (next === "comparison") params.delete("tab"); else params.set("tab", next);
        const qs = params.toString();
        router.replace(qs ? `/dashboard?${qs}` : "/dashboard", { scroll: false });
      }
    }
    window.addEventListener("tour:switch-tab", onTourSwitch);
    return () => window.removeEventListener("tour:switch-tab", onTourSwitch);
  }, [router, searchParams]);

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
      <div className={styles.dashBackdrop} aria-hidden="true">
        <div className={styles.dashOrbA} />
        <div className={styles.dashOrbB} />
        <div className={styles.dashOrbC} />
        <div className={styles.dashGrid} />
      </div>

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
              data-tour={`tab-${t.key}`}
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
