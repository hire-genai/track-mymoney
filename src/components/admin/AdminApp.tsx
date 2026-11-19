"use client";

import { useMemo, useState } from "react";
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
  const { kpis, signups, plans, customers, recentImports } = overview;
  const [query, setQuery] = useState("");
  const [planFilter, setPlanFilter] = useState<string>("all");
  const [tierFilter, setTierFilter] = useState<string>("all");
  const [promoteOnly, setPromoteOnly] = useState(false);
  const [sort, setSort] = useState<SortKey>("income");
  const [desc, setDesc] = useState(true);
  const [notifyFor, setNotifyFor] = useState<AdminCustomer | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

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
    <div className={styles.shell}>
      <header className={styles.header}>
        <div>
          <div className={styles.eyebrow}>Admin Console</div>
          <h1 className={styles.title}>Track-MyMoney · Product Overview</h1>
          <div className={styles.sub}>
            Signed in as <strong>{user.email}</strong>{" "}
            <span className={styles.adminTag}>Admin</span>
          </div>
        </div>
        <div className={styles.headerRight}>
          <div className={styles.timePill}>
            Live snapshot · {new Date().toLocaleString()}
          </div>
          <button
            type="button"
            className={styles.logoutBtn}
            onClick={async () => {
              await fetch("/api/auth/logout", { method: "POST" });
              router.replace("/login");
              router.refresh();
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

      <section className={styles.kpiGrid}>
        <KpiCard label="Total customers" value={kpis.totalUsers} tone="brand" accent={`+${kpis.newUsers7d} this week`} />
        <KpiCard label="Active (7d)" value={kpis.activeUsers7d} tone="accent" accent={`${pct(kpis.activeUsers7d, kpis.totalUsers)} of base`} />
        <KpiCard label="Paid customers" value={kpis.paidUsers} tone="good" accent={`${pct(kpis.paidUsers, kpis.totalUsers)} conversion`} />
        <KpiCard label="Est. MRR" value={`$${kpis.estMrrUsd.toLocaleString()}`} tone="brand" accent="Monthly recurring" />
        <KpiCard label="Hot leads" value={hotCount} tone="bad" accent="ready to upsell" />
        <KpiCard label="Warm leads" value={warmCount} tone="accent" accent="nurture queue" />
        <KpiCard label="Cold / onboard" value={coldCount} tone="muted" accent="activation nudge" />
        <KpiCard label="Past-due" value={kpis.pastDueUsers} tone={kpis.pastDueUsers > 0 ? "bad" : "muted"} accent="billing failed" />
        <KpiCard label="Households" value={kpis.partneredUsers} tone="partner" accent="partnered" />
        <KpiCard label="Imports (30d)" value={kpis.importsLast30d} tone="muted" accent={`${kpis.totalImports.toLocaleString()} all time`} />
        <KpiCard label="Transactions" value={kpis.totalTransactions.toLocaleString()} tone="muted" accent={`+${kpis.totalManualTxns.toLocaleString()} manual`} />
        <KpiCard label="Tracked income" value={`$${Math.round(kpis.totalTrackedIncomeUsd).toLocaleString()}`} tone="good" accent="sum of credits" />
      </section>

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
            <LegendDot color="var(--brand)" label="Savings" value={`$${Math.round(kpis.totalTrackedSavingsUsd).toLocaleString()} · ${savingsPct.toFixed(0)}%`} />
            <LegendDot color="var(--accent)" label="Needs" value={`$${Math.round(kpis.totalTrackedNeedsUsd).toLocaleString()} · ${needsPct.toFixed(0)}%`} />
            <LegendDot color="#f59e0b" label="Wants" value={`$${Math.round(kpis.totalTrackedWantsUsd).toLocaleString()} · ${wantsPct.toFixed(0)}%`} />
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

      <section className={styles.card}>
        <div className={styles.cardHead}>
          <div>
            <div className={styles.cardTitle}>Customers</div>
            <div className={styles.cardSub}>
              {filtered.length.toLocaleString()} of {customers.length.toLocaleString()} shown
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
                        ${Math.round(c.monthlyIncome).toLocaleString()}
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
                    {c.txnCount > 0 && <div className={styles.subNum}>{c.txnCount.toLocaleString()} txns</div>}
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
                          Idle ~${Math.round(c.idleCashEstimate).toLocaleString()} · {c.lifeStage}
                        </div>
                      </div>
                    )}
                  </td>
                  <td>
                    <button
                      type="button"
                      className={styles.notifyBtn}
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
      {flash && <div className={styles.flashToast}>{flash}</div>}
    </div>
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
  return new Date(iso).toLocaleDateString(undefined, {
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
