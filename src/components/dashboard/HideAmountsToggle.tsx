"use client";

import { useHideAmounts } from "@/context/HideAmountsContext";
import styles from "./dashboard.module.css";

export default function HideAmountsToggle() {
  const { hidden, toggle } = useHideAmounts();
  return (
    <button
      type="button"
      className={styles.hideAmountsBtn}
      onClick={toggle}
      aria-pressed={hidden}
      title={hidden ? "Show amounts" : "Hide amounts"}
    >
      {hidden ? "🙈" : "👁"}
    </button>
  );
}
