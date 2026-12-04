"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { AuthUser } from "@/lib/types";
import type { AdminCustomer, AdminOverview } from "@/lib/admin-data";
import NotifyModal from "./NotifyModal";
import styles from "./admin.module.css";

type SortKey =
  | "created"
  | "lastLogin"
  | "plan"
  | "txns"
  | "imports"
  | "email"
  | "income"
  | "savings";

interface Props {
  user: AuthUser;
  overview: AdminOverview;
}

export default function AdminApp({ user, overview }: Props) {
  const router = useRouter();
  const { kpis, signups, plans, customers, recentImports, llmByFeature, llmTopUsers, planLimits } = overview;
  const [query, setQuery] = useState("");
  const [planFilter, setPlanFilter] = useState<string>("all");
  const [tierFilter, setTierFilter] = useState<string>("all");
  const [promoteOnly, setPromoteOnly] = useState(false);
  const [sort, setSort] = useState<SortKey>("income");
  const [desc, setDesc] = useState(true);
  const [notifyFor, setNotifyFor] = useState<AdminCustomer | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"overview" | "customers" | "billing" | "settings">("overview");
  const [dateRange, setDateRange] = useState<"today" | "7d" | "30d" | "all">("30d");
  const [snapshotTime, setSnapshotTime] = useState<string>("");
  useEffect(() => {
    const tick = () => setSnapshotTime(new Date().toLocaleString("en-US"));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  const filtered = useMemo(() => {
    const qLower = query.trim().toLowerCase();
    let rows = customers.filter((c) => {
      if (planFilter !== "all" && c.plan !== planFilter) return false;
      if (tierFilter !== "all" && c.incomeTier !== tierFilter) return false;
      if (promoteOnly && !c.promoteAction) return false;
      if (!qLower) return true;
      return (
        c.email.toLowerCase().includes(qLower) ||
        c.name.toLowerCase().includes(qLower) ||
        c.location.toLowerCase().includes(qLower)
      );
    });
    rows = [...rows].sort((a, b) => cmp(a, b, sort));
    if (desc) rows.reverse();
    return rows;
  }, [customers, query, planFilter, tierFilter, promoteOnly, sort, desc]);

  const maxSignup = Math.max(1, ...signups.map((s) => s.count));
  const planTotal = plans.reduce((n, p) => n + p.count, 0) || 1;

  const hotCount = customers.filter((c) => c.promoteAction?.tier === "hot").length;
  const warmCount = customers.filter((c) => c.promoteAction?.tier === "warm").length;
  const coldCount = customers.filter((c) => c.promoteAction?.tier === "cold").length;

  // Tracked spend split for the KPI strip.
  const trackedSpend =
    kpis.totalTrackedSavingsUsd + kpis.totalTrackedNeedsUsd + kpis.totalTrackedWantsUsd || 1;
  const savingsPct = (kpis.totalTrackedSavingsUsd / trackedSpend) * 100;
  const needsPct = (kpis.totalTrackedNeedsUsd / trackedSpend) * 100;
  const wantsPct = (kpis.totalTrackedWantsUsd / trackedSpend) * 100;

  return (
    <main className={styles.shell} aria-labelledby="admin-title">
      <header className={styles.header}>
        <div>
          <div className={styles.eyebrow}>Admin Console</div>
          <h1 id="admin-title" className={styles.title}>Track-MyMoney · Product Overview</h1>
          <div className={styles.sub}>
            Signed in as <strong>{user.email}</strong>{" "}
            <span className={styles.adminTag}>Admin</span>
          </div>
        </div>
        <div className={styles.headerRight}>
          <select
            value={dateRange}
            onChange={(e) => setDateRange(e.target.value as typeof dateRange)}
            aria-label="Date range for visible metrics"
            title="Date range (visual only — most metrics still pull a 30-day window)"
            className={styles.rangeSelect}
          >
            <option value="today">Today</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="all">All time</option>
          </select>
          <div className={styles.timePill}>
            Live snapshot · <span suppressHydrationWarning>{snapshotTime}</span>
          </div>
          <button
            type="button"
            className={styles.logoutBtn}
            onClick={async () => {
              await fetch("/api/auth/logout", { method: "POST" });
              // Hard navigation — bypasses bfcache & stale React state so
              // the /login form doesn't flash the previous OTP step.
              window.location.replace("/login");
            }}
            title="Sign out"
            aria-label="Sign out"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M6 2H3.5A1.5 1.5 0 0 0 2 3.5v9A1.5 1.5 0 0 0 3.5 14H6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
              <path d="M10 5l3 3-3 3M13 8H6.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            Logout
          </button>
        </div>
      </header>

      <nav aria-label="Admin sections" className={styles.tabNav}>
        {([
          { k: "overview",  label: "Overview" },
          { k: "customers", label: "Customers & Users" },
          { k: "billing",   label: "Billing & Revenue" },
          { k: "settings",  label: "Settings & Integrations" },
        ] as const).map((t) => (
          <button
            key={t.k}
            type="button"
            onClick={() => setActiveTab(t.k)}
            aria-current={activeTab === t.k}
            className={`${styles.tab} ${activeTab === t.k ? styles.tabActive : ""}`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {activeTab === "overview" && (
      <>
      <section className={styles.kpiGrid}>
        <KpiCard label="Total customers" value={kpis.totalUsers} tone="brand" accent={`+${kpis.newUsers7d} this week`} />
        <KpiCard label="Active (7d)" value={kpis.activeUsers7d} tone="accent" accent={`${pct(kpis.activeUsers7d, kpis.totalUsers)} of base`} />
        <KpiCard label="Paid customers" value={kpis.paidUsers} tone="good" accent={`${pct(kpis.paidUsers, kpis.totalUsers)} conversion`} />
        <KpiCard label="Est. MRR" value={`$${kpis.estMrrUsd.toLocaleString("en-US")}`} tone="brand" accent="Monthly recurring" />
        <KpiCard label="Hot leads" value={hotCount} tone="bad" accent="ready to upsell" />
        <KpiCard label="Warm leads" value={warmCount} tone="accent" accent="nurture queue" />
        <KpiCard label="Cold / onboard" value={coldCount} tone="muted" accent="activation nudge" />
        <KpiCard label="Past-due" value={kpis.pastDueUsers} tone={kpis.pastDueUsers > 0 ? "bad" : "muted"} accent="billing failed" />
        <KpiCard label="Households" value={kpis.partneredUsers} tone="partner" accent="partnered" />
        <KpiCard label="Imports (30d)" value={kpis.importsLast30d} tone="muted" accent={`${kpis.totalImports.toLocaleString("en-US")} all time`} />
        <KpiCard label="Transactions" value={kpis.totalTransactions.toLocaleString("en-US")} tone="muted" accent={`+${kpis.totalManualTxns.toLocaleString("en-US")} manual`} />
        <KpiCard label="Tracked income" value={`$${Math.round(kpis.totalTrackedIncomeUsd).toLocaleString("en-US")}`} tone="good" accent="sum of credits" />
      </section>
      </>
      )}

      {activeTab === "billing" && (
      <section className={styles.kpiGrid} aria-label="LLM spend">
        <KpiCard
          label="LLM spend · today"
          value={`$${kpis.llmSpendTodayUsd.toFixed(kpis.llmSpendTodayUsd < 1 ? 4 : 2)}`}
          tone={kpis.llmBudgetUsd && kpis.llmSpendTodayUsd >= kpis.llmBudgetUsd ? "bad" : "brand"}
          accent={kpis.llmBudgetUsd
            ? `budget $${kpis.llmBudgetUsd.toFixed(2)} · ${((kpis.llmSpendTodayUsd / kpis.llmBudgetUsd) * 100).toFixed(0)}% used`
            : "no daily cap set"}
        />
        <KpiCard
          label="LLM spend · 30d"
          value={`$${kpis.llmSpend30dUsd.toFixed(2)}`}
          tone="accent"
          accent={`$${kpis.llmSpendAllTimeUsd.toFixed(2)} all time`}
        />
      </section>
      )}

      {activeTab === "settings" && (
      <section className={styles.kpiGrid} aria-label="LLM status">
        <KpiCard
          label="LLM calls · today"
          value={kpis.llmCallsToday.toLocaleString("en-US")}
          tone="muted"
          accent={`${kpis.llmTokensToday.toLocaleString("en-US")} tokens`}
        />
        <KpiCard
          label="LLM status"
          value={kpis.llmDisabled ? "DISABLED" : "LIVE"}
          tone={kpis.llmDisabled ? "bad" : "good"}
          accent={`model: ${kpis.llmModel}`}
        />
      </section>
      )}

      {activeTab === "billing" && (
      <section className={styles.chartsRow}>
        <div className={styles.card}>
          <div className={styles.cardHead}>
            <div>
              <div className={styles.cardTitle}>LLM spend by feature · last 30 days</div>
              <div className={styles.cardSub}>Estimated USD using LLM_PRICE_* env rates</div>
            </div>
            <div className={styles.badge}>${kpis.llmSpend30dUsd.toFixed(2)}</div>
          </div>
          {llmByFeature.length === 0 ? (
            <div className={styles.cardSub} style={{ padding: 10 }}>No LLM calls recorded yet.</div>
          ) : (
            <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ textAlign: "left", color: "#64748b" }}>
                  <th style={{ padding: "6px 8px" }}>Feature</th>
                  <th style={{ padding: "6px 8px", textAlign: "right" }}>Calls</th>
                  <th style={{ padding: "6px 8px", textAlign: "right" }}>Tokens</th>
                  <th style={{ padding: "6px 8px", textAlign: "right" }}>Cost (USD)</th>
                </tr>
              </thead>
              <tbody>
                {llmByFeature.map((r) => (
                  <tr key={r.feature} style={{ borderTop: "1px solid #eef2f7" }}>
                    <td style={{ padding: "6px 8px", fontFamily: "ui-monospace, Menlo, Consolas, monospace" }}>{r.feature}</td>
                    <td style={{ padding: "6px 8px", textAlign: "right" }}>{r.calls.toLocaleString("en-US")}</td>
                    <td style={{ padding: "6px 8px", textAlign: "right" }}>{r.tokens.toLocaleString("en-US")}</td>
                    <td style={{ padding: "6px 8px", textAlign: "right", fontWeight: 600 }}>${r.costUsd.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

      </section>
      )}

      {activeTab === "customers" && (
      <section className={styles.chartsRow}>
        <div className={styles.card}>
          <div className={styles.cardHead}>
            <div>
              <div className={styles.cardTitle}>Top LLM spenders · last 30 days</div>
              <div className={styles.cardSub}>Per-user cost attribution</div>
            </div>
            <div className={styles.badge}>{llmTopUsers.length}</div>
          </div>
          {llmTopUsers.length === 0 ? (
            <div className={styles.cardSub} style={{ padding: 10 }}>No LLM calls recorded yet.</div>
          ) : (
            <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ textAlign: "left", color: "#64748b" }}>
                  <th style={{ padding: "6px 8px" }}>User</th>
                  <th style={{ padding: "6px 8px", textAlign: "right" }}>Calls</th>
                  <th style={{ padding: "6px 8px", textAlign: "right" }}>Tokens</th>
                  <th style={{ padding: "6px 8px", textAlign: "right" }}>Cost (USD)</th>
                </tr>
              </thead>
              <tbody>
                {llmTopUsers.map((r, i) => (
                  <tr key={`${r.userId ?? "anon"}-${i}`} style={{ borderTop: "1px solid #eef2f7" }}>
                    <td style={{ padding: "6px 8px" }}>{r.email ?? <em style={{ color: "#94a3b8" }}>unattributed</em>}</td>
                    <td style={{ padding: "6px 8px", textAlign: "right" }}>{r.calls.toLocaleString("en-US")}</td>
                    <td style={{ padding: "6px 8px", textAlign: "right" }}>{r.tokens.toLocaleString("en-US")}</td>
                    <td style={{ padding: "6px 8px", textAlign: "right", fontWeight: 600 }}>${r.costUsd.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
      )}

      {activeTab === "overview" && <CampaignPanel />}

      {activeTab === "customers" && (
      <section className={styles.chartsRow}>
        <div className={styles.card}>
          <div className={styles.cardHead}>
            <div>
              <div className={styles.cardTitle}>Usage & Quotas (per user, last 30 days)</div>
              <div className={styles.cardSub}>Statements, receipts and LLM $ actually consumed. Amber ≥80%, red at cap.</div>
            </div>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", fontSize: 12, borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ textAlign: "left", color: "#64748b" }}>
                  <th style={{ padding: "6px 8px" }}>Email</th>
                  <th style={{ padding: "6px 8px" }}>Plan</th>
                  <th style={{ padding: "6px 8px", textAlign: "right" }}>Statements</th>
                  <th style={{ padding: "6px 8px", textAlign: "right" }}>Receipts</th>
                  <th style={{ padding: "6px 8px", textAlign: "right" }}>LLM $</th>
                  <th style={{ padding: "6px 8px" }}>Notify</th>
                </tr>
              </thead>
              <tbody>
                {customers.slice(0, 30).map((c) => {
                  // Live caps from the server (env-overridable), NOT hard-coded.
                  const caps = planLimits[c.plan] ?? planLimits.free;
                  const stmtLim = caps?.statements ?? 0;
                  const rcptLim = caps?.receipts ?? 0;
                  const llmLim  = caps?.llmBudgetUsd ?? 0;
                  const tone = (used: number, limit: number) =>
                    limit <= 0 ? "#0f172a" : used >= limit ? "#dc2626" : used / limit >= 0.8 ? "#d97706" : "#0f172a";
                  return (
                    <tr key={c.id} style={{ borderTop: "1px solid #eef2f7" }}>
                      <td style={{ padding: "6px 8px" }}>{c.email}</td>
                      <td style={{ padding: "6px 8px" }}>{c.plan}</td>
                      <td style={{ padding: "6px 8px", textAlign: "right", color: tone(c.statementsUsed, stmtLim), fontWeight: 600 }}>{c.statementsUsed}/{stmtLim}</td>
                      <td style={{ padding: "6px 8px", textAlign: "right", color: tone(c.receiptsUsed, rcptLim), fontWeight: 600 }}>{c.receiptsUsed}/{rcptLim}</td>
                      <td style={{ padding: "6px 8px", textAlign: "right", color: tone(c.llmSpend30dUsd, llmLim), fontWeight: 600 }}>${c.llmSpend30dUsd.toFixed(3)}/${llmLim.toFixed(2)}</td>
                      <td style={{ padding: "6px 8px" }}>
                        <button
                          type="button"
                          className={styles.rowNotifyBtn}
                          aria-label={`Send notification to ${c.email}`}
                          onClick={() => setNotifyFor(c)}
                        >
                          Notify
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>
      )}

      {activeTab === "overview" && (
      <section className={styles.chartsRow}>
        <div className={styles.card}>
          <div className={styles.cardHead}>
            <div>
              <div className={styles.cardTitle}>Signups · last 30 days</div>
              <div className={styles.cardSub}>Daily new customer accounts</div>
            </div>
            <div className={styles.badge}>{kpis.newUsers30d} total</div>
          </div>
          <div className={styles.sparkWrap}>
            {signups.map((s) => (
              <div key={s.day} className={styles.sparkCol} title={`${s.day}: ${s.count}`}>
                <div className={styles.sparkBar} style={{ height: `${(s.count / maxSignup) * 100}%` }} />
              </div>
            ))}
          </div>
          <div className={styles.sparkAxis}>
            <span>{signups[0]?.day.slice(5)}</span>
            <span>{signups[Math.floor(signups.length / 2)]?.day.slice(5)}</span>
            <span>{signups[signups.length - 1]?.day.slice(5)}</span>
          </div>
        </div>
      </section>
      )}

      {activeTab === "billing" && (
      <section className={styles.chartsRow}>
        <div className={styles.card}>
          <div className={styles.cardHead}>
            <div>
              <div className={styles.cardTitle}>Spend buckets</div>
              <div className={styles.cardSub}>Across all tracked transactions</div>
            </div>
            <div className={styles.badge}>20 · 60 · 20 target</div>
          </div>
          <div className={styles.bucketStack}>
            <div className={styles.bucketSeg} style={{ flexBasis: `${savingsPct}%`, background: "var(--brand)" }} title={`Savings ${savingsPct.toFixed(0)}%`} />
            <div className={styles.bucketSeg} style={{ flexBasis: `${needsPct}%`, background: "var(--accent)" }} title={`Needs ${needsPct.toFixed(0)}%`} />
            <div className={styles.bucketSeg} style={{ flexBasis: `${wantsPct}%`, background: "#f59e0b" }} title={`Wants ${wantsPct.toFixed(0)}%`} />
          </div>
          <div className={styles.bucketLegend}>
            <LegendDot color="var(--brand)" label="Savings" value={`$${Math.round(kpis.totalTrackedSavingsUsd).toLocaleString("en-US")} · ${savingsPct.toFixed(0)}%`} />
            <LegendDot color="var(--accent)" label="Needs" value={`$${Math.round(kpis.totalTrackedNeedsUsd).toLocaleString("en-US")} · ${needsPct.toFixed(0)}%`} />
            <LegendDot color="#f59e0b" label="Wants" value={`$${Math.round(kpis.totalTrackedWantsUsd).toLocaleString("en-US")} · ${wantsPct.toFixed(0)}%`} />
          </div>
        </div>

        <div className={styles.card}>
          <div className={styles.cardHead}>
            <div>
              <div className={styles.cardTitle}>Plan distribution</div>
              <div className={styles.cardSub}>Share of customers by tier</div>
            </div>
            <div className={styles.badge}>{plans.length} tiers</div>
          </div>
          <div className={styles.planList}>
            {plans.map((p) => {
              const share = (p.count / planTotal) * 100;
              return (
                <div key={p.plan} className={styles.planRow}>
                  <div className={styles.planLabel}>
                    <span className={`${styles.planDot} ${styles[`plan_${p.plan}`] ?? ""}`} />
                    <span className={styles.planName}>{p.plan}</span>
                  </div>
                  <div className={styles.planBarTrack}>
                    <div className={`${styles.planBarFill} ${styles[`plan_${p.plan}`] ?? ""}`} style={{ width: `${share}%` }} />
                  </div>
                  <div className={styles.planValue}>
                    {p.count} <span className={styles.planShare}>{share.toFixed(0)}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
      )}

      {activeTab === "customers" && (
      <section className={styles.card}>
        <div className={styles.cardHead}>
          <div>
            <div className={styles.cardTitle}>Customers</div>
            <div className={styles.cardSub}>
              {filtered.length.toLocaleString("en-US")} of {customers.length.toLocaleString("en-US")} shown
            </div>
          </div>
          <div className={styles.filters}>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search email, name or location…"
              className={styles.search}
            />
            <select value={planFilter} onChange={(e) => setPlanFilter(e.target.value)} className={styles.select}>
              <option value="all">All plans</option>
              {plans.map((p) => (
                <option key={p.plan} value={p.plan}>
                  {p.plan} ({p.count})
                </option>
              ))}
            </select>
            <select value={tierFilter} onChange={(e) => setTierFilter(e.target.value)} className={styles.select}>
              <option value="all">All income tiers</option>
              <option value="elite">Elite ($15k+/mo)</option>
              <option value="high">High ($6k-15k)</option>
              <option value="mid">Mid ($2k-6k)</option>
              <option value="low">Low (&lt;$2k)</option>
              <option value="unknown">Unknown</option>
            </select>
            <label className={styles.checkLabel}>
              <input type="checkbox" checked={promoteOnly} onChange={(e) => setPromoteOnly(e.target.checked)} />
              <span>Promote only</span>
            </label>
          </div>
        </div>

        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <Th label="Customer" col="email" sort={sort} desc={desc} setSort={setSort} setDesc={setDesc} />
                <th className={styles.thPlain}>Location</th>
                <Th label="Plan" col="plan" sort={sort} desc={desc} setSort={setSort} setDesc={setDesc} />
                <Th label="Monthly income" col="income" sort={sort} desc={desc} setSort={setSort} setDesc={setDesc} numeric />
                <th className={styles.thPlain}>Savings · Needs · Wants</th>
                <Th label="Savings rate" col="savings" sort={sort} desc={desc} setSort={setSort} setDesc={setDesc} numeric />
                <Th label="Imports" col="imports" sort={sort} desc={desc} setSort={setSort} setDesc={setDesc} numeric />
                <Th label="Joined" col="created" sort={sort} desc={desc} setSort={setSort} setDesc={setDesc} />
                <Th label="Last login" col="lastLogin" sort={sort} desc={desc} setSort={setSort} setDesc={setDesc} />
                <th className={styles.thPlain}>Promote</th>
                <th className={styles.thPlain}>Product fit</th>
                <th className={styles.thPlain}>Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.id} className={styles.row}>
                  <td>
                    <div className={styles.custCell}>
                      <div className={styles.avatar}>{initials(c.name || c.email)}</div>
                      <div>
                        <div className={styles.custName}>
                          {c.name}
                          {c.isAdmin && <span className={styles.adminBadge}>Admin</span>}
                          {c.partnered && <span className={styles.householdBadge}>Household</span>}
                        </div>
                        <div className={styles.custEmail}>{c.email}</div>
                      </div>
                    </div>
                  </td>
                  <td className={styles.muted}>{c.location}</td>
                  <td>
                    <span className={`${styles.planPill} ${styles[`plan_${c.plan}`] ?? ""}`}>{c.plan}</span>
                    {c.planStatus && c.planStatus !== "active" && (
                      <span className={`${styles.statusPill} ${styles[`status_${c.planStatus}`] ?? ""}`}>{c.planStatus}</span>
                    )}
                  </td>
                  <td className={styles.num}>
                    {c.monthlyIncome > 0 ? (
                      <>
                        ${Math.round(c.monthlyIncome).toLocaleString("en-US")}
                        <div className={`${styles.tierChip} ${styles[`tier_${c.incomeTier}`]}`}>
                          {c.incomeTier}
                        </div>
                      </>
                    ) : (
                      <span className={styles.muted}>—</span>
                    )}
                  </td>
                  <td>
                    <BucketBar
                      savings={c.savingsRate}
                      needs={c.needsRate}
                      wants={c.wantsRate}
                      hasData={c.savingsAmount + c.needsAmount + c.wantsAmount > 0}
                    />
                  </td>
                  <td className={styles.num}>
                    {c.savingsAmount + c.needsAmount + c.wantsAmount > 0
                      ? `${(c.savingsRate * 100).toFixed(0)}%`
                      : "—"}
                  </td>
                  <td className={styles.num}>
                    {c.importCount}
                    {c.txnCount > 0 && <div className={styles.subNum}>{c.txnCount.toLocaleString("en-US")} txns</div>}
                  </td>
                  <td className={styles.muted}>{fmtDate(c.createdAt)}</td>
                  <td className={styles.muted}>{c.lastLoginAt ? timeAgo(c.lastLoginAt) : "—"}</td>
                  <td>
                    {c.promoteAction ? (
                      <div className={`${styles.promote} ${styles[`promoteTier_${c.promoteAction.tier}`]}`}>
                        <div className={styles.promoteProduct}>{c.promoteAction.product}</div>
                        <div className={styles.promoteReason}>{c.promoteAction.reason}</div>
                      </div>
                    ) : (
                      <span className={styles.muted}>—</span>
                    )}
                  </td>
                  <td>
                    {c.recommendedProducts.length === 0 ? (
                      <span className={styles.muted}>—</span>
                    ) : (
                      <div className={styles.productStack}>
                        {c.recommendedProducts.slice(0, 3).map((p) => (
                          <span key={p.product} className={styles.productChip} title={`${p.reason} · score ${p.score}`}>
                            {p.product}
                            <span className={styles.productScore}>{p.score}</span>
                          </span>
                        ))}
                        <div className={styles.productMeta}>
                          Idle ~${Math.round(c.idleCashEstimate).toLocaleString("en-US")} · {c.lifeStage}
                        </div>
                      </div>
                    )}
                  </td>
                  <td>
                    <button
                      type="button"
                      className={styles.notifyBtn}
                      aria-label={`Send push notification to ${c.email}${c.unreadNotifications > 0 ? ` (${c.unreadNotifications} unread)` : ""}`}
                      onClick={() => setNotifyFor(c)}
                      title="Send a push notification to this customer"
                    >
                      Notify
                      {c.unreadNotifications > 0 && (
                        <span className={styles.notifyCount}>{c.unreadNotifications}</span>
                      )}
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={12} className={styles.empty}>
                    No customers match this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
      )}

      {activeTab === "customers" && (
      <section className={styles.card}>
        <div className={styles.cardHead}>
          <div>
            <div className={styles.cardTitle}>Recent imports</div>
            <div className={styles.cardSub}>Latest 20 statement uploads</div>
          </div>
          <div className={styles.badge}>{recentImports.length}</div>
        </div>
        <div className={styles.activityList}>
          {recentImports.length === 0 && <div className={styles.empty}>No imports yet.</div>}
          {recentImports.map((i) => (
            <div key={i.id} className={styles.activityRow}>
              <div className={styles.activityMain}>
                <div className={styles.activityTitle}>{i.filename}</div>
                <div className={styles.activitySub}>
                  {i.email} · Person {i.person} · {i.rowCount} rows
                </div>
              </div>
              <div className={styles.activityTime}>{timeAgo(i.createdAt)}</div>
            </div>
          ))}
        </div>
      </section>
      )}

      {activeTab === "settings" && (
      <section className={styles.card}>
        <div className={styles.cardHead}>
          <div>
            <div className={styles.cardTitle}>Integrations</div>
            <div className={styles.cardSub}>API keys, Stripe, SMTP — configured via env vars</div>
          </div>
        </div>
        <ul style={{ margin: 0, padding: "0 16px 16px 32px", fontSize: 13, lineHeight: 1.9, color: "#334155" }}>
          <li><b>LLM provider:</b> Azure OpenAI ({kpis.llmModel}) — set <code>AZURE_OPENAI_*</code>.</li>
          <li><b>Email:</b> SMTP via <code>SMTP_HOST / SMTP_USER / SMTP_PASS</code>.</li>
          <li><b>Billing:</b> Stripe — set <code>STRIPE_SECRET_KEY</code> + webhook secret.</li>
          <li><b>Database:</b> Neon Postgres — <code>DATABASE_URL</code>.</li>
          <li><b>Admin access:</b> <code>ADMIN_EMAILS</code> (comma-separated).</li>
          <li><b>LLM kill-switch:</b> <code>DISABLE_LLM=true</code> / <code>LLM_DAILY_BUDGET_USD</code>.</li>
        </ul>
      </section>
      )}

      {notifyFor && (
        <NotifyModal
          customer={notifyFor}
          onClose={() => setNotifyFor(null)}
          onSent={() => {
            setFlash(`Notification sent to ${notifyFor.email}`);
            setNotifyFor(null);
            router.refresh();
            setTimeout(() => setFlash(null), 3500);
          }}
        />
      )}
      {flash && (
        <div className={styles.flashToast} role="status" aria-live="polite">{flash}</div>
      )}
    </main>
  );
}

function BucketBar({
  savings,
  needs,
  wants,
  hasData,
}: {
  savings: number;
  needs: number;
  wants: number;
  hasData: boolean;
}) {
  if (!hasData) return <span className={styles.muted}>—</span>;
  const s = Math.round(savings * 100);
  const n = Math.round(needs * 100);
  const w = Math.round(wants * 100);
  return (
    <div className={styles.miniBucket} title={`Savings ${s}% · Needs ${n}% · Wants ${w}%`}>
      <span style={{ flex: s, background: "var(--brand)" }} />
      <span style={{ flex: n, background: "var(--accent)" }} />
      <span style={{ flex: w, background: "#f59e0b" }} />
    </div>
  );
}

function LegendDot({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <div className={styles.legendRow}>
      <span className={styles.legendDot} style={{ background: color }} />
      <span className={styles.legendLabel}>{label}</span>
      <span className={styles.legendValue}>{value}</span>
    </div>
  );
}

function Th({
  label,
  col,
  sort,
  desc,
  setSort,
  setDesc,
  numeric,
}: {
  label: string;
  col: SortKey;
  sort: SortKey;
  desc: boolean;
  setSort: (s: SortKey) => void;
  setDesc: (d: boolean) => void;
  numeric?: boolean;
}) {
  const active = sort === col;
  return (
    <th
      className={`${numeric ? styles.thNum : ""} ${styles.thSort} ${active ? styles.thActive : ""}`}
      onClick={() => {
        if (active) setDesc(!desc);
        else {
          setSort(col);
          setDesc(true);
        }
      }}
    >
      {label}
      <span className={styles.sortArrow}>{active ? (desc ? "▼" : "▲") : ""}</span>
    </th>
  );
}

function KpiCard({
  label,
  value,
  accent,
  tone,
}: {
  label: string;
  value: string | number;
  accent?: string;
  tone: "brand" | "accent" | "good" | "bad" | "muted" | "partner";
}) {
  return (
    <div className={`${styles.kpi} ${styles[`tone_${tone}`]}`}>
      <div className={styles.kpiLabel}>{label}</div>
      <div className={styles.kpiValue}>{value}</div>
      {accent && <div className={styles.kpiAccent}>{accent}</div>}
    </div>
  );
}

type CampaignTemplate = "upload_reminder" | "receipt_habit" | "asset_vault_loved_one" | "reactivate";

function CampaignPanel() {
  const [template, setTemplate] = useState<CampaignTemplate>("upload_reminder");
  const [daysNoUpload, setDaysNoUpload] = useState<number | "">(14);
  const [daysNoReceipt, setDaysNoReceipt] = useState<number | "">("");
  const [daysNoLogin, setDaysNoLogin] = useState<number | "">("");
  const [plan, setPlan] = useState<string>("");
  const [preview, setPreview] = useState<{ count: number; sample: Array<{ email: string }> } | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const filter = () => ({
    noUploadsSinceDays: typeof daysNoUpload === "number" ? daysNoUpload : undefined,
    noReceiptsSinceDays: typeof daysNoReceipt === "number" ? daysNoReceipt : undefined,
    lastLoginOlderThanDays: typeof daysNoLogin === "number" ? daysNoLogin : undefined,
    plan: plan || undefined,
  });

  async function run(mode: "preview" | "send") {
    setBusy(true); setResult(null);
    try {
      const res = await fetch(`/api/admin/campaigns?mode=${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ template, filter: filter(), ...(mode === "send" ? { confirm: true } : {}) }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) { setResult(`✗ ${data.error ?? "failed"}`); return; }
      if (mode === "preview") setPreview({ count: data.count, sample: data.sample });
      else {
        setResult(`✓ sent ${data.sent}, skipped ${data.skipped} of ${data.audienceSize}`);
        setPreview(null);
      }
    } finally { setBusy(false); }
  }

  return (
    <section className={styles.chartsRow}>
      <div className={styles.card}>
        <div className={styles.cardHead}>
          <div>
            <div className={styles.cardTitle}>Email Campaigns</div>
            <div className={styles.cardSub}>Reach users by activity. De-duped to 1 send per user per template per 24h.</div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end", padding: 12 }}>
          <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 2 }}>
            Template
            <select value={template} onChange={(e) => setTemplate(e.target.value as CampaignTemplate)} style={selStyle}>
              <option value="upload_reminder">Upload reminder</option>
              <option value="receipt_habit">Receipt habit nudge</option>
              <option value="asset_vault_loved_one">Asset Vault — for loved ones</option>
              <option value="reactivate">Re-activate (dormant)</option>
            </select>
          </label>
          <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 2 }}>
            No upload in ≥ days
            <input type="number" value={daysNoUpload} onChange={(e) => setDaysNoUpload(e.target.value === "" ? "" : Number(e.target.value))} style={inpStyle} />
          </label>
          <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 2 }}>
            No receipt in ≥ days
            <input type="number" value={daysNoReceipt} onChange={(e) => setDaysNoReceipt(e.target.value === "" ? "" : Number(e.target.value))} style={inpStyle} />
          </label>
          <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 2 }}>
            No login in ≥ days
            <input type="number" value={daysNoLogin} onChange={(e) => setDaysNoLogin(e.target.value === "" ? "" : Number(e.target.value))} style={inpStyle} />
          </label>
          <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 2 }}>
            Plan
            <select value={plan} onChange={(e) => setPlan(e.target.value)} style={selStyle}>
              <option value="">Any</option>
              <option value="free">Free</option>
              <option value="pro_monthly">Pro Monthly</option>
              <option value="pro_annual">Pro Annual</option>
            </select>
          </label>
          <button type="button" style={btnGhost} disabled={busy} onClick={() => run("preview")}>Preview</button>
          <button type="button" style={btnPrimary} disabled={busy} onClick={() => run("send")}>Send</button>
        </div>
        {preview && (
          <div style={{ padding: "4px 12px 12px", fontSize: 13, color: "#334155" }}>
            {preview.count} user{preview.count === 1 ? "" : "s"} match.
            {preview.sample.length > 0 && <> Sample: {preview.sample.map((s) => s.email).join(", ")}</>}
          </div>
        )}
        {result && <div style={{ padding: "4px 12px 12px", fontSize: 13, color: result.startsWith("✓") ? "#047857" : "#b91c1c" }}>{result}</div>}
      </div>
    </section>
  );
}

const selStyle: React.CSSProperties = { padding: "6px 10px", border: "1px solid #cbd5e1", borderRadius: 6, fontSize: 13 };
const inpStyle: React.CSSProperties = { padding: "6px 10px", border: "1px solid #cbd5e1", borderRadius: 6, fontSize: 13, width: 100 };
const btnPrimary: React.CSSProperties = { padding: "8px 14px", borderRadius: 8, background: "#059669", color: "#fff", border: "none", fontWeight: 600, fontSize: 13, cursor: "pointer" };
const btnGhost: React.CSSProperties = { padding: "8px 14px", borderRadius: 8, background: "#fff", color: "#0f172a", border: "1px solid #cbd5e1", fontWeight: 600, fontSize: 13, cursor: "pointer" };

function cmp(a: AdminCustomer, b: AdminCustomer, key: SortKey): number {
  switch (key) {
    case "email":
      return a.email.localeCompare(b.email);
    case "plan":
      return a.plan.localeCompare(b.plan);
    case "created":
      return a.createdAt.localeCompare(b.createdAt);
    case "lastLogin":
      return (a.lastLoginAt ?? "").localeCompare(b.lastLoginAt ?? "");
    case "txns":
      return a.txnCount - b.txnCount;
    case "imports":
      return a.importCount - b.importCount;
    case "income":
      return a.monthlyIncome - b.monthlyIncome;
    case "savings":
      return a.savingsRate - b.savingsRate;
  }
}

function pct(part: number, total: number): string {
  if (!total) return "0%";
  return `${Math.round((part / total) * 100)}%`;
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function timeAgo(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  const d = Math.floor(s / 86400);
  if (d < 30) return `${d}d ago`;
  if (d < 365) return `${Math.floor(d / 30)}mo ago`;
  return `${Math.floor(d / 365)}y ago`;
}

function initials(s: string): string {
  const parts = s.split(/\s+|@/).filter(Boolean);
  const first = parts[0]?.[0] ?? "?";
  const second = parts[1]?.[0] ?? "";
  return (first + second).toUpperCase();
}
