"use client";

import { useState } from "react";
import Link from "next/link";
import type { PlanKey } from "@/lib/stripe";
import styles from "./subscribe.module.css";

interface AppliedCoupon {
  code: string;
  discountLabel: string;
  durationLabel: string;
  originalAmount: number;
  discountedAmount: number;
  currency: string;
}

interface PreviewResponse {
  valid?: boolean;
  code: string;
  discountLabel: string;
  durationLabel: string;
  originalAmount: number;
  discountedAmount: number;
  currency: string;
  error?: string;
}

function formatMoney(minorUnits: number, currency: string): string {
  const major = minorUnits / 100;
  const upper = currency.toUpperCase();
  const symbol = upper === "USD" ? "$" : upper === "INR" ? "₹" : upper === "EUR" ? "€" : "";
  return symbol ? `${symbol}${major.toFixed(2)}` : `${major.toFixed(2)} ${upper}`;
}

interface PlanInfo {
  name: string;
  priceLabel: string;
  tagline: string;
  features: string[];
  cardNote: string;
}

const PLAN_INFO: Record<PlanKey, PlanInfo> = {
  free: {
    name: "Free",
    priceLabel: "$0 / forever",
    tagline: "Try the full experience with one bank statement upload.",
    features: [
      "1 bank statement upload (one-time)",
      "Smart Budget view",
      "AI-powered categorization",
      "Mobile + desktop access",
    ],
    cardNote:
      "We save a card on file so you can upgrade with one click later. You will NOT be charged for the Free plan.",
  },
  pro_monthly: {
    name: "Pro Monthly",
    priceLabel: "$5 / month",
    tagline: "Enough for every bank you use. Cancel anytime.",
    features: [
      "5 bank statements per month",
      "Action Plan — 6-month planning",
      "Unlimited Goals + monthly reminders",
      "Manual transactions",
      "Household — invite your partner",
    ],
    cardNote: "You will be charged $5 today and every month. Cancel anytime from your profile.",
  },
  pro_annual: {
    name: "Pro Annual",
    priceLabel: "$30 / year",
    tagline: "The full stack. Locked at launch price.",
    features: [
      "Unlimited bank statement uploads",
      "AI Adviser — chat with your money",
      "Everything in Pro Monthly",
      "Priority support",
      "Grandfathered pricing — forever",
    ],
    cardNote: "You will be charged $30 today for a full year of Pro Annual. Cancel anytime from your profile.",
  },
};

export default function SubscribeClient({
  plan,
  canceled,
  cardReady,
  userEmail,
  userName,
}: {
  plan: PlanKey;
  canceled: boolean;
  cardReady: boolean;
  userEmail: string;
  userName: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [couponOpen, setCouponOpen] = useState(false);
  const [couponInput, setCouponInput] = useState("");
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [applied, setApplied] = useState<AppliedCoupon | null>(null);
  const info = PLAN_INFO[plan];
  const isPaid = plan !== "free";

  async function applyCoupon() {
    const code = couponInput.trim();
    if (!code) return;
    setCouponBusy(true);
    setCouponError(null);
    try {
      const res = await fetch("/api/billing/coupon/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan, code }),
      });
      const data = (await res.json()) as PreviewResponse;
      if (!res.ok || !data.valid) {
        setCouponError(data.error ?? "Coupon not valid");
        return;
      }
      setApplied({
        code: data.code,
        discountLabel: data.discountLabel,
        durationLabel: data.durationLabel,
        originalAmount: data.originalAmount,
        discountedAmount: data.discountedAmount,
        currency: data.currency,
      });
    } catch (e) {
      setCouponError((e as Error).message);
    } finally {
      setCouponBusy(false);
    }
  }

  function removeCoupon() {
    setApplied(null);
    setCouponInput("");
    setCouponError(null);
  }

  // For paid plans, the UX is two steps:
  //  1. Update card details (Stripe Checkout in setup mode)
  //  2. Confirm & subscribe (Stripe Checkout in subscription mode)
  // `cardReady` is set on return from step 1 so the user lands on step 2.
  const step: "card" | "confirm" = isPaid && !cardReady ? "card" : "confirm";

  async function updateCard() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/billing/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nextPlan: plan }),
      });
      const data = (await res.json()) as { url?: string; error?: string; detail?: string };
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      setError(`${data.error ?? "Could not open card form"}${data.detail ? ` — ${data.detail}` : ""}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmSubscription() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan, ...(applied ? { code: applied.code } : {}) }),
      });
      const data = (await res.json()) as { url?: string; error?: string; detail?: string };
      if (data.url) {
        window.location.href = data.url;
        return;
      }
      setError(`${data.error ?? "Could not continue"}${data.detail ? ` — ${data.detail}` : ""}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const freeAction = updateCard; // Free plan: single step — save a card.

  return (
    <div className={styles.page}>
      <div className={styles.inner}>
        <Link href="/" className={styles.backLink}>
          ← Back to home
        </Link>

        <div className={styles.header}>
          <div className={styles.eyebrow}>
            {isPaid
              ? step === "card"
                ? "Step 1 of 2 · Card details"
                : "Step 2 of 2 · Confirm subscription"
              : "Confirm your plan"}
          </div>
          <h1 className={styles.title}>
            {step === "card" && isPaid ? (
              <>Update card for <span className={styles.accent}>{info.name}</span></>
            ) : (
              <>Add a card for <span className={styles.accent}>{info.name}</span></>
            )}
          </h1>
          <p className={styles.lead}>{info.tagline}</p>
        </div>

        {canceled && (
          <div className={styles.notice}>
            Checkout was canceled. You can try again whenever you&apos;re ready.
          </div>
        )}

        {isPaid && (
          <div className={styles.steps}>
            <div className={`${styles.step} ${styles.stepDone}`}>
              <span className={styles.stepDot}>{step === "confirm" ? "✓" : "1"}</span>
              <span>Update card details</span>
            </div>
            <div className={styles.stepLine} />
            <div className={`${styles.step} ${step === "confirm" ? styles.stepActive : ""}`}>
              <span className={styles.stepDot}>2</span>
              <span>Confirm subscription</span>
            </div>
          </div>
        )}

        <div className={styles.card}>
          <div className={styles.row}>
            <div className={styles.label}>Signed in as</div>
            <div className={styles.value}>
              <div>{userName}</div>
              <div className={styles.muted}>{userEmail}</div>
            </div>
          </div>

          <div className={styles.divider} />

          <div className={styles.row}>
            <div className={styles.label}>Plan</div>
            <div className={styles.value}>
              <div>{info.name}</div>
              <div className={styles.muted}>{info.priceLabel}</div>
            </div>
          </div>

          <div className={styles.divider} />

          <ul className={styles.features}>
            {info.features.map((f) => (
              <li key={f}>
                <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                  <path d="M2.5 7l3 3 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {f}
              </li>
            ))}
          </ul>

          <div className={styles.cardNote}>
            {isPaid && step === "card"
              ? "Before we start your subscription, add or update the card we'll charge. You will NOT be charged on this step — we only save the card. The actual subscription charge happens on the next step."
              : info.cardNote}
          </div>

          {error && <div className={styles.error}>{error}</div>}

          {!isPaid && (
            <button
              type="button"
              className={styles.cta}
              onClick={() => void freeAction()}
              disabled={busy}
            >
              {busy ? "Opening secure checkout…" : "Add card & continue →"}
            </button>
          )}

          {isPaid && step === "card" && (
            <button
              type="button"
              className={styles.cta}
              onClick={() => void updateCard()}
              disabled={busy}
            >
              {busy ? "Opening secure form…" : "Update card details →"}
            </button>
          )}

          {isPaid && step === "confirm" && (
            <>
              <div className={styles.cardOk}>
                ✓ Card saved. Review your plan and confirm below.
              </div>

              <div className={styles.couponBox}>
                {!applied && !couponOpen && (
                  <button
                    type="button"
                    className={styles.couponToggle}
                    onClick={() => setCouponOpen(true)}
                  >
                    Have a coupon code?
                  </button>
                )}
                {!applied && couponOpen && (
                  <>
                    <div className={styles.couponRow}>
                      <input
                        className={styles.couponInput}
                        placeholder="LAUNCH50"
                        value={couponInput}
                        onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                        disabled={couponBusy}
                      />
                      <button
                        type="button"
                        className={styles.couponApply}
                        onClick={() => void applyCoupon()}
                        disabled={couponBusy || !couponInput.trim()}
                      >
                        {couponBusy ? "Checking…" : "Apply"}
                      </button>
                    </div>
                    {couponError && <div className={styles.couponError}>{couponError}</div>}
                  </>
                )}
                {applied && (
                  <div className={styles.couponApplied}>
                    <div>
                      <span className={styles.couponAppliedStrong}>✓ {applied.code}</span>{" "}
                      — {applied.discountLabel} · {applied.durationLabel}. You pay{" "}
                      <span className={styles.couponStrike}>{formatMoney(applied.originalAmount, applied.currency)}</span>
                      <b>{formatMoney(applied.discountedAmount, applied.currency)}</b>
                    </div>
                    <button type="button" className={styles.couponRemove} onClick={removeCoupon}>
                      Remove
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                className={styles.cta}
                onClick={() => void confirmSubscription()}
                disabled={busy}
              >
                {busy
                  ? "Opening secure checkout…"
                  : applied
                    ? `Confirm & subscribe — ${formatMoney(applied.discountedAmount, applied.currency)} →`
                    : `Confirm & subscribe — ${info.priceLabel} →`}
              </button>
              <button
                type="button"
                className={styles.ctaGhost}
                onClick={() => void updateCard()}
                disabled={busy}
              >
                Use a different card
              </button>
            </>
          )}

          <div className={styles.secure}>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M6 1.5L2 3v4c0 2.5 1.8 4.8 4 5.4C8.2 11.8 10 9.5 10 7V3L6 1.5z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
            </svg>
            Secured by Stripe. We never see or store your card number.
          </div>

          <div className={styles.switchRow}>
            {plan !== "free" && (
              <Link href="/subscribe?plan=free" className={styles.switchLink}>
                Use Free plan instead
              </Link>
            )}
            {plan !== "pro_monthly" && (
              <Link href="/subscribe?plan=pro_monthly" className={styles.switchLink}>
                Switch to Pro Monthly
              </Link>
            )}
            {plan !== "pro_annual" && (
              <Link href="/subscribe?plan=pro_annual" className={styles.switchLink}>
                Switch to Pro Annual
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
