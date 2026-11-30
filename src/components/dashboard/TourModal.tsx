"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import styles from "./tour-modal.module.css";

type TabKey = "months" | "comparison" | "goals" | "couple" | "assets" | "documents";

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
    body: "I'll walk you through every feature of Track-MyMoney, tab by tab. ~2 minutes.",
    why: "You can re-launch this tour any time from the ? icon in the top bar.",
  },

  // ── Top-bar utilities (visible everywhere) ──
  {
    target: "currency",
    title: "Currency picker",
    body: "Pick the currency every amount is displayed in. Switch between ₹, $, €, S$ — your source data isn't modified.",
    why: "Useful if you travel, earn in multiple currencies, or just want to compare.",
  },
  {
    target: "hide-amounts",
    title: "Hide amounts",
    body: "One tap blurs every number on screen. Great in public, on calls, or when you're screen-sharing.",
    why: "Your eyes still work for navigation; prying eyes don't see your numbers.",
  },

  // ── Smart Budget: overview + every surface inside it ──
  {
    tab: "months",
    target: "tab-months",
    title: "Smart Budget — overview",
    body: "Your main view. Every statement you upload lands here, split into 20% Savings · 60% Needs · 20% Wants with color-coded status chips.",
    why: "Green = on track · red = over · blue = under. One glance tells you if the month is healthy.",
  },
  {
    tab: "months",
    target: "month-nav",
    title: "Month navigation",
    body: "Jump between months with ‹ › arrows or pick directly from the calendar dropdown.",
    why: "All your historical statements are a tap away — no scrolling through years of data.",
  },
  {
    tab: "months",
    target: "upload",
    title: "Upload a statement",
    body: "Drop in a PDF or CSV. We extract every row, pick a category with AI, and surface anything we weren't 100% sure about for you to review.",
    why: "No bank login needed — your data stays yours. Re-uploading the same file is safe (idempotent).",
  },
  {
    tab: "months",
    target: "search",
    title: "Search anything",
    body: "Search merchant names, categories, amounts — the results view lets you filter, sort, and bulk-select rows.",
    why: "\"Where did my ₹500 go?\" is answered in one query, across every month at once.",
  },
  {
    tab: "months",
    target: "bucket-income",
    title: "Income bucket",
    body: "Every credit (salary, rental income, refunds, etc.) is grouped here. The Salary sub picks up payroll keywords automatically.",
    why: "Knowing your take-home vs. your spend is the first step to saving.",
  },
  {
    tab: "months",
    target: "bucket-savings",
    title: "Savings bucket · 20%",
    body: "Emergency fund, retirement, kids' education, investments, travel, savings goals — anything future-you will thank present-you for.",
    why: "Aim for 20%. If you're under, the Action Plan tab will show you exactly how to get there.",
  },
  {
    tab: "months",
    target: "bucket-needs",
    title: "Needs bucket · 60%",
    body: "The essentials you can't skip: housing, loans, utilities, groceries, transport, insurance, medical, school fees, credit cards, tax.",
    why: "The 60% cap is the discipline — if Needs balloon past it, something must give.",
  },
  {
    tab: "months",
    target: "bucket-wants",
    title: "Wants bucket · 20%",
    body: "The good stuff: eating out, holidays, shopping, entertainment, hobbies, gifts, subscriptions, memberships.",
    why: "Wants are not the enemy — they're budgeted joy. 20% says \"yes, enjoy\" without guilt.",
  },
  {
    tab: "months",
    target: "bucket-needs",
    title: "Move mis-categorized transactions",
    body: "Click any row's category chip to open the Move dialog. Pick the right bucket + sub-category and we'll retag it. AI isn't perfect; this fixes it in one tap.",
    why: "Every correction teaches future imports to do better.",
  },
  {
    tab: "months",
    target: "bucket-wants",
    title: "Add a manual transaction",
    body: "Cash payment that isn't in your statement? Click the + button on any sub-category to add it by hand (Pro feature).",
    why: "Keeps the bucket totals truthful even when money moves outside your bank.",
  },

  // ── Plan & Progress: 4-step flow ──
  {
    tab: "comparison",
    target: "tab-comparison",
    title: "Plan & Progress — 4 steps",
    body: "Diagnose where you stand, pick a goal, tune the sliders, then watch the plan work. Built from your last 6 months of actual spending — not a textbook budget.",
    why: "A plan grounded in your own history is far easier to follow than an aspirational one.",
  },
  {
    tab: "comparison",
    target: "plan-block",
    title: "Step 2 — pick a goal",
    body: "Three choice cards: Catch up (hit the 20% savings target), Stretch (push for 25%), or Freestyle (pick cuts yourself). Each one shows the extra monthly saving in plain rupees before you commit.",
    why: "Starts you with a concrete number instead of a blank canvas of sliders.",
  },
  {
    tab: "comparison",
    target: "plan-block",
    title: "Step 3 — tune with sliders",
    body: "Each bucket card shows every sub-category with a slider. The Savings projection updates live as you drag — \"cut dining 15% → save ₹520 extra\".",
    why: "See the consequence before you commit, not after.",
  },
  {
    tab: "comparison",
    target: "lock-plan",
    title: "Step 4 — lock it in",
    body: "The CTA tells you exactly what you're committing to: \"Lock plan · save ₹74,400 total\". Monthly View targets update, a matching Savings goal appears, and you can unlock to re-plan any time. If you reset the plan later, you can either keep the goal (marked cancelled) or delete it entirely.",
    why: "The \"here's what happens next\" panel above the button spells out all three consequences — no surprises.",
  },

  // ── Goals ──
  {
    tab: "goals",
    target: "tab-goals",
    title: "Goals — overview",
    body: "Every savings goal — emergency fund, trip, home, the auto-created plan goal — lives here.",
    why: "Named, dated goals beat vague wishes. We nudge you each month to top them up.",
  },
  {
    tab: "goals",
    target: "goals-purpose",
    title: "How goals work",
    body: "Each goal has a target amount and monthly contribution. Top it up at month-end from your actual savings — the funded bar grows.",
    why: "Keeps the finish line visible so the small monthly transfers feel meaningful.",
  },
  {
    tab: "goals",
    target: "new-goal",
    title: "Create a goal",
    body: "Name the goal, set a target amount and monthly contribution. Done. It shows up in Smart Budget under Savings · Savings goals.",
    why: "Fast enough that there's no excuse to not start today.",
  },

  // ── Household ──
  {
    tab: "couple",
    target: "tab-couple",
    title: "Household — what it is",
    body: "Invite your partner so you both see the merged picture: each uploads their own statements, Household adds them together.",
    why: "Most money fights happen because couples don't see the same numbers. Now you do.",
  },
  {
    tab: "couple",
    target: "household-invite",
    title: "Invite by email",
    body: "Type your partner's email and click Send invite. They get a one-tap link.",
    why: "No account-sharing, no shared password — each of you keeps your own login.",
  },
  {
    tab: "couple",
    target: "tab-couple",
    title: "After they accept",
    body: "Once they click the link and sign up, this tab flips to the two-column comparison: your spend vs. theirs, bucket by bucket, month by month. One Pro subscription covers you both.",
    why: "You can revoke access any time — the partnership isn't locked in.",
  },

  // ── Asset Vault — safeguard your family ──
  {
    tab: "assets",
    target: "tab-assets",
    title: "Asset Vault — for the people you love",
    body: "Insurance, investments, bank accounts, property, loans, digital logins — one place with everything your family would need if you weren't here.",
    why: "Life is fragile. The spreadsheet in your head isn't a plan.",
  },
  {
    tab: "assets",
    target: "asset-group-assets",
    title: "Assets — what you own",
    body: "Six kinds live here: Investments (mutual funds, stocks, FDs), Gold (SGB, GMS, physical), Bank accounts, Property (home, land, plot), Vehicles, and Money given (informal loans you've made).",
    why: "Each entry captures nominee, holding type and the exact claim path so your partner never has to hunt.",
  },
  {
    tab: "assets",
    target: "asset-group-liabilities",
    title: "Liabilities — what you owe & what covers you",
    body: "Loans (home, auto, personal) and Insurance (term, health, vehicle, home). Every policy tracks sum assured, premium, renewal date and nominee.",
    why: "If something happens, loans must be settled fast and insurance must be claimed on time — both need to be documented today.",
  },
  {
    tab: "assets",
    target: "asset-group-documents",
    title: "Documents — the papers that unlock everything",
    body: "Personal docs: PAN, Aadhaar, passport, birth certificate, marriage certificate, nominee IDs, will — with Drive links and physical locations.",
    why: "Half of all claim delays are missing documents. Sort them once, not in a crisis.",
  },
  {
    tab: "assets",
    target: "asset-group-access",
    title: "Access — legal & digital keys",
    body: "Legal: will, power of attorney, locker access, executor contact. Digital: password manager master key, email recovery codes, 2FA backup phones, cloud account recovery.",
    why: "Modern estates fail at digital access — a frozen phone can lock out every bank app. Document the recovery path.",
  },
  {
    tab: "assets",
    target: "asset-group-contacts",
    title: "Contacts — the humans who help",
    body: "CA, lawyer, insurance agent, banker, doctor, family elders. Names, phone numbers, and what they help with.",
    why: "Your family shouldn't have to guess who to call first.",
  },

  // ── Documents ──
  {
    tab: "documents",
    target: "tab-documents",
    title: "All your files in one place",
    body: "Uploaded bank statements, receipt photos, and Drive links to policy PDFs — browse, re-process, or delete from here.",
    why: "No more hunting across Gmail attachments and WhatsApp forwards.",
  },

  // ── Receipts (feature callout) ──
  {
    tab: "months",
    target: "upload",
    title: "Snap receipts, not just statements",
    body: "Toggle Upload → Receipt to drop a photo of a bill. We read merchant, amount and date and slot it into the right bucket.",
    why: "Daily tracking is where budgeting actually works.",
  },

  // ── Account menu: Profile, Subscription, 2FA ──
  {
    target: "user-menu",
    title: "Your account menu",
    body: "Tap your avatar here to reach Profile, Subscription, and security settings. Everything personal lives behind this one button.",
    why: "Keeps the top bar uncluttered while every setting is one tap away.",
  },
  {
    target: "user-menu",
    title: "Profile — who you are",
    body: "From the menu → Profile: edit your name, email, display currency defaults, and manage your email login. Delete-account is here too if you ever want out.",
    why: "Everything we store about you lives in one page — easy to review, easy to leave.",
  },
  {
    target: "user-menu",
    title: "Subscription — Free vs. Pro",
    body: "Menu → Profile → Subscription. Free covers budgeting and import for one person. Pro unlocks manual transactions, Asset Vault write access, Household merge, and priority AI categorization.",
    why: "No feature pressure — Free is genuinely useful. Pro is for when you're ready to go deeper.",
  },
  {
    target: "user-menu",
    title: "2-factor authentication",
    body: "Menu → Profile → Security → Enable 2FA. Scan the QR with Google Authenticator / 1Password / Authy. ~60 seconds. Save the backup codes somewhere safe.",
    why: "If someone gets your email password, they still can't get in. Your money data deserves a second lock.",
  },

  // ── End ──
  {
    target: "help",
    title: "Re-open this tour anytime",
    body: "The ? icon here reopens this walkthrough from step 1.",
    why: "No pressure to remember everything — come back whenever you need a refresher.",
  },
  {
    tab: "months",
    target: "upload",
    title: "🎉 You're ready",
    body: "Start by uploading your first bank statement. Everything else flows from there.",
    why: "Welcome to Track-MyMoney.",
  },
];

interface Props {
  open: boolean;
  onClose: () => void;
  onDismissPermanently?: () => void;
}

interface Rect { top: number; left: number; width: number; height: number; }

interface BubblePos {
  top: number;
  placement: "above" | "below";
}

const BUBBLE_GAP = 16;

export default function TourModal({ open, onClose, onDismissPermanently }: Props) {
  const [idx, setIdx] = useState(0);
  const [dontShow, setDontShow] = useState(false);
  const [spot, setSpot] = useState<Rect | null>(null);
  const [bubble, setBubble] = useState<BubblePos | null>(null);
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

  // Measure the target + place the bubble above or below so the spotlight
  // is never covered. If there's not enough room on either side we scroll
  // the target up so the bubble can sit below it.
  useLayoutEffect(() => {
    if (!open) { setSpot(null); setBubble(null); return; }
    const step = STEPS[idx];
    if (!step.target) { setSpot(null); setBubble(null); return; }

    function place() {
      const el = document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`);
      if (!el) { setSpot(null); setBubble(null); return; }

      const vh = window.innerHeight;
      const bh = bubbleRef.current?.offsetHeight ?? 260;
      const r0 = el.getBoundingClientRect();

      // Target the element to sit in the upper quarter so the bubble has room below.
      const desiredTop = Math.max(90, Math.min(vh * 0.22, vh - r0.height - bh - BUBBLE_GAP * 2 - 24));
      const delta = r0.top - desiredTop;
      if (Math.abs(delta) > 40) {
        window.scrollBy({ top: delta, behavior: "smooth" });
      }

      const r = el.getBoundingClientRect();
      const pad = 6;
      const rect: Rect = {
        top: r.top - pad,
        left: r.left - pad,
        width: r.width + pad * 2,
        height: r.height + pad * 2,
      };
      setSpot(rect);

      const spaceBelow = vh - (rect.top + rect.height);
      const spaceAbove = rect.top;
      let placement: BubblePos["placement"] = "below";
      let top = rect.top + rect.height + BUBBLE_GAP;
      if (spaceBelow < bh + BUBBLE_GAP + 16 && spaceAbove > spaceBelow) {
        placement = "above";
        top = rect.top - bh - BUBBLE_GAP;
      }
      // Hard clamp so the bubble always stays fully in the viewport.
      const minTop = 12;
      const maxTop = vh - bh - 12;
      top = Math.max(minTop, Math.min(top, Math.max(minTop, maxTop)));
      setBubble({ top, placement });
    }

    const t = window.setTimeout(place, 160);
    // Re-measure after the smooth scroll settles.
    const t2 = window.setTimeout(place, 480);
    const onResize = () => place();
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onResize, true);
    return () => {
      window.clearTimeout(t);
      window.clearTimeout(t2);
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
  const hasTarget = spot !== null;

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

  const bubbleClass = hasTarget && bubble
    ? `${styles.bubble} ${bubble.placement === "above" ? styles.bubbleAbove : styles.bubbleBelow}`
    : `${styles.bubble} ${styles.bubbleCentered}`;
  const bubbleStyle = hasTarget && bubble ? { top: bubble.top } : undefined;

  return (
    <>
      {dimPanels}
      <div
        ref={bubbleRef}
        className={bubbleClass}
        style={bubbleStyle}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tourTitle"
      >
        <div className={styles.bubbleAccent} aria-hidden />
        <div className={styles.progressTrack} aria-hidden>
          <div className={styles.progressFill} style={{ width: `${((idx + 1) / STEPS.length) * 100}%` }} />
        </div>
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
            {onDismissPermanently && (
              <label className={styles.dontShow}>
                <input type="checkbox" checked={dontShow} onChange={(e) => setDontShow(e.target.checked)} />
                <span>Don&apos;t show again</span>
              </label>
            )}
            <button
              type="button"
              className={styles.btnGhost}
              onClick={finish}
              title="Close the tour"
            >
              Skip
            </button>
            <button
              type="button"
              className={styles.btnArrow}
              onClick={() => setIdx(idx - 1)}
              disabled={idx === 0}
              aria-label="Previous step"
              title="Previous"
            >
              ←
            </button>
            {isLast ? (
              <button type="button" className={styles.btnPrimary} onClick={finish}>
                Finish
              </button>
            ) : (
              <button
                type="button"
                className={styles.btnArrow}
                onClick={() => setIdx(idx + 1)}
                aria-label="Next step"
                title="Next"
              >
                →
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
