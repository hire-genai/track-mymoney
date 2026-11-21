"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import styles from "./tour-modal.module.css";

type TabKey = "months" | "comparison" | "goals" | "couple" | "statements";

interface Step {
  /** Optional tab to switch to before measuring the target. */
  tab?: TabKey;
  /** CSS data-tour attribute value to anchor the bubble to. */
  target?: string;
  title: string;
  body: string;
  /** Short "why this matters" blurb shown under the body. */
  why?: string;
}

const STEPS: Step[] = [
  {
    title: "👋 Welcome!",
    body: "Take a 60-second walkthrough of every tab. I'll jump you around and point out what matters.",
    why: "You can re-launch this tour any time from the ? icon in the top bar.",
  },
  {
    tab: "months",
    target: "tab-months",
    title: "Smart Budget",
    body: "Your main view. Every statement you upload shows here, split into 20% Savings · 60% Needs · 20% Wants.",
    why: "Green = on track · red = over · blue = under. One screen for the whole month.",
  },
  {
    tab: "months",
    target: "upload",
    title: "Upload a statement",
    body: "Drop in a PDF or CSV. We extract the rows, pick a category, and surface anything we weren't sure about.",
    why: "No bank login — your data stays yours. Re-uploading the same file is safe (idempotent).",
  },
  {
    tab: "months",
    target: "buckets",
    title: "Three buckets",
    body: "Click any bucket to see its sub-categories. Move a transaction, add a custom sub, or ignore a row.",
    why: "The 20/60/20 rule is a proven starting point — you'll see instantly which bucket eats your paycheck.",
  },
  {
    tab: "comparison",
    target: "tab-comparison",
    title: "Action Plan",
    body: "Set a monthly cap per category and a savings target. Simulate what you'd save if you stuck to the plan.",
    why: "Lock the plan once and it carries forward every month. A plan you can see is a plan you'll follow.",
  },
  {
    tab: "goals",
    target: "tab-goals",
    title: "Goals",
    body: "Create savings goals (emergency fund, trip, home). Top them up manually at month-end.",
    why: "Goals turn vague wishes into dated targets — and we nudge you each month.",
  },
  {
    tab: "couple",
    target: "tab-couple",
    title: "Household",
    body: "Invite your partner. Each of you keeps your own login, uploads your own statements, and shares one merged view.",
    why: "One Pro subscription covers both of you. Revoke access any time.",
  },
  {
    tab: "statements",
    target: "tab-statements",
    title: "Documents",
    body: "Every statement you've ever uploaded lives here. Download, delete, or re-process any time.",
    why: "Your data is never locked in — export anything, any time.",
  },
  {
    target: "help",
    title: "Need this tour again?",
    body: "The ? icon here reopens this walkthrough. Tap it whenever you need a refresher.",
    why: "You're in control — this app runs at your pace.",
  },
  {
    tab: "months",
    target: "buckets",
    title: "🎉 You're ready",
    body: "Start by uploading your first bank statement in Smart Budget. Everything else flows from there.",
    why: "Welcome to Track-MyMoney.",
  },
];

interface Props {
  open: boolean;
  onClose: () => void;
  onDismissPermanently?: () => void;
}

interface Rect { top: number; left: number; width: number; height: number; }

interface Bubble {
  top: number;
  left: number;
  placement: "below" | "above" | "centered";
}

const BUBBLE_MAX_WIDTH = 340;
const BUBBLE_GAP = 14;

export default function TourModal({ open, onClose, onDismissPermanently }: Props) {
  const [idx, setIdx] = useState(0);
  const [dontShow, setDontShow] = useState(false);
  const [spot, setSpot] = useState<Rect | null>(null);
  const [bubble, setBubble] = useState<Bubble | null>(null);
  const bubbleRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) { setIdx(0); setDontShow(false); }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
      if (e.key === "ArrowRight" && idx < STEPS.length - 1) setIdx(idx + 1);
      if (e.key === "ArrowLeft" && idx > 0) setIdx(idx - 1);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, idx]); // eslint-disable-line react-hooks/exhaustive-deps

  // Request the dashboard to switch tabs as needed for this step.
  useEffect(() => {
    if (!open) return;
    const step = STEPS[idx];
    if (step.tab) {
      window.dispatchEvent(new CustomEvent("tour:switch-tab", { detail: { tab: step.tab } }));
    }
  }, [open, idx]);

  // Measure the target + place the bubble next to it.
  useLayoutEffect(() => {
    if (!open) { setSpot(null); setBubble(null); return; }
    const step = STEPS[idx];
    if (!step.target) { setSpot(null); setBubble(null); return; }

    let raf = 0;
    function place() {
      const el = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
      if (!el) { setSpot(null); setBubble(null); return; }
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      raf = window.requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        const pad = 6;
        const rect: Rect = {
          top: r.top - pad,
          left: r.left - pad,
          width: r.width + pad * 2,
          height: r.height + pad * 2,
        };
        setSpot(rect);

        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const bw = Math.min(BUBBLE_MAX_WIDTH, vw - 24);
        const bh = bubbleRef.current?.offsetHeight ?? 220;

        const spaceBelow = vh - (rect.top + rect.height);
        const spaceAbove = rect.top;
        let placement: Bubble["placement"] = "below";
        let top = rect.top + rect.height + BUBBLE_GAP;
        if (spaceBelow < bh + BUBBLE_GAP && spaceAbove > spaceBelow) {
          placement = "above";
          top = Math.max(12, rect.top - bh - BUBBLE_GAP);
        }
        // Horizontal: center on target, clamp to viewport.
        let left = rect.left + rect.width / 2 - bw / 2;
        if (left < 12) left = 12;
        if (left + bw > vw - 12) left = vw - 12 - bw;

        setBubble({ top, left, placement });
      });
    }
    const t = window.setTimeout(place, 140);
    const onResize = () => place();
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onResize, true);
    return () => {
      window.clearTimeout(t);
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onResize, true);
    };
  }, [open, idx]);

  if (!open) return null;

  function finish() {
    if (dontShow && onDismissPermanently) onDismissPermanently();
    // Return the user to Smart Budget on exit.
    window.dispatchEvent(new CustomEvent("tour:switch-tab", { detail: { tab: "months" } }));
    onClose();
  }

  const step = STEPS[idx];
  const isLast = idx === STEPS.length - 1;
  const hasTarget = spot !== null && bubble !== null;

  // Dim panels around the spotlight (or a single dim overlay when centered).
  const dimPanels = hasTarget ? (
    <>
      <div className={styles.dimTop} style={{ height: Math.max(0, spot!.top) }} onClick={finish} />
      <div className={styles.dimLeft} style={{ top: spot!.top, width: Math.max(0, spot!.left), height: spot!.height }} onClick={finish} />
      <div className={styles.dimRight} style={{ top: spot!.top, left: spot!.left + spot!.width, height: spot!.height }} onClick={finish} />
      <div className={styles.dimBottom} style={{ top: spot!.top + spot!.height }} onClick={finish} />
      <div
        className={styles.spot}
        style={{ top: spot!.top, left: spot!.left, width: spot!.width, height: spot!.height }}
        aria-hidden
      />
    </>
  ) : (
    <div className={styles.overlay} onClick={finish} role="presentation" />
  );

  const bubbleStyle = hasTarget
    ? { top: bubble!.top, left: bubble!.left, maxWidth: BUBBLE_MAX_WIDTH }
    : undefined;

  return (
    <>
      {dimPanels}
      <div
        ref={bubbleRef}
        className={`${styles.bubble} ${hasTarget ? (bubble!.placement === "above" ? styles.bubbleAbove : styles.bubbleBelow) : styles.bubbleCentered}`}
        style={bubbleStyle}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tourTitle"
      >
        {hasTarget && <span className={styles.bubbleArrow} aria-hidden />}
        <div className={styles.bubbleHead}>
          <span className={styles.bubbleCounter}>{idx + 1} of {STEPS.length}</span>
          <button type="button" className={styles.closeBtn} onClick={finish} aria-label="Close tour">×</button>
        </div>
        <h3 id="tourTitle" className={styles.bubbleTitle}>{step.title}</h3>
        <p className={styles.bubbleBody}>{step.body}</p>
        {step.why && <div className={styles.bubbleWhy}>{step.why}</div>}
        <div className={styles.bubbleFoot}>
          <div className={styles.dots}>
            {STEPS.map((_, i) => (
              <button
                key={i}
                type="button"
                className={`${styles.dot} ${i === idx ? styles.dotActive : ""}`}
                onClick={() => setIdx(i)}
                aria-label={`Go to step ${i + 1}`}
              />
            ))}
          </div>
          <div className={styles.btns}>
            {isLast && onDismissPermanently && (
              <label className={styles.dontShow}>
                <input type="checkbox" checked={dontShow} onChange={(e) => setDontShow(e.target.checked)} />
                <span>Don&apos;t show again</span>
              </label>
            )}
            <button
              type="button"
              className={styles.btnGhost}
              onClick={() => setIdx(idx - 1)}
              disabled={idx === 0}
            >
              Back
            </button>
            {isLast ? (
              <button type="button" className={styles.btnPrimary} onClick={finish}>
                Finish
              </button>
            ) : (
              <button type="button" className={styles.btnPrimary} onClick={() => setIdx(idx + 1)}>
                Next →
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
