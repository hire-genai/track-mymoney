"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useCurrency } from "@/context/CurrencyContext";
import { useHideAmounts } from "@/context/HideAmountsContext";
import { useFinance } from "@/context/FinanceContext";
import { buildMultiMonthInsights } from "@/lib/insights";
import ConfirmModal from "./ConfirmModal";
import styles from "./insights.module.css";

interface InviteInfo {
  partner: { id: number; name: string; email: string } | null;
  pendingInvite: { id: number; email: string; createdAt: string; expiresAt: string } | null;
  history: Array<{ id: number; email: string; status: string; createdAt: string; expiresAt: string }>;
}

interface PartnerSummary {
  partner: { id: number; name: string; email: string } | null;
  months: string[];
  perMonth: Array<{
    month: string;
    income: number;
    savingsRate: number;
    buckets: {
      savings: { actual: number; target: number; topSubs: Array<{ sub: string; amount: number }> };
      needs:   { actual: number; target: number; topSubs: Array<{ sub: string; amount: number }> };
      wants:   { actual: number; target: number; topSubs: Array<{ sub: string; amount: number }> };
    };
  }>;
}

/**
 * Household tab (real two-account comparison).
 *   - Solo: shows invite CTA.
 *   - Partnered: side-by-side comparison, bucket-by-bucket, month-by-month,
 *     using aggregates fetched from /api/household/summary. No raw transactions
 *     ever cross the user boundary.
 */
export default function HouseholdTab() {
  const { authenticated, currentMonth, txns } = useFinance();
  const currency = useCurrency();
  const { mask } = useHideAmounts();
  const fmt = useCallback((v: number) => mask(currency.format(v, currentMonth)), [mask, currency, currentMonth]);

  const [invite, setInvite] = useState<InviteInfo | null>(null);
  const [partnerSummary, setPartnerSummary] = useState<PartnerSummary | null>(null);
  const [emailInput, setEmailInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadInvite = useCallback(async () => {
    const res = await fetch("/api/household/invite", { cache: "no-store" });
    if (res.ok) setInvite(await res.json());
  }, []);

  const loadPartner = useCallback(async () => {
    const res = await fetch("/api/household/summary", { cache: "no-store" });
    if (res.ok) setPartnerSummary(await res.json());
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    void loadInvite();
    void loadPartner();
  }, [authenticated, loadInvite, loadPartner]);

  async function sendInvite() {
    setBusy(true); setError(null); setNotice(null);
    try {
      const res = await fetch("/api/household/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: emailInput }),
      });
      const data = await res.json() as { ok?: boolean; error?: string; warning?: string };
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Could not send invite");
      setEmailInput("");
      if (data.warning) setNotice(data.warning);
      else setNotice("Invite sent — ask them to check their inbox.");
      await loadInvite();
    } catch (e) {
      setError((e as Error).message);
    } finally { setBusy(false); }
  }

  const [revokeTargetId, setRevokeTargetId] = useState<number | null>(null);
  function revokeInvite(id: number) { setRevokeTargetId(id); }
  async function doRevokeInvite() {
    const id = revokeTargetId;
    setRevokeTargetId(null);
    if (id == null) return;
    setBusy(true); setError(null);
    try {
      const res = await fetch(`/api/household/invite/${id}`, { method: "DELETE" });
      const data = await res.json() as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Revoke failed");
      await loadInvite();
    } catch (e) {
      setError((e as Error).message);
    } finally { setBusy(false); }
  }

  if (!authenticated) {
    return (
      <div className={styles.wrap}>
        <div className={styles.hero}>
          <h2 className={styles.heroTitle}>Household</h2>
          <p className={styles.heroSub}>Sign in to invite your partner and compare monthly budgets.</p>
        </div>
      </div>
    );
  }

  const partnered = !!invite?.partner;

  // Build my own multi-month insights from in-memory txns so we can show side-by-side.
  const myMulti = useMemo(() => {
    const months = Array.from(
      new Set([...Object.keys(txns.A ?? {}), ...Object.keys(txns.B ?? {})])
    )
      .filter((m) => ((txns.A?.[m]?.length ?? 0) + (txns.B?.[m]?.length ?? 0)) > 0)
      .sort((a, b) => new Date(`1 ${a}`).getTime() - new Date(`1 ${b}`).getTime());
    return buildMultiMonthInsights(months, (m) => [...(txns.A?.[m] ?? []), ...(txns.B?.[m] ?? [])]);
  }, [txns]);

  return (
    <div className={styles.wrap}>
      <div className={styles.hero}>
        <h2 className={styles.heroTitle}>Household</h2>
        <p className={styles.heroSub}>
          {partnered
            ? <>Compared with <b>{invite!.partner!.name}</b>. Only monthly bucket totals are shared — transactions stay private on both sides.</>
            : <>Invite your partner to compare monthly budgets side-by-side. Each of you keeps your own account.</>}
        </p>
      </div>

      {!partnered && (
        <section className={styles.planBlock}>
          <header className={styles.planBlockHead}>
            <div>
              <h3 className={styles.planBlockTitle}>Invite your partner</h3>
              <p className={styles.planBlockSub}>
                We&apos;ll email them a one-tap link. The partnership is <b>permanent</b> once they accept — only one partner per account.
              </p>
            </div>
          </header>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "8px 0 0" }}>
            <input
              type="email" placeholder="partner@example.com"
              value={emailInput} onChange={(e) => setEmailInput(e.target.value)}
              style={{ flex: "1 1 220px", minWidth: 0, padding: "8px 12px", border: "1px solid var(--border)", borderRadius: 8, fontSize: 14 }}
              disabled={busy || !!invite?.pendingInvite}
            />
            <button
              type="button" className={styles.simCta}
              onClick={sendInvite}
              disabled={busy || !emailInput.includes("@") || !!invite?.pendingInvite}
            >
              {busy ? "Sending…" : "Send invite"}
            </button>
          </div>
          {notice && <div style={{ color: "#047857", fontSize: 13, marginTop: 10 }}>✓ {notice}</div>}
          {error && <div style={{ color: "#b91c1c", fontSize: 13, marginTop: 10 }}>⚠ {error}</div>}

          {invite?.pendingInvite && (
            <div style={{ marginTop: 12, padding: 12, border: "1px dashed var(--border-soft)", borderRadius: 10, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span style={{ fontSize: 13 }}>
                Invite pending for <b>{invite.pendingInvite.email}</b> · expires {new Date(invite.pendingInvite.expiresAt).toLocaleDateString()}
              </span>
              <button type="button" onClick={() => revokeInvite(invite.pendingInvite!.id)} disabled={busy}
                style={{ marginLeft: "auto", padding: "4px 12px", border: "1px solid var(--border)", borderRadius: 8, fontSize: 12, background: "var(--bg-elev)", cursor: "pointer" }}>
                Revoke
              </button>
            </div>
          )}
        </section>
      )}

      {partnered && partnerSummary && (
        <HouseholdCompare
          partnerName={invite!.partner!.name}
          partner={partnerSummary}
          myMulti={myMulti}
          fmt={fmt}
        />
      )}

      <ConfirmModal
        open={revokeTargetId !== null}
        tone="danger"
        title="Revoke this invite?"
        body={<>The link will stop working immediately.</>}
        confirmLabel="Revoke"
        onConfirm={() => void doRevokeInvite()}
        onClose={() => setRevokeTargetId(null)}
      />
    </div>
  );
}

function HouseholdCompare({ partnerName, partner, myMulti, fmt }: {
  partnerName: string;
  partner: PartnerSummary;
  myMulti: ReturnType<typeof buildMultiMonthInsights>;
  fmt: (v: number) => string;
}) {
  // Union of months on either side so empty columns show as zero rather than disappear.
  const months = Array.from(new Set([
    ...myMulti.months,
    ...partner.months,
  ])).sort((a, b) => new Date(`1 ${a}`).getTime() - new Date(`1 ${b}`).getTime()).slice(-6);

  const rowsMe = new Map(myMulti.perMonth.map((p) => [p.month, p]));
  const rowsPt = new Map(partner.perMonth.map((p) => [p.month, p]));

  const peak = Math.max(1, ...months.flatMap((m) => {
    const me = rowsMe.get(m); const pt = rowsPt.get(m);
    return [
      me?.income ?? 0, me?.buckets.savings.actual ?? 0, me?.buckets.needs.actual ?? 0, me?.buckets.wants.actual ?? 0,
      pt?.income ?? 0, pt?.buckets.savings.actual ?? 0, pt?.buckets.needs.actual ?? 0, pt?.buckets.wants.actual ?? 0,
    ];
  }));

  return (
    <section className={styles.trendCard}>
      <div className={styles.trendHead}>
        <div>
          <h3 className={styles.trendTitle}>You vs {partnerName} — last {months.length} months</h3>
          <p className={styles.trendSub}>Four bars per month per side — Income, Savings, Needs, Wants. Hover a bar for the amount.</p>
        </div>
        <div className={styles.trendLegend}>
          <span><span className={`${styles.trendSwatch} ${styles.swatchIncome}`} />Income</span>
          <span><span className={`${styles.trendSwatch} ${styles.swatchSavings}`} />Savings</span>
          <span><span className={`${styles.trendSwatch} ${styles.swatchNeeds}`} />Needs</span>
          <span><span className={`${styles.trendSwatch} ${styles.swatchWants}`} />Wants</span>
        </div>
      </div>

      <div className={styles.householdCompareGrid}>
        {months.map((m) => {
          const me = rowsMe.get(m);
          const pt = rowsPt.get(m);
          return (
            <div key={m} className={styles.householdMonthCard}>
              <div className={styles.householdMonthTitle}>{m}</div>
              <div className={styles.householdSides}>
                <SideBars label="You" income={me?.income ?? 0} savings={me?.buckets.savings.actual ?? 0}
                  needs={me?.buckets.needs.actual ?? 0} wants={me?.buckets.wants.actual ?? 0} peak={peak} fmt={fmt} />
                <SideBars label={partnerName} income={pt?.income ?? 0} savings={pt?.buckets.savings.actual ?? 0}
                  needs={pt?.buckets.needs.actual ?? 0} wants={pt?.buckets.wants.actual ?? 0} peak={peak} fmt={fmt} />
              </div>
              <TopSubsRow me={me} pt={pt} partnerName={partnerName} fmt={fmt} />
            </div>
          );
        })}
      </div>
    </section>
  );
}

function SideBars({ label, income, savings, needs, wants, peak, fmt }: {
  label: string; income: number; savings: number; needs: number; wants: number; peak: number;
  fmt: (v: number) => string;
}) {
  const denom = Math.max(1, income);
  const rows = [
    { key: "income",  label: "Income",  value: income,  pct: 1,                                       cls: styles.barFillIncome },
    { key: "savings", label: "Savings", value: savings, pct: Math.max(0, savings) / denom,            cls: styles.barFillSavings },
    { key: "needs",   label: "Needs",   value: needs,   pct: Math.max(0, needs)   / denom,            cls: styles.barFillNeeds },
    { key: "wants",   label: "Wants",   value: wants,   pct: Math.max(0, wants)   / denom,            cls: styles.barFillWants },
  ];
  return (
    <div className={styles.householdSide}>
      <div className={styles.householdSideLabel}>{label}</div>
      <div className={styles.monthBars}>
        {rows.map((r) => {
          const h = Math.max(2, (r.value / peak) * 100);
          return (
            <div key={r.key} className={styles.barColumn} title={`${r.label}: ${fmt(r.value)}${r.key !== "income" ? ` · ${Math.round(r.pct * 100)}%` : ""}`}>
              <div className={`${styles.barFill} ${r.cls}`} style={{ height: `${h}%` }}>
                {h >= 12 && (
                  <span className={styles.barInnerLabel}>
                    {r.key === "income" ? "100%" : `${Math.round(r.pct * 100)}%`}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TopSubsRow({ me, pt, partnerName, fmt }: {
  me?: { buckets: { savings: { topSubs?: Array<{ sub: string; amount: number }>; topCuts?: Array<{ sub: string; amount: number }> }; needs: { topSubs?: Array<{ sub: string; amount: number }>; topCuts?: Array<{ sub: string; amount: number }> }; wants: { topSubs?: Array<{ sub: string; amount: number }>; topCuts?: Array<{ sub: string; amount: number }> } } };
  pt?: { buckets: { savings: { topSubs: Array<{ sub: string; amount: number }> }; needs: { topSubs: Array<{ sub: string; amount: number }> }; wants: { topSubs: Array<{ sub: string; amount: number }> } } };
  partnerName: string;
  fmt: (v: number) => string;
}) {
  const buckets: Array<{ key: "savings" | "needs" | "wants"; label: string }> = [
    { key: "savings", label: "Top Savings" },
    { key: "needs", label: "Top Needs" },
    { key: "wants", label: "Top Wants" },
  ];
  return (
    <div className={styles.householdTopSubs}>
      {buckets.map((b) => {
        // Prefer topCuts (full) on my side, fall back to topSubs (partner shape).
        const myList = (me?.buckets[b.key] as { topCuts?: Array<{ sub: string; amount: number }>; topSubs?: Array<{ sub: string; amount: number }> })?.topCuts
          ?? (me?.buckets[b.key] as { topSubs?: Array<{ sub: string; amount: number }> })?.topSubs
          ?? [];
        const ptList = pt?.buckets[b.key]?.topSubs ?? [];
        if (myList.length === 0 && ptList.length === 0) return null;
        return (
          <div key={b.key} className={styles.householdTopSubsBlock}>
            <div className={styles.householdTopSubsLabel}>{b.label}</div>
            <div className={styles.householdTopSubsCols}>
              <div>
                <div className={styles.householdTopSubsWho}>You</div>
                {myList.slice(0, 3).map((s) => (
                  <div key={s.sub} className={styles.householdTopSubsRow}>
                    <span title={s.sub}>{s.sub}</span>
                    <span>{fmt(s.amount)}</span>
                  </div>
                ))}
                {myList.length === 0 && <div className={styles.householdTopSubsEmpty}>—</div>}
              </div>
              <div>
                <div className={styles.householdTopSubsWho}>{partnerName}</div>
                {ptList.slice(0, 3).map((s) => (
                  <div key={s.sub} className={styles.householdTopSubsRow}>
                    <span title={s.sub}>{s.sub}</span>
                    <span>{fmt(s.amount)}</span>
                  </div>
                ))}
                {ptList.length === 0 && <div className={styles.householdTopSubsEmpty}>—</div>}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
