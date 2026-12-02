"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AuthUser } from "@/lib/types";
import type { PlanKey } from "@/lib/stripe";
import styles from "./profile.module.css";

interface Subscription {
  plan: PlanKey;
  status: string | null;
  periodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  hasCustomer: boolean;
  hasSubscription: boolean;
  uploads: { used: number; limit: number | null; remaining: number | null };
  features: {
    manualTxns: boolean;
    actionPlan: boolean;
    goals: boolean;
    household: boolean;
    aiAdviser: boolean;
  };
  inheritedFrom: { userId: number; name: string } | null;
}

const PLAN_NAME: Record<PlanKey, string> = {
  free: "Free",
  pro_monthly: "Pro Monthly",
  pro_annual: "Pro Annual",
};

const PLAN_PRICE: Record<PlanKey, string> = {
  free: "$0 / forever",
  pro_monthly: "$5 / month",
  pro_annual: "$30 / year",
};

const PLAN_TAGLINE: Record<PlanKey, string> = {
  free: "See how it works. Upgrade whenever you're ready.",
  pro_monthly: "Enough for every bank you use. Cancel anytime.",
  pro_annual: "The full stack — locked at launch price.",
};

const FEATURE_ROWS: Array<{ key: keyof Subscription["features"]; label: string; icon: string }> = [
  { key: "manualTxns", label: "Manual transactions", icon: "✎" },
  { key: "actionPlan", label: "Action Plan — 6-month planning", icon: "◴" },
  { key: "goals", label: "Unlimited Goals + reminders", icon: "◎" },
  { key: "household", label: "Household — invite partner", icon: "♥" },
  { key: "aiAdviser", label: "AI Adviser — chat with money", icon: "✦" },
];

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p.charAt(0).toUpperCase()).join("") || "U";
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  } catch {
    return "—";
  }
}

function statusLabel(status: string | null): string {
  if (!status) return "Free";
  switch (status) {
    case "active": return "Active";
    case "trialing": return "Trial";
    case "past_due": return "Past due";
    case "canceled": return "Canceled";
    case "incomplete": return "Incomplete";
    case "incomplete_expired": return "Expired";
    case "unpaid": return "Unpaid";
    default: return status;
  }
}

export default function ProfileClient({
  user,
  subscription,
  mfa,
  flashBillingSetup,
  flashBillingSuccess,
}: {
  user: AuthUser;
  subscription: Subscription;
  mfa: { enrolled: boolean };
  flashBillingSetup: boolean;
  flashBillingSuccess: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<"portal" | "pro_monthly" | "pro_annual" | "logout" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mfaEnrolled, setMfaEnrolled] = useState<boolean>(mfa.enrolled);
  const [mfaDisableCode, setMfaDisableCode] = useState("");
  const [mfaDisableErr, setMfaDisableErr] = useState<string | null>(null);
  const [mfaDisableBusy, setMfaDisableBusy] = useState(false);

  async function disableMfa() {
    setMfaDisableErr(null);
    setMfaDisableBusy(true);
    try {
      const res = await fetch("/api/mfa/disable", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: mfaDisableCode }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setMfaDisableErr(data.error ?? "Could not disable 2FA");
        return;
      }
      setMfaEnrolled(false);
      setMfaDisableCode("");
    } finally {
      setMfaDisableBusy(false);
    }
  }

  const isInherited = subscription.inheritedFrom != null;
  const isPaid = subscription.plan !== "free";
  const activeStatus = subscription.status != null && ["active", "trialing"].includes(subscription.status);
  const pendingCancel = isPaid && activeStatus && subscription.cancelAtPeriodEnd;
  const statusVariant = !isPaid
    ? "free"
    : pendingCancel
      ? "warn"
      : activeStatus
        ? "active"
        : subscription.status === "past_due" || subscription.status === "unpaid"
          ? "warn"
          : "inactive";

  async function openPortal() {
    setBusy("portal");
    setError(null);
    try {
      const res = await fetch("/api/billing/portal", { method: "POST" });
      const data = (await res.json()) as { url?: string; error?: string; detail?: string };
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      setError(`${data.error ?? "Could not open billing portal"}${data.detail ? ` — ${data.detail}` : ""}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function upgrade(plan: "pro_monthly" | "pro_annual") {
    setBusy(plan);
    setError(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan }),
      });
      const data = (await res.json()) as { url?: string; error?: string; detail?: string };
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      setError(`${data.error ?? "Could not start checkout"}${data.detail ? ` — ${data.detail}` : ""}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function logout() {
    setBusy("logout");
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/");
    router.refresh();
  }

  const quotaPct =
    subscription.uploads.limit == null
      ? 100
      : Math.min(100, Math.round((subscription.uploads.used / Math.max(1, subscription.uploads.limit)) * 100));

  return (
    <div className={styles.page}>
      <div className={styles.inner}>
        <div className={styles.topLinks}>
          <Link href="/dashboard" className={styles.backBtn} aria-label="Back to Track-MyMoney portal">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 18l-6-6 6-6" />
            </svg>
            <span>Back to Track-MyMoney Portal</span>
          </Link>
        </div>

        {(flashBillingSuccess || flashBillingSetup) && (
          <div className={styles.flash}>
            <span className={styles.flashIcon}>✓</span>
            <span>
              {flashBillingSuccess
                ? "Subscription active. Welcome to Pro — your account is all set."
                : "Card saved. You're set on Free — upgrade with one click anytime."}
            </span>
          </div>
        )}

        {/* Hero — identity + current plan at a glance */}
        <section className={`${styles.hero} ${isPaid ? styles.heroPaid : ""}`}>
          <div className={styles.heroTop}>
            <div className={styles.avatar}>{initials(user.name)}</div>
            <div className={styles.heroId}>
              <h1 className={styles.name}>{user.name}</h1>
              <div className={styles.email}>{user.email}</div>
            </div>
            <div className={`${styles.statusBadge} ${styles[`status_${statusVariant}`]}`}>
              <span className={styles.statusDot} />
              {pendingCancel ? "Canceled" : statusLabel(subscription.status)}
            </div>
          </div>

          <div className={styles.heroPlan}>
            <div>
              <div className={styles.heroPlanLabel}>Current plan</div>
              <div className={styles.heroPlanName}>{PLAN_NAME[subscription.plan]}</div>
              <div className={styles.heroPlanPrice}>{PLAN_PRICE[subscription.plan]}</div>
              <div className={styles.heroPlanTag}>{PLAN_TAGLINE[subscription.plan]}</div>
            </div>
            {isPaid && (
              <div className={styles.heroRenew}>
                <div className={styles.heroRenewLabel}>
                  {pendingCancel || subscription.status === "canceled" ? "Access ends" : "Renews on"}
                </div>
                <div className={styles.heroRenewDate}>{formatDate(subscription.periodEnd)}</div>
                {pendingCancel && (
                  <div className={styles.heroRenewNote}>Subscription canceled — will not renew</div>
                )}
              </div>
            )}
          </div>

          {error && <div className={styles.error}>{error}</div>}

          {isInherited ? (
            <div style={{ marginTop: 14, padding: 14, borderRadius: 10, background: "var(--bg-subtle)", border: "1px solid var(--border-soft)", fontSize: 14, lineHeight: 1.5 }}>
              <div style={{ fontWeight: 600, marginBottom: 4 }}>
                ♥ Included in {subscription.inheritedFrom!.name}&apos;s household
              </div>
              <div style={{ color: "var(--fg-muted)" }}>
                You get the same <b>{PLAN_NAME[subscription.plan]}</b> benefits — <b>no payment required from you</b> while you&apos;re linked.
                Billing, payment method, and cancellation are managed by {subscription.inheritedFrom!.name}.
              </div>
            </div>
          ) : (
            <div className={styles.heroActions}>
              {isPaid ? (
                <>
                  <button
                    type="button"
                    className={styles.btnPrimary}
                    onClick={() => void openPortal()}
                    disabled={busy === "portal"}
                  >
                    {busy === "portal" ? "Opening…" : "Manage billing & invoices"}
                  </button>
                  <button
                    type="button"
                    className={styles.btnOutline}
                    onClick={() => void openPortal()}
                    disabled={busy === "portal"}
                  >
                    {pendingCancel ? "Resume subscription" : "Cancel subscription"}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className={styles.btnPrimary}
                    onClick={() => void upgrade("pro_annual")}
                    disabled={busy === "pro_annual"}
                  >
                    {busy === "pro_annual" ? "Opening…" : "Upgrade to Pro Annual · $30/yr"}
                  </button>
                  <button
                    type="button"
                    className={styles.btnOutline}
                    onClick={() => void upgrade("pro_monthly")}
                    disabled={busy === "pro_monthly"}
                  >
                    {busy === "pro_monthly" ? "Opening…" : "Try Pro Monthly · $5/mo"}
                  </button>
                </>
              )}
            </div>
          )}
        </section>

        {/* Usage + card on file */}
        <div className={styles.twoCol}>
          <section className={styles.card}>
            <h2 className={styles.cardTitle}>Usage</h2>
            <div className={styles.usageNum}>
              <span className={styles.usageUsed}>{subscription.uploads.used}</span>
              <span className={styles.usageLim}>
                / {subscription.uploads.limit == null ? "∞" : subscription.uploads.limit}
              </span>
            </div>
            <div className={styles.usageLabel}>
              {subscription.uploads.limit == null
                ? "Unlimited statement uploads"
                : `statement uploads ${subscription.plan === "free" ? "(lifetime)" : "(this period)"}`}
            </div>
            <div className={styles.meter}>
              <div
                className={styles.meterFill}
                style={{ width: `${subscription.uploads.limit == null ? 15 : quotaPct}%` }}
              />
            </div>
            {!isPaid && subscription.uploads.limit != null && subscription.uploads.used >= subscription.uploads.limit && (
              <div className={styles.usageWarn}>
                You&apos;ve used your free upload. Upgrade to keep going.
              </div>
            )}
          </section>

          {!isInherited && (
          <section className={styles.card}>
            <h2 className={styles.cardTitle}>Payment method</h2>
            <div className={styles.payRow}>
              <div className={styles.payIcon}>💳</div>
              <div className={styles.payText}>
                <div className={styles.payTitle}>
                  {subscription.hasCustomer ? "Card on file" : "No card yet"}
                </div>
                <div className={styles.paySub}>
                  {subscription.hasCustomer
                    ? "Secured and managed by Stripe"
                    : "Add a card to upgrade with one click"}
                </div>
              </div>
            </div>
            {subscription.hasCustomer ? (
              <button
                type="button"
                className={styles.btnGhost}
                onClick={() => void openPortal()}
                disabled={busy === "portal"}
              >
                {busy === "portal" ? "Opening…" : "Update payment method"}
              </button>
            ) : (
              <Link href="/subscribe?plan=free" className={styles.btnGhost}>
                Add a card
              </Link>
            )}
          </section>
          )}
        </div>

        {/* Feature grid */}
        <section className={styles.card}>
          <h2 className={styles.cardTitle}>What&apos;s included on your plan</h2>
          <div className={styles.features}>
            {FEATURE_ROWS.map((f) => {
              const on = subscription.features[f.key];
              return (
                <div key={f.key} className={`${styles.feat} ${on ? styles.featOn : styles.featOff}`}>
                  <div className={styles.featIcon}>{on ? "✓" : "—"}</div>
                  <div className={styles.featLabel}>{f.label}</div>
                </div>
              );
            })}
          </div>
          {!isPaid && !isInherited && (
            <div className={styles.upsellRow}>
              <div>
                <div className={styles.upsellTitle}>Unlock everything</div>
                <div className={styles.upsellSub}>
                  Pro Annual is just $2.50/mo effectively — includes AI Adviser.
                </div>
              </div>
              <button
                type="button"
                className={styles.btnPrimary}
                onClick={() => void upgrade("pro_annual")}
                disabled={busy === "pro_annual"}
              >
                {busy === "pro_annual" ? "Opening…" : "Upgrade"}
              </button>
            </div>
          )}
        </section>

        {/* Two-factor authentication */}
        <section className={styles.card}>
          <h2 className={styles.cardTitle}>Two-factor authentication</h2>
          <div className={styles.row}>
            <div className={styles.rowLabel}>Status</div>
            <div className={styles.rowValue}>
              {mfaEnrolled ? (
                <span style={{ color: "#059669", fontWeight: 600 }}>✓ Enabled</span>
              ) : (
                <span style={{ color: "#b45309", fontWeight: 600 }}>Not enabled</span>
              )}
            </div>
          </div>
          <p style={{ fontSize: 13, color: "var(--fg-muted)", margin: "8px 0 14px", lineHeight: 1.5 }}>
            {mfaEnrolled
              ? "You'll be asked for a 6-digit code from your authenticator app on every sign-in."
              : "Protect your account with Google Authenticator, 1Password, Authy, or any TOTP app. Takes about a minute."}
          </p>
          {mfaEnrolled ? (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-start" }}>
              <input
                value={mfaDisableCode}
                onChange={(e) => setMfaDisableCode(e.target.value)}
                placeholder="Current 6-digit code"
                inputMode="numeric"
                autoComplete="one-time-code"
                style={{ padding: "10px 12px", border: "1px solid var(--border-soft)", borderRadius: 8, fontSize: 14, letterSpacing: 3, width: 180 }}
              />
              <button
                type="button"
                className={styles.btnOutline}
                onClick={() => void disableMfa()}
                disabled={mfaDisableBusy || !/^\d{6}$/.test(mfaDisableCode)}
              >
                {mfaDisableBusy ? "Disabling…" : "Disable 2FA"}
              </button>
            </div>
          ) : (
            <Link href="/mfa?mode=enroll" className={styles.btnPrimary} style={{ display: "inline-block", textDecoration: "none" }}>
              Enable 2FA
            </Link>
          )}
          {mfaDisableErr && <div className={styles.error} style={{ marginTop: 10 }}>{mfaDisableErr}</div>}
        </section>

        {/* Account */}
        <section className={styles.card}>
          <h2 className={styles.cardTitle}>Account</h2>
          <div className={styles.row}>
            <div className={styles.rowLabel}>Name</div>
            <div className={styles.rowValue}>{user.name}</div>
          </div>
          <div className={styles.row}>
            <div className={styles.rowLabel}>Email</div>
            <div className={styles.rowValue}>{user.email}</div>
          </div>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.btnGhost}
              onClick={() => void logout()}
              disabled={busy === "logout"}
            >
              {busy === "logout" ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
