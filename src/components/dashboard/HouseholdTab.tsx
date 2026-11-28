"use client";

import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { useCurrency } from "@/context/CurrencyContext";
import { useHideAmounts } from "@/context/HideAmountsContext";
import { useFinance } from "@/context/FinanceContext";
import { buildMultiMonthInsights } from "@/lib/insights";
import ConfirmModal from "./ConfirmModal";
import NewSharedGoalModal from "./NewSharedGoalModal";
import styles from "./insights.module.css";

interface InviteInfo {
  partner: { id: number; name: string; email: string } | null;
  pendingInvite: { id: number; email: string; createdAt: string; expiresAt: string; acceptUrl?: string | null } | null;
  role?: "initiator" | "partner" | "solo";
  canInvite?: boolean;
  /** Initiator-side setting: what the partner may do with the Asset Vault. */
  partnerAssetAccess?: "view" | "edit" | "none";
  incomingPending?: { from: { name: string; email: string }; token: string; expiresAt: string } | null;
  history: Array<{ id: number; email: string; status: string; createdAt: string; expiresAt: string; acceptedAt: string | null; revokedAt: string | null }>;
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
  const { authenticated, currentMonth, txns, planFeatures } = useFinance();
  const currency = useCurrency();
  const { mask } = useHideAmounts();
  const fmt = useCallback((v: number) => mask(currency.format(v, currentMonth)), [mask, currency, currentMonth]);

  const [invite, setInvite] = useState<InviteInfo | null>(null);
  const [partnerSummary, setPartnerSummary] = useState<PartnerSummary | null>(null);
  const [emailInput, setEmailInput] = useState("");
  const [assetAccessInput, setAssetAccessInput] = useState<"view" | "edit" | "none">("view");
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

  const loadSharedGoals = useCallback(async () => {
    setGoalsLoading(true);
    try {
      const res = await fetch("/api/household/goals", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setSharedGoals(data.goals ?? []);
      }
    } catch (e) {
      console.error("Failed to load shared goals", e);
    } finally {
      setGoalsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    void loadInvite();
    void loadPartner();
    void loadSharedGoals();
  }, [authenticated, loadInvite, loadPartner, loadSharedGoals]);

  async function sendInvite() {
    setBusy(true); setError(null); setNotice(null);
    try {
      const res = await fetch("/api/household/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: emailInput, assetAccess: assetAccessInput }),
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

  const [revokePartnerOpen, setRevokePartnerOpen] = useState(false);
  const [partnerDetailsOpen, setPartnerDetailsOpen] = useState(false);
  const [sharedGoals, setSharedGoals] = useState<any[]>([]);
  const [goalsLoading, setGoalsLoading] = useState(false);

  // Asset-vault access toggle for existing partnerships. Reads the latest
  // server value from the invite payload and writes through the same
  // endpoint that Household uses during invite.
  const vaultAccess: "view" | "edit" | "none" = invite?.partnerAssetAccess ?? "view";
  const vaultShared = vaultAccess === "view" || vaultAccess === "edit";
  const vaultEditable = vaultAccess === "edit";
  async function saveVaultAccess(next: "view" | "edit" | "none") {
    setBusy(true); setError(null); setNotice(null);
    try {
      const res = await fetch("/api/household/partner/asset-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ access: next }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Could not update vault access");
      setNotice(
        next === "none" ? "Partner no longer has vault access."
        : next === "edit" ? "Partner can now view and edit the vault."
        : "Partner can now view the vault.",
      );
      await loadInvite();
    } catch (e) {
      setError((e as Error).message);
    } finally { setBusy(false); }
  }
  async function doRevokePartner() {
    setRevokePartnerOpen(false);
    setBusy(true); setError(null); setNotice(null);
    try {
      const res = await fetch(`/api/household/partner`, { method: "DELETE" });
      const data = await res.json() as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Could not revoke partner access");
      setNotice("Partner access revoked. You can send a new invite anytime.");
      setPartnerSummary(null);
      await loadInvite();
      await loadPartner();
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
        {partnered && invite?.role === "initiator" && (() => {
          const accepted = invite.history.find((h) => h.status === "accepted");
          const fmtDate = (iso: string | null | undefined) =>
            iso ? new Date(iso).toLocaleDateString(undefined, { dateStyle: "medium" }) : "—";
          return (
            <div style={{ marginTop: 10, border: "1px solid var(--border-soft)", borderRadius: 10, overflow: "hidden" }}>
              <button
                type="button"
                onClick={() => setPartnerDetailsOpen((o) => !o)}
                aria-expanded={partnerDetailsOpen}
                style={{ width: "100%", display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", background: "var(--bg-subtle)", border: "none", cursor: "pointer", fontSize: 13, textAlign: "left" }}
              >
                <span style={{ fontSize: 11, color: "var(--fg-muted)", flex: "0 0 auto", transform: partnerDetailsOpen ? "rotate(90deg)" : "none", transition: "transform 120ms" }}>▸</span>
                <span style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: "2px 10px", flex: "1 1 auto", minWidth: 0 }}>
                  <span style={{ display: "inline-flex", alignItems: "baseline", gap: 6, minWidth: 0 }}>
                    <b style={{ whiteSpace: "nowrap" }}>{invite.partner!.name}</b>
                    <span style={{ color: "var(--fg-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 }}>· {invite.partner!.email}</span>
                  </span>
                  <span style={{ display: "inline-flex", flexWrap: "wrap", gap: "0 10px", fontSize: 12, color: "var(--fg-muted)" }}>
                    <span style={{ whiteSpace: "nowrap" }}>Sent {fmtDate(accepted?.createdAt)}</span>
                    <span style={{ whiteSpace: "nowrap" }}>· Accepted {fmtDate(accepted?.acceptedAt)}</span>
                  </span>
                </span>
              </button>
              {partnerDetailsOpen && (
                <div style={{ padding: "10px 12px", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", borderTop: "1px solid var(--border-soft)" }}>
                  <button
                    type="button"
                    onClick={() => setRevokePartnerOpen(true)}
                    disabled={busy}
                    style={{ padding: "6px 14px", border: "1px solid #b91c1c", color: "#b91c1c", background: "transparent", borderRadius: 8, fontSize: 13, cursor: "pointer" }}
                  >
                    Revoke partner access
                  </button>
                  <span style={{ fontSize: 12, color: "var(--fg-muted)" }}>
                    Only you (the initiator) can unlink this household.
                  </span>
                </div>
              )}
            </div>
          );
        })()}
        {partnered && notice && <div style={{ color: "#047857", fontSize: 13, marginTop: 10 }}>✓ {notice}</div>}
        {partnered && error && <div style={{ color: "#b91c1c", fontSize: 13, marginTop: 10 }}>⚠ {error}</div>}
      </div>

      {!partnered && invite?.canInvite === false && (
        <section className={styles.planBlock}>
          <header className={styles.planBlockHead}>
            <div>
              <h3 className={styles.planBlockTitle}>You&apos;re the partner side of a household</h3>
              <p className={styles.planBlockSub}>
                {invite.incomingPending ? (
                  <>
                    <b>{invite.incomingPending.from.name}</b> ({invite.incomingPending.from.email}) invited you.
                    Open the invite email and click the accept link to join their household.
                    Only the inviter can start a household, so you can&apos;t send a separate invite.
                  </>
                ) : (
                  <>Only the household initiator (the user who sent the invite) can add a partner. You cannot start a new household from this account.</>
                )}
              </p>
            </div>
          </header>
          {invite.incomingPending && (
            <div style={{ marginTop: 12, padding: 14, background: "#dbeafe", border: "1px solid #38bdf8", borderRadius: 12, fontSize: 13, color: "#0369a1" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                <span style={{ fontSize: 18 }}>📬</span>
                <span style={{ fontWeight: 600 }}>You have a pending invite!</span>
              </div>
              <div>
                <b>{invite.incomingPending.from.name}</b> ({invite.incomingPending.from.email}) has invited you to join their household.
              </div>
              <div style={{ marginTop: 8, fontSize: 12, color: "#0369a1" }}>
                Check your email for the accept link. Expires {new Date(invite.incomingPending.expiresAt).toLocaleDateString()}.
              </div>
            </div>
          )}
        </section>
      )}

      {!partnered && invite?.canInvite !== false && (
        <section className={styles.planBlock}>
          <header className={styles.planBlockHead}>
            <div>
              <h3 className={styles.planBlockTitle}>Invite your partner</h3>
              <p className={styles.planBlockSub}>
                We&apos;ll email them a one-tap link. The partnership is <b>permanent</b> once they accept — only one partner per account.
              </p>
            </div>
          </header>
          <div data-tour="household-invite" style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "8px 0 0" }}>
            <input
              type="email" placeholder="partner@example.com"
              value={emailInput} onChange={(e) => setEmailInput(e.target.value)}
              style={{ flex: "1 1 220px", minWidth: 0, padding: "8px 12px", border: "1px solid var(--border)", borderRadius: 8, fontSize: 14 }}
              disabled={busy || !!invite?.pendingInvite}
            />
            <button
              type="button" className={styles.simCta}
              onClick={sendInvite}
              disabled={busy || !emailInput.includes("@") || !!invite?.pendingInvite || !planFeatures.household}
              title={!planFeatures.household ? "Inviting a partner is a Pro feature — upgrade to unlock." : undefined}
            >
              {busy ? "Sending…" : planFeatures.household ? "Send invite" : "Send invite (Pro)"}
            </button>
          </div>
          <VaultAccessPicker
            access={assetAccessInput}
            disabled={busy || !!invite?.pendingInvite}
            onChange={setAssetAccessInput}
          />
          {notice && <div style={{ color: "#047857", fontSize: 13, marginTop: 10 }}>✓ {notice}</div>}
          {error && <div style={{ color: "#b91c1c", fontSize: 13, marginTop: 10 }}>⚠ {error}</div>}

          {invite?.pendingInvite && (
            <div style={{ marginTop: 12, padding: 14, background: "#fef3c7", border: "1px solid #fcd34d", borderRadius: 12, display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
                <div style={{ fontSize: 20, flex: "0 0 auto" }}>⏱️</div>
                <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", justifyContent: "space-between" }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: "#92400e" }}>
                      Invite pending for <b>{invite.pendingInvite.email}</b>
                    </div>
                    <span style={{ fontSize: 11, background: "rgba(217, 119, 6, 0.1)", color: "#b45309", padding: "2px 8px", borderRadius: 4, whiteSpace: "nowrap" }}>
                      Expires {new Date(invite.pendingInvite.expiresAt).toLocaleDateString()}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: "#b45309" }}>
                    They'll receive an email with a one-tap accept link. If they don't see it in 5 minutes, share the backup link below.
                  </div>
                </div>
                <button type="button" onClick={() => revokeInvite(invite.pendingInvite!.id)} disabled={busy}
                  style={{ marginLeft: "auto", flex: "0 0 auto", padding: "6px 12px", border: "1px solid #fbbf24", borderRadius: 8, fontSize: 12, background: "transparent", color: "#b45309", cursor: "pointer", fontWeight: 500 }}>
                  Revoke
                </button>
              </div>
              {invite.pendingInvite.acceptUrl && (
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12, marginTop: 4 }}>
                  <span style={{ color: "#b45309", fontWeight: 500 }}>📋 Backup link:</span>
                  <input readOnly value={invite.pendingInvite.acceptUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    style={{ flex: "1 1 260px", minWidth: 0, padding: "6px 10px", border: "1px solid #fcd34d", borderRadius: 8, fontSize: 12, background: "#fffbeb" }} />
                  <button type="button"
                    onClick={() => { void navigator.clipboard?.writeText(invite.pendingInvite!.acceptUrl!); setNotice("Link copied"); }}
                    style={{ padding: "6px 12px", border: "1px solid #fcd34d", borderRadius: 8, fontSize: 12, background: "transparent", color: "#b45309", cursor: "pointer", fontWeight: 500 }}>
                    Copy
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {(partnered || !!invite?.pendingInvite) && invite?.role === "initiator" && (
        <section className={styles.planBlock}>
          <header className={styles.planBlockHead}>
            <div>
              <h3 className={styles.planBlockTitle}>
                Asset Vault access for{" "}
                <b>{partnered ? invite!.partner!.name : invite!.pendingInvite!.email}</b>
              </h3>
              <p className={styles.planBlockSub}>
                With your consent, your partner can see — and optionally edit — your Asset Vault.
                {partnered
                  ? " You can change this at any time."
                  : " Change it any time, even while the invite is still pending."}
              </p>
            </div>
          </header>
          <VaultAccessPicker
            access={vaultAccess}
            disabled={busy}
            onChange={(next) => void saveVaultAccess(next)}
          />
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

      {partnered && (
        <SharedGoalsSection
          goals={sharedGoals}
          loading={goalsLoading}
          isInitiator={invite?.role === "initiator"}
          partnerName={invite?.partner?.name ?? ""}
          onRefresh={loadSharedGoals}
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

      <ConfirmModal
        open={revokePartnerOpen}
        tone="danger"
        title={`Revoke ${invite?.partner?.name ?? "partner"}'s access?`}
        body={
          <>
            <b>{invite?.partner?.name ?? "Your partner"}</b> will immediately lose shared household access.
            Their own transactions and account are untouched. You can send a new invite — to anyone, including the same email — right after.
          </>
        }
        confirmLabel="Revoke access"
        onConfirm={() => void doRevokePartner()}
        onClose={() => setRevokePartnerOpen(false)}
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
  const months = useMemo(
    () => Array.from(new Set([...myMulti.months, ...partner.months]))
      .sort((a, b) => new Date(`1 ${a}`).getTime() - new Date(`1 ${b}`).getTime()),
    [myMulti.months, partner.months],
  );

  const rowsMe = useMemo(() => new Map(myMulti.perMonth.map((p) => [p.month, p])), [myMulti.perMonth]);
  const rowsPt = useMemo(() => new Map(partner.perMonth.map((p) => [p.month, p])), [partner.perMonth]);

  const [focus, setFocus] = useState<string>(months[months.length - 1] ?? "");
  useEffect(() => {
    if (!months.includes(focus) && months.length > 0) setFocus(months[months.length - 1]);
  }, [months, focus]);

  const idx = months.indexOf(focus);
  const canPrev = idx > 0;
  const canNext = idx >= 0 && idx < months.length - 1;
  const go = (step: number) => {
    const next = months[idx + step];
    if (next) setFocus(next);
  };

  if (months.length === 0) {
    return (
      <section className={styles.trendCard}>
        <div className={styles.trendHead}>
          <div>
            <h3 className={styles.trendTitle}>You vs {partnerName}</h3>
            <p className={styles.trendSub}>No months to compare yet — upload a statement on either side to see this view.</p>
          </div>
        </div>
      </section>
    );
  }

  const me = rowsMe.get(focus);
  const pt = rowsPt.get(focus);

  const trendPeak = Math.max(1, ...months.flatMap((m) => {
    const a = rowsMe.get(m); const b = rowsPt.get(m);
    return [a?.income ?? 0, b?.income ?? 0];
  }));

  return (
    <section className={styles.hhCompare}>
      <div className={styles.hhNav}>
        <div className={styles.hhNavHead}>
          <h3 className={styles.hhNavTitle}>You vs {partnerName}</h3>
          <span className={styles.hhNavSub}>Deep-dive comparison · {months.length} month{months.length === 1 ? "" : "s"} available</span>
        </div>
        <div className={styles.hhNavCtrls}>
          <button type="button" className={styles.hhNavBtn} onClick={() => go(-1)} disabled={!canPrev} aria-label="Previous month">‹</button>
          <MonthPicker months={months} value={focus} onChange={setFocus} />
          <button type="button" className={styles.hhNavBtn} onClick={() => go(1)} disabled={!canNext} aria-label="Next month">›</button>
        </div>
      </div>

      <div className={styles.hhMetrics}>
        <MetricTile tone="income"  label="Income"  mine={me?.income ?? 0}                  theirs={pt?.income ?? 0}                  partnerName={partnerName} fmt={fmt} />
        <MetricTile tone="savings" label="Savings" mine={me?.buckets.savings.actual ?? 0}  theirs={pt?.buckets.savings.actual ?? 0}  partnerName={partnerName} fmt={fmt} higherIsBetter />
        <MetricTile tone="needs"   label="Needs"   mine={me?.buckets.needs.actual ?? 0}    theirs={pt?.buckets.needs.actual ?? 0}    partnerName={partnerName} fmt={fmt} />
        <MetricTile tone="wants"   label="Wants"   mine={me?.buckets.wants.actual ?? 0}    theirs={pt?.buckets.wants.actual ?? 0}    partnerName={partnerName} fmt={fmt} lowerIsBetter />
      </div>

      <div className={styles.hhRatesRow}>
        <RateChip
          who="You"
          rate={safeRate(me?.buckets.savings.actual ?? 0, me?.income ?? 0)}
          tone="savings"
          trend={calculateTrend(months, (m) => rowsMe.get(m)?.buckets.savings.actual ?? 0)}
        />
        <RateChip
          who={partnerName}
          rate={safeRate(pt?.buckets.savings.actual ?? 0, pt?.income ?? 0)}
          tone="savings"
          trend={calculateTrend(months, (m) => rowsPt.get(m)?.buckets.savings.actual ?? 0)}
        />
        <HouseholdChip
          mine={me}
          theirs={pt}
          fmt={fmt}
        />
      </div>

      <div className={styles.hhStripWrap}>
        <div className={styles.hhStripHead}>
          <span className={styles.hhStripTitle}>Income trend — tap a month</span>
          <span className={styles.hhStripLegend}>
            <span><i className={`${styles.hhStripSwatch} ${styles.hhStripMine}`} />You</span>
            <span><i className={`${styles.hhStripSwatch} ${styles.hhStripTheirs}`} />{partnerName}</span>
          </span>
        </div>
        <div className={styles.hhStrip}>
          {months.map((m) => {
            const a = rowsMe.get(m)?.income ?? 0;
            const b = rowsPt.get(m)?.income ?? 0;
            const ha = Math.max(2, (a / trendPeak) * 100);
            const hb = Math.max(2, (b / trendPeak) * 100);
            const active = m === focus;
            return (
              <button
                type="button"
                key={m}
                className={`${styles.hhStripCol} ${active ? styles.hhStripColActive : ""}`}
                onClick={() => setFocus(m)}
                title={`${m} · You ${fmt(a)} · ${partnerName} ${fmt(b)}`}
              >
                <div className={styles.hhStripBars}>
                  <div className={`${styles.hhStripBar} ${styles.hhStripMine}`} style={{ height: `${ha}%` }} />
                  <div className={`${styles.hhStripBar} ${styles.hhStripTheirs}`} style={{ height: `${hb}%` }} />
                </div>
                <div className={styles.hhStripLabel}>{shortMonth(m)}</div>
              </button>
            );
          })}
        </div>
      </div>

      <BucketTrends
        months={months}
        focus={focus}
        rowsMe={rowsMe}
        rowsPt={rowsPt}
        partnerName={partnerName}
        fmt={fmt}
        onSelect={setFocus}
      />
    </section>
  );
}

type MonthRow = {
  month: string;
  income: number;
  buckets: {
    savings: { actual: number };
    needs: { actual: number };
    wants: { actual: number };
  };
};

function BucketTrends({ months, focus, rowsMe, rowsPt, partnerName, fmt, onSelect }: {
  months: string[];
  focus: string;
  rowsMe: Map<string, MonthRow>;
  rowsPt: Map<string, MonthRow>;
  partnerName: string;
  fmt: (v: number) => string;
  onSelect: (m: string) => void;
}) {
  const buckets: Array<{ key: "savings" | "needs" | "wants"; label: string; tone: string; hint: string }> = [
    { key: "savings", label: "Savings", tone: "savings", hint: "Higher is better" },
    { key: "needs",   label: "Needs",   tone: "needs",   hint: "Essentials spend" },
    { key: "wants",   label: "Wants",   tone: "wants",   hint: "Lower is better" },
  ];

  return (
    <div className={styles.hhBuckets}>
      {buckets.map((b) => {
        const peak = Math.max(1, ...months.map((m) => Math.max(
          rowsMe.get(m)?.buckets[b.key].actual ?? 0,
          rowsPt.get(m)?.buckets[b.key].actual ?? 0,
        )));

        const focusIdx = months.indexOf(focus);
        const prev = focusIdx > 0 ? months[focusIdx - 1] : null;
        const meNow = rowsMe.get(focus)?.buckets[b.key].actual ?? 0;
        const ptNow = rowsPt.get(focus)?.buckets[b.key].actual ?? 0;
        const mePrev = prev ? (rowsMe.get(prev)?.buckets[b.key].actual ?? 0) : 0;
        const ptPrev = prev ? (rowsPt.get(prev)?.buckets[b.key].actual ?? 0) : 0;
        const meDelta = prev ? meNow - mePrev : 0;
        const ptDelta = prev ? ptNow - ptPrev : 0;

        const gap = meNow - ptNow;

        return (
          <div key={b.key} className={`${styles.hhBucket} ${styles[`hhBucket_${b.tone}`]}`}>
            <div className={styles.hhBucketHead}>
              <div>
                <h4 className={styles.hhBucketTitle}>{b.label}</h4>
                <span className={styles.hhBucketHint}>{b.hint}</span>
              </div>
              <div className={styles.hhBucketGap}>
                <span className={styles.hhBucketGapLbl}>Focus gap</span>
                <span className={styles.hhBucketGapVal}>
                  {gap === 0 ? "— same" : `${gap > 0 ? "You +" : `${partnerName} +`}${fmt(Math.abs(gap))}`}
                </span>
              </div>
            </div>

            <div className={styles.hhBucketChart} style={{ ["--hh-cols" as string]: months.length } as React.CSSProperties}>
              {months.map((m) => {
                const a = rowsMe.get(m)?.buckets[b.key].actual ?? 0;
                const bb = rowsPt.get(m)?.buckets[b.key].actual ?? 0;
                const ha = Math.max(2, (a / peak) * 100);
                const hb = Math.max(2, (bb / peak) * 100);
                const active = m === focus;
                return (
                  <button
                    type="button"
                    key={m}
                    className={`${styles.hhBucketCol} ${active ? styles.hhBucketColActive : ""}`}
                    onClick={() => onSelect(m)}
                    title={`${m} · You ${fmt(a)} · ${partnerName} ${fmt(bb)}`}
                  >
                    <div className={styles.hhBucketBars}>
                      <div className={`${styles.hhBucketBar} ${styles.hhBucketBarMine}`}   style={{ height: `${ha}%` }} />
                      <div className={`${styles.hhBucketBar} ${styles.hhBucketBarTheirs}`} style={{ height: `${hb}%` }} />
                    </div>
                    <div className={styles.hhBucketLabel}>{shortMonth(m)}</div>
                  </button>
                );
              })}
            </div>

            <div className={styles.hhBucketFoot}>
              <SideFoot who="You"        value={meNow} delta={meDelta} hasPrev={!!prev} tone="mine"   fmt={fmt} goodWhen={b.key === "savings" ? "up" : b.key === "wants" ? "down" : "flat"} />
              <SideFoot who={partnerName} value={ptNow} delta={ptDelta} hasPrev={!!prev} tone="theirs" fmt={fmt} goodWhen={b.key === "savings" ? "up" : b.key === "wants" ? "down" : "flat"} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function SideFoot({ who, value, delta, hasPrev, tone, fmt, goodWhen }: {
  who: string; value: number; delta: number; hasPrev: boolean;
  tone: "mine" | "theirs";
  fmt: (v: number) => string;
  goodWhen: "up" | "down" | "flat";
}) {
  const sign = delta === 0 ? "equal" : delta > 0 ? "up" : "down";
  const good = hasPrev && goodWhen !== "flat" && ((goodWhen === "up" && sign === "up") || (goodWhen === "down" && sign === "down"));
  const bad  = hasPrev && goodWhen !== "flat" && ((goodWhen === "up" && sign === "down") || (goodWhen === "down" && sign === "up"));
  const deltaClass = !hasPrev
    ? styles.hhDeltaFlat
    : good ? styles.hhDeltaGood
    : bad  ? styles.hhDeltaBad
    : styles.hhDeltaNeutral;
  const arrow = sign === "equal" ? "·" : sign === "up" ? "▲" : "▼";

  return (
    <div className={styles.hhBucketFootRow}>
      <span className={`${styles.hhBucketFootDot} ${tone === "mine" ? styles.hhStripMine : styles.hhStripTheirs}`} />
      <span className={styles.hhBucketFootWho}>{who}</span>
      <span className={styles.hhBucketFootVal}>{fmt(value)}</span>
      <span className={`${styles.hhBucketFootDelta} ${deltaClass}`}>
        {hasPrev ? `${arrow} ${fmt(Math.abs(delta))}` : "— new"}
      </span>
    </div>
  );
}

function MonthPicker({ months, value, onChange }: {
  months: string[]; value: string; onChange: (m: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);
  const reversed = [...months].reverse();
  return (
    <div className={styles.hhPicker} ref={ref}>
      <button type="button" className={styles.hhPickerBtn} onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open}>
        <span>{value || "Select month"}</span>
        <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
      </button>
      {open && (
        <ul className={styles.hhPickerMenu} role="listbox">
          {reversed.map((m) => (
            <li key={m}>
              <button
                type="button"
                className={`${styles.hhPickerItem} ${m === value ? styles.hhPickerItemActive : ""}`}
                onClick={() => { onChange(m); setOpen(false); }}
                role="option"
                aria-selected={m === value}
              >
                {m}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function MetricTile({ tone, label, mine, theirs, partnerName, fmt, higherIsBetter, lowerIsBetter }: {
  tone: "income" | "savings" | "needs" | "wants";
  label: string; mine: number; theirs: number; partnerName: string;
  fmt: (v: number) => string;
  higherIsBetter?: boolean; lowerIsBetter?: boolean;
}) {
  const diff = mine - theirs;
  const max = Math.max(1, mine, theirs);
  const myPct = (mine / max) * 100;
  const thPct = (theirs / max) * 100;
  const sign = diff === 0 ? "equal" : diff > 0 ? "up" : "down";
  const youBetter = (higherIsBetter && diff > 0) || (lowerIsBetter && diff < 0);
  const youWorse  = (higherIsBetter && diff < 0) || (lowerIsBetter && diff > 0);
  const deltaClass = sign === "equal"
    ? styles.hhDeltaFlat
    : youBetter ? styles.hhDeltaGood
    : youWorse  ? styles.hhDeltaBad
    : styles.hhDeltaNeutral;

  // Highlight when difference > 15%
  const pctDiff = theirs > 0 ? Math.abs((mine - theirs) / theirs) * 100 : (mine > 0 ? 100 : 0);
  const isHighlighted = pctDiff > 15 && sign !== "equal";
  const highlightReason = diff > 0
    ? `You spend ${Math.round(pctDiff)}% more than ${partnerName}`
    : `${partnerName} spends ${Math.round(pctDiff)}% more than you`;

  return (
    <div className={`${styles.hhTile} ${styles[`hhTile_${tone}`]} ${isHighlighted ? styles.hhTileHighlight : ""}`}>
      <div className={styles.hhTileHead}>
        <span className={styles.hhTileLabel}>{label}</span>
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginLeft: "auto" }}>
          {isHighlighted && (
            <span
              style={{
                fontSize: 11,
                padding: "2px 8px",
                background: "rgba(239, 68, 68, 0.1)",
                color: "#dc2626",
                borderRadius: 4,
                fontWeight: 500
              }}
              title={highlightReason}
            >
              {diff > 0 ? "↑" : "↓"} {Math.round(pctDiff)}%
            </span>
          )}
          <span className={`${styles.hhTileDelta} ${deltaClass}`}>
            {sign === "equal" ? "— same" : `${diff > 0 ? "+" : "−"}${fmt(Math.abs(diff))}`}
          </span>
        </div>
      </div>
      <div className={styles.hhTileRow}>
        <span className={styles.hhTileWho}>You</span>
        <span className={styles.hhTileVal}>{fmt(mine)}</span>
      </div>
      <div className={styles.hhTileBarTrack}><div className={`${styles.hhTileBar} ${styles.hhTileBarMine}`} style={{ width: `${myPct}%` }} /></div>
      <div className={styles.hhTileRow}>
        <span className={styles.hhTileWho}>{partnerName}</span>
        <span className={styles.hhTileVal}>{fmt(theirs)}</span>
      </div>
      <div className={styles.hhTileBarTrack}><div className={`${styles.hhTileBar} ${styles.hhTileBarTheirs}`} style={{ width: `${thPct}%` }} /></div>
    </div>
  );
}

function calculateTrend(months: string[], getData: (m: string) => number): "up" | "down" | "flat" {
  if (months.length < 2) return "flat";
  const recent = months.slice(-3); // Last 3 months
  if (recent.length < 2) return "flat";
  const values = recent.map(getData);
  const first = values[0];
  const last = values[values.length - 1];
  if (Math.abs(last - first) < (first * 0.05)) return "flat"; // Within 5%, consider flat
  return last > first ? "up" : "down";
}

function RateChip({ who, rate, tone, trend }: { who: string; rate: number; tone: "savings"; trend?: "up" | "down" | "flat" }) {
  const pct = Math.round(rate * 100);
  const good = pct >= 20;
  const warn = pct >= 10 && pct < 20;
  const cls = good ? styles.hhRateGood : warn ? styles.hhRateWarn : styles.hhRateBad;

  const trendArrow = trend === "up" ? "📈" : trend === "down" ? "📉" : "→";
  const trendLabel = trend === "up" ? "improving" : trend === "down" ? "declining" : "stable";

  return (
    <div className={`${styles.hhRate} ${cls}`} title={`Savings trend (last 3 months): ${trendLabel}`}>
      <span className={styles.hhRateWho}>{who}</span>
      <span className={styles.hhRateVal}>{pct}%</span>
      <span className={styles.hhRateLbl}>savings rate · {trendArrow}</span>
    </div>
  );
}

function HouseholdChip({ mine, theirs, fmt }: {
  mine?: { income: number; buckets: { savings: { actual: number } } };
  theirs?: { income: number; buckets: { savings: { actual: number } } };
  fmt: (v: number) => string;
}) {
  const income = (mine?.income ?? 0) + (theirs?.income ?? 0);
  const savings = (mine?.buckets.savings.actual ?? 0) + (theirs?.buckets.savings.actual ?? 0);
  const rate = Math.round(safeRate(savings, income) * 100);
  return (
    <div className={`${styles.hhRate} ${styles.hhRateCombined}`}>
      <span className={styles.hhRateWho}>Household</span>
      <span className={styles.hhRateVal}>{fmt(income)}</span>
      <span className={styles.hhRateLbl}>joint income · {rate}% saved</span>
    </div>
  );
}

function safeRate(savings: number, income: number): number {
  if (!income || income <= 0) return 0;
  return Math.max(0, Math.min(1, savings / income));
}

function shortMonth(m: string): string {
  // "October 2025" -> "Oct"; "October" -> "Oct"
  const first = m.split(" ")[0] ?? m;
  return first.slice(0, 3);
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


/**
 * Checkbox-based picker for Asset Vault partner access.
 *   1st box: lets partner VIEW the vault (view or edit).
 *   2nd box: also lets partner EDIT (add / update / delete entries).
 * Unchecking the first collapses to "none"; checking the second escalates
 * view → edit. Used for both pre-invite (local state) and post-invite
 * (server save) flows so the UI is identical either side of acceptance.
 */
function VaultAccessPicker({
  access,
  disabled,
  onChange,
}: {
  access: "view" | "edit" | "none";
  disabled?: boolean;
  onChange: (next: "view" | "edit" | "none") => void;
}) {
  const shared = access === "view" || access === "edit";
  const editable = access === "edit";
  return (
    <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 10 }}>
      <label
        style={{
          display: "flex", alignItems: "flex-start", gap: 10,
          padding: "10px 12px", border: "1px solid var(--border-soft)",
          borderRadius: 10, cursor: disabled ? "not-allowed" : "pointer",
          background: shared ? "rgba(5, 150, 105, 0.06)" : "var(--bg-elev)",
          borderColor: shared ? "#059669" : "var(--border-soft)",
          transition: "background 120ms, border-color 120ms",
        }}
      >
        <input
          type="checkbox"
          checked={shared}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked ? "view" : "none")}
          style={{ marginTop: 3, width: 16, height: 16, accentColor: "#059669" }}
        />
        <span style={{ fontSize: 14, lineHeight: 1.4 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 2 }}>
            <b>👁️ View only</b>
            <span style={{ fontSize: 11, background: "rgba(5, 150, 105, 0.1)", color: "#047857", padding: "1px 6px", borderRadius: 3, fontWeight: 500 }}>Read-only</span>
          </div>
          <div style={{ fontSize: 12, color: "var(--fg-muted)", marginTop: 2 }}>
            Policies, accounts, documents and nominees — never your transactions.
          </div>
        </span>
      </label>
      <label
        style={{
          display: "flex", alignItems: "flex-start", gap: 10,
          padding: "10px 12px", border: "1px solid var(--border-soft)",
          borderRadius: 10,
          cursor: disabled || !shared ? "not-allowed" : "pointer",
          opacity: shared ? 1 : 0.55,
          background: editable ? "rgba(5, 150, 105, 0.06)" : "var(--bg-elev)",
          borderColor: editable ? "#059669" : "var(--border-soft)",
          transition: "background 120ms, border-color 120ms",
        }}
      >
        <input
          type="checkbox"
          checked={editable}
          disabled={disabled || !shared}
          onChange={(e) => onChange(e.target.checked ? "edit" : "view")}
          style={{ marginTop: 3, width: 16, height: 16, accentColor: "#059669" }}
        />
        <span style={{ fontSize: 14, lineHeight: 1.4 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 2 }}>
            <b>✏️ Edit</b>
            <span style={{ fontSize: 11, background: "rgba(5, 150, 105, 0.1)", color: "#047857", padding: "1px 6px", borderRadius: 3, fontWeight: 500 }}>Read & Write</span>
          </div>
          <div style={{ fontSize: 12, color: "var(--fg-muted)", marginTop: 2 }}>
            Full edit rights — add, update, or delete entries. Useful if you want them to keep the vault current.
          </div>
        </span>
      </label>
    </div>
  );
}

function SharedGoalsSection({ goals, loading, isInitiator, partnerName, onRefresh, fmt }: {
  goals: any[];
  loading: boolean;
  isInitiator: boolean;
  partnerName: string;
  onRefresh: () => void;
  fmt: (v: number) => string;
}) {
  const [creating, setCreating] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleCreateGoal(goal: any) {
    setSubmitting(true);
    try {
      const res = await fetch("/api/household/goals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(goal),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to create goal");
      }

      await onRefresh();
      return true;
    } catch (e) {
      throw e;
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <section className={styles.planBlock}>
        <header className={styles.planBlockHead}>
          <div>
            <h3 className={styles.planBlockTitle}>Shared savings goals</h3>
            <p className={styles.planBlockSub}>
              Create household goals together. Both of you can track progress and add monthly contributions.
            </p>
          </div>
          {isInitiator && (
            <button
              type="button"
              onClick={() => setCreating(true)}
              disabled={loading}
              className={styles.btnPrimary}
              style={{ marginTop: 0 }}
            >
              + New shared goal
            </button>
          )}
        </header>

      {loading ? (
        <div style={{ padding: "16px 0", textAlign: "center", color: "var(--fg-muted)", fontSize: 13 }}>
          Loading shared goals…
        </div>
      ) : goals.length === 0 ? (
        <div style={{ padding: "16px 0", textAlign: "center", color: "var(--fg-muted)", fontSize: 13 }}>
          No shared goals yet. {isInitiator ? "Create one to get started." : `Ask ${partnerName} to create one.`}
        </div>
      ) : (
        <div style={{ display: "grid", gap: 12, marginTop: 12 }}>
          {goals.map((goal) => (
            <SharedGoalCard
              key={goal.id}
              goal={goal}
              partnerName={partnerName}
              fmt={fmt}
              onUpdate={onRefresh}
            />
          ))}
        </div>
      )}
      </section>

      <NewSharedGoalModal
        open={creating}
        onClose={() => setCreating(false)}
        onCreate={handleCreateGoal}
        submitting={submitting}
      />
    </>
  );
}

function SharedGoalCard({ goal, partnerName, fmt, onUpdate }: {
  goal: any;
  partnerName: string;
  fmt: (v: number) => string;
  onUpdate: () => void;
}) {
  const total = (goal.monthlyContribution ?? 0) + (goal.partnerContribution ?? 0);
  const progress = total / (goal.target ?? 1);
  const pct = Math.min(100, Math.round(progress * 100));

  return (
    <div style={{ padding: 12, border: "1px solid var(--border-soft)", borderRadius: 8, display: "flex", gap: 12, alignItems: "flex-start" }}>
      <div style={{ fontSize: 24, flex: "0 0 auto" }}>{goal.icon}</div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h4 style={{ fontSize: 14, fontWeight: 600, marginBottom: 2, color: goal.color }}>{goal.name}</h4>
        <div style={{ fontSize: 12, color: "var(--fg-muted)", marginBottom: 8 }}>
          Target: {fmt(goal.target ?? 0)} · Due {goal.deadline}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8, fontSize: 12 }}>
          <div style={{ padding: "6px 8px", background: "var(--bg-subtle)", borderRadius: 6 }}>
            <div style={{ color: "var(--fg-muted)", marginBottom: 2 }}>Your contribution</div>
            <div style={{ fontSize: 13, fontWeight: 600 }}>{fmt(goal.monthlyContribution ?? 0)}/month</div>
          </div>
          <div style={{ padding: "6px 8px", background: "var(--bg-subtle)", borderRadius: 6 }}>
            <div style={{ color: "var(--fg-muted)", marginBottom: 2 }}>{partnerName}'s contribution</div>
            <div style={{ fontSize: 13, fontWeight: 600 }}>{fmt(goal.partnerContribution ?? 0)}/month</div>
          </div>
        </div>

        <div style={{ marginBottom: 6 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4, fontSize: 11 }}>
            <span style={{ color: "var(--fg-muted)" }}>Progress</span>
            <span style={{ fontWeight: 600 }}>{pct}%</span>
          </div>
          <div style={{ height: 6, background: "var(--bg-subtle)", borderRadius: 3, overflow: "hidden" }}>
            <div
              style={{
                height: "100%",
                background: goal.color,
                width: `${pct}%`,
                transition: "width 200ms",
              }}
            />
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
          {goal.status === "inprogress" ? (
            <>
              <button
                type="button"
                onClick={() => console.log("Update contribution")}
                style={{ padding: "4px 8px", fontSize: 11, border: "1px solid var(--border)", borderRadius: 4, background: "transparent", cursor: "pointer" }}
              >
                Update contribution
              </button>
              <button
                type="button"
                onClick={() => console.log("Pause goal")}
                style={{ padding: "4px 8px", fontSize: 11, border: "1px solid var(--border)", borderRadius: 4, background: "transparent", cursor: "pointer" }}
              >
                Pause
              </button>
            </>
          ) : (
            <span style={{ fontSize: 11, color: "var(--fg-muted)" }}>Status: {goal.status}</span>
          )}
        </div>
      </div>
    </div>
  );
}
