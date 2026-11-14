"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type State =
  | { kind: "missing-token" }
  | { kind: "not-found" }
  | { kind: "stale"; status: "accepted" | "revoked" | "expired"; fromName: string }
  | { kind: "wrong-account"; expected: string; current: string }
  | { kind: "already-partnered" }
  | { kind: "ready"; token: string; fromName: string; fromEmail: string };

const WRAP: React.CSSProperties = {
  maxWidth: 520, margin: "60px auto", padding: "0 20px",
  fontFamily: "Inter, system-ui, sans-serif",
};
const CARD: React.CSSProperties = {
  padding: 28, border: "1px solid #e2e8f0", borderRadius: 16, background: "#fff",
  boxShadow: "0 4px 24px -8px rgba(13, 17, 23, 0.08)",
};
const BTN_PRIMARY: React.CSSProperties = {
  background: "#059669", color: "#fff", border: "none", borderRadius: 10,
  padding: "10px 18px", fontWeight: 700, fontSize: 14, cursor: "pointer",
};

export default function JoinClient({ state }: { state: State }) {
  if (state.kind === "missing-token")
    return <Shell title="Invite link incomplete" body="This link is missing its token. Ask your partner to re-share the original email." />;
  if (state.kind === "not-found")
    return <Shell title="Invite not found" body="We couldn't find an invite for this link. It may have been revoked." />;
  if (state.kind === "stale") {
    const msg: Record<typeof state.status, string> = {
      accepted: `${state.fromName}'s invite has already been accepted.`,
      revoked:  `${state.fromName} revoked this invite.`,
      expired:  `${state.fromName}'s invite has expired. Ask them to send a new one.`,
    };
    return <Shell title="Invite unavailable" body={msg[state.status]} />;
  }
  if (state.kind === "wrong-account")
    return <Shell title="Signed in as the wrong account" body={`This invite was sent to ${state.expected}, but you're signed in as ${state.current}. Sign out and sign in again with the invited email.`} />;
  if (state.kind === "already-partnered")
    return <Shell title="You already have a partner" body="Your account is already linked to a household — only one partner per account." />;
  return <AcceptForm token={state.token} fromName={state.fromName} fromEmail={state.fromEmail} />;
}

function Shell({ title, body }: { title: string; body: string }) {
  return (
    <div style={WRAP}>
      <div style={CARD}>
        <h1 style={{ fontSize: 20, margin: "0 0 10px 0" }}>{title}</h1>
        <p style={{ fontSize: 14, color: "#475569", lineHeight: 1.55, margin: 0 }}>{body}</p>
        <div style={{ marginTop: 20 }}>
          <a href="/dashboard" style={{ color: "#059669", fontWeight: 700, textDecoration: "none", fontSize: 14 }}>← Back to dashboard</a>
        </div>
      </div>
    </div>
  );
}

function AcceptForm({ token, fromName, fromEmail }: { token: string; fromName: string; fromEmail: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function accept() {
    setBusy(true); setErr(null);
    try {
      const res = await fetch("/api/household/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = await res.json() as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error ?? "Could not accept invite");
      router.replace("/dashboard?tab=couple");
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={WRAP}>
      <div style={CARD}>
        <h1 style={{ fontSize: 20, margin: "0 0 8px 0" }}>Join {fromName}&apos;s household</h1>
        <p style={{ fontSize: 14, color: "#475569", lineHeight: 1.55, margin: "0 0 18px 0" }}>
          {fromName} ({fromEmail}) invited you to compare monthly spending on Track-MyMoney.
          You&apos;ll keep your own account. Only monthly bucket totals
          (<b>Income, Savings, Needs, Wants</b>) are shared — transactions and merchants stay private.
        </p>
        <button type="button" style={BTN_PRIMARY} disabled={busy} onClick={accept}>
          {busy ? "Joining…" : "Accept and join"}
        </button>
        {err && <div style={{ color: "#b91c1c", fontSize: 13, marginTop: 14 }}>⚠ {err}</div>}
        <p style={{ fontSize: 12, color: "#94a3b8", marginTop: 20 }}>
          This partnership is permanent — it can&apos;t be removed later. Make sure you&apos;re joining the right person.
        </p>
      </div>
    </div>
  );
}
