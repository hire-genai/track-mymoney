"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./adviser.module.css";

interface Msg {
  role: "user" | "assistant";
  content: string;
  /** Marks a message that should render the upgrade/pricing card instead of plain text. */
  kind?: "text" | "upgrade";
}

const QUICK_QUESTIONS: string[] = [
  "What did I spend most on last month?",
  "How much did I save this month?",
  "Which categories am I over-budget on?",
  "Show my top 5 merchants this month.",
  "Compare my spending between the last 2 months.",
];

export default function MyAdviser() {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [authed, setAuthed] = useState<boolean | null>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/me")
      .then((r) => r.json())
      .then((d) => { if (!cancelled) setAuthed(Boolean(d?.user)); })
      .catch(() => { if (!cancelled) setAuthed(false); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (scrollerRef.current) {
      scrollerRef.current.scrollTop = scrollerRef.current.scrollHeight;
    }
  }, [messages, open]);

  if (authed === false) return null;

  async function sendText(text: string) {
    const q = text.trim();
    if (!q || sending) return;
    const next: Msg[] = [...messages, { role: "user", content: q }];
    setMessages(next);
    setInput("");
    setSending(true);
    try {
      const res = await fetch("/api/adviser", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next }),
      });
      const data = (await res.json()) as { ok?: boolean; reply?: string; error?: string; detail?: string; code?: string };
      if (res.status === 402 && data.code === "FEATURE_LOCKED") {
        setMessages((m) => [...m, {
          role: "assistant",
          content: data.detail ?? "AI Adviser is a Pro feature.",
          kind: "upgrade",
        }]);
        return;
      }
      const reply = data.ok
        ? (data.reply ?? "(empty reply)")
        : `Error: ${data.error ?? "unknown"}${data.detail ? ` — ${data.detail}` : ""}`;
      setMessages((m) => [...m, { role: "assistant", content: reply }]);
    } catch (e) {
      setMessages((m) => [...m, { role: "assistant", content: `Error: ${(e as Error).message}` }]);
    } finally {
      setSending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className={styles.fab}
        aria-label={open ? "Close Adviser" : "Open Adviser"}
        title="My Adviser"
        onClick={() => setOpen((v) => !v)}
      >
        <span className={styles.fabIcon} aria-hidden>
          {open ? "×" : "👋"}
        </span>
      </button>
      {open && (
        <div className={styles.panel} role="dialog" aria-label="My Adviser">
          <div className={styles.header}>
            <strong>👋 My Adviser</strong>
            <span className={styles.sub}>Answers only about your account transactions</span>
          </div>
          <div className={styles.scroller} ref={scrollerRef}>
            {messages.length === 0 && (
              <div className={styles.menu}>
                <div className={styles.menuTitle}>Try a quick question</div>
                <div className={styles.chipGrid}>
                  {QUICK_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      className={styles.chip}
                      disabled={sending}
                      onClick={() => void sendText(q)}
                    >
                      {q}
                    </button>
                  ))}
                </div>
                <div className={styles.menuNote}>
                  I only answer questions about your uploaded <b>account transactions</b>
                  (spending, income, categories, merchants, months). I won&apos;t give generic financial or investment advice.
                </div>
              </div>
            )}
            {messages.map((m, i) => (
              m.kind === "upgrade" ? (
                <UpgradeCards key={i} intro={m.content} />
              ) : (
                <div key={i} className={m.role === "user" ? styles.user : styles.assistant}>
                  {m.content}
                </div>
              )
            ))}
            {sending && <div className={styles.assistant}>…</div>}
          </div>
          <form
            className={styles.inputRow}
            onSubmit={(e) => { e.preventDefault(); void sendText(input); }}
          >
            <input
              type="text"
              placeholder="Ask about your transactions…"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={sending}
            />
            <button type="submit" disabled={sending || !input.trim()}>Send</button>
          </form>
        </div>
      )}
    </>
  );
}

function UpgradeCards({ intro }: { intro: string }) {
  return (
    <div className={styles.upgradeWrap}>
      <div className={styles.upgradeIntro}>🔒 {intro}</div>
      <div className={styles.upgradeGrid}>
        <div className={styles.upgradeCard}>
          <div className={styles.upgradeName}>Pro Monthly</div>
          <div className={styles.upgradePrice}><span>$</span>5<small>/mo</small></div>
          <ul className={styles.upgradeFeatures}>
            <li>5 bank statements per month</li>
            <li>Action Plan + Goals + Household</li>
            <li>Manual transactions</li>
            <li className={styles.upgradeMuted}>— AI Adviser (Pro Annual only)</li>
          </ul>
          <a href="/subscribe?plan=pro_monthly" className={styles.upgradeCta}>Subscribe →</a>
        </div>
        <div className={`${styles.upgradeCard} ${styles.upgradeCardFeatured}`}>
          <div className={styles.upgradeBadge}>BEST VALUE</div>
          <div className={styles.upgradeName}>Pro Annual</div>
          <div className={styles.upgradePrice}><span>$</span>30<small>/yr</small></div>
          <div className={styles.upgradeNote}>~$2.50/mo · save 50%</div>
          <ul className={styles.upgradeFeatures}>
            <li><b>AI Adviser — chat with your money</b></li>
            <li><b>Unlimited</b> bank statements</li>
            <li>Everything in Pro Monthly</li>
            <li>Priority support</li>
          </ul>
          <a href="/subscribe?plan=pro_annual" className={`${styles.upgradeCta} ${styles.upgradeCtaFeatured}`}>Unlock AI Adviser →</a>
        </div>
      </div>
    </div>
  );
}
