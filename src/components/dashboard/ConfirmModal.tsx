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

  return (
    <div className={styles.overlay} onClick={onClose} role="presentation">
      <div
        className={styles.dialog}
        onClick={(e) => e.stopPropagation()}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirmModalTitle"
      >
        <div className={styles.header}>
          <div className={`${styles.icon} ${tone === "danger" ? styles.iconDanger : styles.iconPrimary}`} aria-hidden>
            {tone === "danger" ? "!" : "?"}
          </div>
          <h3 id="confirmModalTitle" className={styles.title}>{title}</h3>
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
