"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./adviser.module.css";

interface Msg {
  role: "user" | "assistant";
  content: string;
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
      const data = (await res.json()) as { ok?: boolean; reply?: string; error?: string; detail?: string };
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
              <div key={i} className={m.role === "user" ? styles.user : styles.assistant}>
                {m.content}
              </div>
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
