"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import styles from "./notifications.module.css";

interface Notification {
  id: number;
  kind: string;
  title: string;
  body: string;
  ctaLabel: string | null;
  ctaUrl: string | null;
  createdAt: string;
  readAt: string | null;
}

export default function NotificationsBell() {
  const [items, setItems] = useState<Notification[]>([]);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { notifications: Notification[] };
      setItems(data.notifications);
    } catch {
      /* silent */
    }
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onEsc);
    };
  }, [open]);

  async function dismiss(id: number) {
    setItems((xs) => xs.filter((x) => x.id !== id));
    await fetch(`/api/notifications/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "dismiss" }),
    }).catch(() => {});
  }

  async function act(n: Notification) {
    await fetch(`/api/notifications/${n.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "read" }),
    }).catch(() => {});
    if (n.ctaUrl) {
      if (/^https?:\/\//.test(n.ctaUrl)) {
        window.open(n.ctaUrl, "_blank", "noopener,noreferrer");
      } else {
        window.location.href = n.ctaUrl;
      }
    }
  }

  const unread = items.filter((n) => !n.readAt).length;

  return (
    <div className={styles.bellWrap} ref={ref}>
      <button
        type="button"
        className={styles.bellBtn}
        onClick={() => setOpen((v) => !v)}
        aria-label="Notifications"
        title="Notifications"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unread > 0 && <span className={styles.bellDot}>{unread}</span>}
      </button>

      {open && (
        <div className={styles.bellPop} role="dialog" aria-label="Notifications panel">
          <div className={styles.bellHead}>
            <div className={styles.bellHeadTitle}>Notifications</div>
            {items.length > 0 && (
              <div className={styles.bellHeadSub}>{unread} unread · {items.length} total</div>
            )}
          </div>
          <div className={styles.bellList}>
            {items.length === 0 && (
              <div className={styles.bellEmpty}>You&apos;re all caught up.</div>
            )}
            {items.map((n) => (
              <div key={n.id} className={`${styles.bellItem} ${!n.readAt ? styles.bellItemUnread : ""}`}>
                <div className={styles.bellItemBody}>
                  <div className={styles.bellItemHead}>
                    <span className={`${styles.kindPill} ${styles[`kind_${n.kind}`] ?? ""}`}>{n.kind}</span>
                    <span className={styles.bellItemTime}>{timeAgo(n.createdAt)}</span>
                  </div>
                  <div className={styles.bellItemTitle}>{n.title}</div>
                  <div className={styles.bellItemText}>{n.body}</div>
                  <div className={styles.bellItemActions}>
                    {n.ctaUrl && n.ctaLabel && (
                      <button type="button" className={styles.bellCta} onClick={() => act(n)}>
                        {n.ctaLabel} →
                      </button>
                    )}
                    <button type="button" className={styles.bellDismiss} onClick={() => dismiss(n.id)}>
                      Dismiss
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function timeAgo(iso: string): string {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  const d = Math.floor(s / 86400);
  if (d < 30) return `${d}d ago`;
  return `${Math.floor(d / 30)}mo ago`;
}
