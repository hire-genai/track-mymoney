"use client";

import { useEffect } from "react";
import styles from "./confirm-modal.module.css";

interface Props {
  open: boolean;
  title: string;
  body?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** "danger" uses a red confirm button; "primary" uses the brand color. */
  tone?: "danger" | "primary";
  onConfirm: () => void;
  onClose: () => void;
}

function DangerIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
      <line x1="12" y1="9" x2="12" y2="13" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  );
}

function PrimaryIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="10" />
      <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  );
}

export default function ConfirmModal({
  open,
  title,
  body,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "primary",
  onConfirm,
  onClose,
}: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Enter") onConfirm();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose, onConfirm]);

  if (!open) return null;

  const toneClass = tone === "danger" ? styles.toneDanger : styles.tonePrimary;
  const eyebrow = tone === "danger" ? "Confirm deletion" : "Please confirm";

  return (
    <div className={styles.overlay} onClick={onClose} role="presentation">
      <div
        className={`${styles.dialog} ${toneClass}`}
        onClick={(e) => e.stopPropagation()}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirmModalTitle"
      >
        <div className={styles.header}>
          <div className={`${styles.icon} ${tone === "danger" ? styles.iconDanger : styles.iconPrimary}`} aria-hidden>
            {tone === "danger" ? <DangerIcon /> : <PrimaryIcon />}
          </div>
          <div className={styles.titleWrap}>
            <div className={styles.eyebrow}>{eyebrow}</div>
            <h3 id="confirmModalTitle" className={styles.title}>{title}</h3>
          </div>
        </div>
        {body && <div className={styles.body}>{body}</div>}
        <div className={styles.actions}>
          <button type="button" className={styles.btnCancel} onClick={onClose} autoFocus>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`${styles.btnConfirm} ${tone === "danger" ? styles.btnConfirmDanger : styles.btnConfirmPrimary}`}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
