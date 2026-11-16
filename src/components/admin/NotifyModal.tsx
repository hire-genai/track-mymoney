"use client";

import { useState } from "react";
import type { AdminCustomer } from "@/lib/admin-data";
import styles from "./admin.module.css";

interface Props {
  customer: AdminCustomer;
  onClose: () => void;
  onSent: () => void;
}

const QUICK_TEMPLATES: Array<{
  label: string;
  title: string;
  body: string;
  ctaLabel: string;
  ctaUrl: string;
}> = [
  {
    label: "Fixed Deposit",
    title: "Put your idle cash to work",
    body: "We noticed cash sitting idle in your account. A 12-month Fixed Deposit could earn you steady, risk-free returns. Want to explore options?",
    ctaLabel: "See FD options",
    ctaUrl: "https://example.com/products/fd",
  },
  {
    label: "Mutual Fund SIP",
    title: "Start a Mutual Fund SIP",
    body: "Based on your saving habits, a monthly SIP in a diversified mutual fund could meaningfully grow your wealth over 5–10 years.",
    ctaLabel: "Browse funds",
    ctaUrl: "https://example.com/products/mf",
  },
  {
    label: "Term Insurance",
    title: "Protect your family with term insurance",
    body: "We don't see an insurance premium in your budget. A low-cost term plan can secure your family's future for the price of one dinner out per month.",
    ctaLabel: "Get a quote",
    ctaUrl: "https://example.com/products/term",
  },
  {
    label: "Upgrade to Pro",
    title: "You'd love Pro",
    body: "Unlock multi-account imports, advanced insights, and household mode. Upgrade today and get the first month free.",
    ctaLabel: "Upgrade now",
    ctaUrl: "/subscribe",
  },
];

export default function NotifyModal({ customer, onClose, onSent }: Props) {
  const [kind, setKind] = useState("suggestion");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [ctaLabel, setCtaLabel] = useState("");
  const [ctaUrl, setCtaUrl] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function applyTemplate(idx: number) {
    const t = QUICK_TEMPLATES[idx];
    setTitle(t.title);
    setBody(t.body);
    setCtaLabel(t.ctaLabel);
    setCtaUrl(t.ctaUrl);
  }

  async function send() {
    setError(null);
    setSending(true);
    try {
      const res = await fetch("/api/admin/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: customer.id,
          title,
          body,
          kind,
          ctaLabel: ctaLabel || undefined,
          ctaUrl: ctaUrl || undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to send.");
        return;
      }
      onSent();
    } catch {
      setError("Network error.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className={styles.modalBackdrop} onClick={onClose}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.modalHead}>
          <div>
            <div className={styles.modalEyebrow}>Push notification</div>
            <h2 className={styles.modalTitle}>Send to {customer.name}</h2>
            <div className={styles.modalSub}>{customer.email}</div>
          </div>
          <button className={styles.modalClose} onClick={onClose}>
            ×
          </button>
        </div>

        <div className={styles.modalBody}>
          <div className={styles.modalSection}>
            <div className={styles.modalLabel}>Suggested products for this customer</div>
            <div className={styles.recoChips}>
              {customer.recommendedProducts.length === 0 && (
                <span className={styles.muted}>Not enough transaction data yet.</span>
              )}
              {customer.recommendedProducts.map((p) => (
                <div key={p.product} className={styles.recoChip} title={p.reason}>
                  <strong>{p.product}</strong>
                  <span className={styles.recoScore}>{p.score}</span>
                </div>
              ))}
            </div>
          </div>

          <div className={styles.modalSection}>
            <div className={styles.modalLabel}>Quick templates</div>
            <div className={styles.templateRow}>
              {QUICK_TEMPLATES.map((t, i) => (
                <button key={t.label} type="button" className={styles.templateBtn} onClick={() => applyTemplate(i)}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.modalFormGrid}>
            <label className={styles.modalField}>
              <span>Kind</span>
              <select value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="suggestion">Suggestion</option>
                <option value="promotion">Promotion</option>
                <option value="system">System</option>
              </select>
            </label>
            <label className={styles.modalField}>
              <span>Title ({title.length}/120)</span>
              <input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="Put your idle cash to work" />
            </label>
            <label className={`${styles.modalField} ${styles.modalFieldFull}`}>
              <span>Body ({body.length}/1000)</span>
              <textarea rows={4} value={body} maxLength={1000} onChange={(e) => setBody(e.target.value)} placeholder="Short, friendly, action-focused." />
            </label>
            <label className={styles.modalField}>
              <span>CTA label</span>
              <input value={ctaLabel} onChange={(e) => setCtaLabel(e.target.value)} placeholder="See FD options" />
            </label>
            <label className={styles.modalField}>
              <span>CTA URL</span>
              <input value={ctaUrl} onChange={(e) => setCtaUrl(e.target.value)} placeholder="https://… or /subscribe" />
            </label>
          </div>

          {error && <div className={styles.modalError}>{error}</div>}
        </div>

        <div className={styles.modalFoot}>
          <button className={styles.modalCancel} onClick={onClose} disabled={sending}>
            Cancel
          </button>
          <button
            className={styles.modalSend}
            onClick={send}
            disabled={sending || !title.trim() || !body.trim()}
          >
            {sending ? "Sending…" : "Send notification"}
          </button>
        </div>
      </div>
    </div>
  );
}
