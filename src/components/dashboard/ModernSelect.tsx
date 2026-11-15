"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./modern-select.module.css";

export interface ModernSelectOption<T extends string = string> {
  value: T;
  label: string;
  hint?: string;
}

interface Props<T extends string = string> {
  value: T;
  options: ReadonlyArray<ModernSelectOption<T>>;
  onChange: (v: T) => void;
  ariaLabel: string;
  disabled?: boolean;
  /** Short label shown inline — e.g. "Current month only". If omitted, falls back to selected option label. */
  compact?: boolean;
  /** Title/tooltip when disabled. */
  disabledTitle?: string;
  /** Icon to render inside the trigger (left side). */
  leadingIcon?: React.ReactNode;
  /** Alignment of the popup — defaults to "start" (anchored left). */
  align?: "start" | "end";
}

export default function ModernSelect<T extends string = string>({
  value,
  options,
  onChange,
  ariaLabel,
  disabled,
  compact,
  disabledTitle,
  leadingIcon,
  align = "start",
}: Props<T>) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const selected = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onEsc);
    };
  }, [open]);

  function pick(v: T) {
    onChange(v);
    setOpen(false);
  }

  return (
    <div className={styles.wrap} ref={wrapRef}>
      <button
        type="button"
        className={`${styles.trigger} ${compact ? styles.triggerCompact : ""} ${open ? styles.triggerOpen : ""}`}
        onClick={() => !disabled && setOpen((v) => !v)}
        disabled={disabled}
        title={disabled ? disabledTitle : undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
      >
        {leadingIcon && <span className={styles.triggerIcon} aria-hidden>{leadingIcon}</span>}
        <span className={styles.triggerLabel}>{selected?.label ?? ""}</span>
        <span className={styles.triggerCaret} aria-hidden>▾</span>
      </button>
      {open && !disabled && (
        <div
          role="listbox"
          className={`${styles.popup} ${align === "end" ? styles.popupEnd : ""}`}
        >
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={active}
                className={`${styles.option} ${active ? styles.optionActive : ""}`}
                onClick={() => pick(opt.value)}
              >
                <span className={styles.optionLabel}>{opt.label}</span>
                {opt.hint && <span className={styles.optionHint}>{opt.hint}</span>}
                {active && <span className={styles.optionCheck} aria-hidden>✓</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
