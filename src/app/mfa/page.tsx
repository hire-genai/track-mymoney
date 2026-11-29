"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

export default function MfaPage() {
  return (
    <Suspense fallback={<main style={pageStyle}><div style={cardStyle}>Loading…</div></main>}>
      <MfaPageInner />
    </Suspense>
  );
}

/**
 * Unified MFA page. ?mode=enroll shows the QR + first-code flow;
 * default (mode=verify) shows the login-time second-factor prompt.
 */
function MfaPageInner() {
  const router = useRouter();
  const params = useSearchParams();
  const mode = params.get("mode") === "enroll" ? "enroll" : "verify";

  const [setup, setSetup] = useState<{ secret: string; qrDataUrl: string; otpauthUrl: string } | null>(null);
  const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (mode !== "enroll") return;
    void (async () => {
      const res = await fetch("/api/mfa/setup", { method: "POST" });
      const data = await res.json();
      if (data.ok) setSetup({ secret: data.secret, qrDataUrl: data.qrDataUrl, otpauthUrl: data.otpauthUrl });
      else setErr(data.error ?? "Setup failed");
    })();
  }, [mode]);

  async function submit() {
    setErr(null);
    setBusy(true);
    try {
      const path = mode === "enroll" ? "/api/mfa/verify-setup" : "/api/mfa/verify";
      const res = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErr(data.error ?? "Failed");
        return;
      }
      if (mode === "enroll" && Array.isArray(data.backupCodes)) {
        setBackupCodes(data.backupCodes);
        return;
      }
      // Honor ?next= from the login flow so admins land on /admin after MFA.
      const next = params.get("next");
      const safe = next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
      router.replace(safe);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  if (backupCodes) {
    return (
      <main style={pageStyle}>
        <div style={cardStyle}>
          <h1 style={{ fontSize: 22, margin: "0 0 10px" }}>✅ Two-factor authentication is on</h1>
          <p style={{ color: "#475569", fontSize: 14, lineHeight: 1.5 }}>
            Save these 10 one-time backup codes somewhere safe — they let you back in if you lose your phone.
            Each code works only once.
          </p>
          <pre style={{ background: "#f1f5f9", padding: 14, borderRadius: 10, fontSize: 13, letterSpacing: 2 }}>
{backupCodes.join("\n")}
          </pre>
          <button style={btnStyle} onClick={() => { router.replace("/dashboard"); router.refresh(); }}>I've saved them — continue</button>
        </div>
      </main>
    );
  }

  return (
    <main style={pageStyle}>
      <div style={cardStyle}>
        <h1 style={{ fontSize: 22, margin: "0 0 10px" }}>
          {mode === "enroll" ? "Set up two-factor authentication" : "Enter your authenticator code"}
        </h1>
        {mode === "enroll" ? (
          <>
            <p style={{ color: "#475569", fontSize: 14, lineHeight: 1.5 }}>
              Scan this QR code with Google Authenticator, 1Password, Authy, or any TOTP app, then enter the
              6-digit code to finish.
            </p>
            {setup ? (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", margin: "14px 0" }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={setup.qrDataUrl} alt="MFA QR code" width={220} height={220} />
                <div style={{ fontSize: 11, color: "#64748b", marginTop: 8, wordBreak: "break-all", textAlign: "center" }}>
                  Can&apos;t scan? Enter manually: <code style={{ background: "#f1f5f9", padding: "2px 6px", borderRadius: 4 }}>{setup.secret}</code>
                </div>
              </div>
            ) : (
              <div style={{ textAlign: "center", padding: 20, color: "#94a3b8" }}>Loading…</div>
            )}
          </>
        ) : (
          <p style={{ color: "#475569", fontSize: 14 }}>Open your authenticator app and enter the current 6-digit code. You can also use a backup code.</p>
        )}
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="123 456"
          inputMode="numeric"
          autoComplete="one-time-code"
          style={inputStyle}
        />
        {err && <div style={{ color: "#dc2626", fontSize: 13, margin: "6px 0" }}>{err}</div>}
        <button style={btnStyle} onClick={submit} disabled={busy || !code}>{busy ? "Checking…" : "Verify"}</button>
      </div>
    </main>
  );
}

const pageStyle: React.CSSProperties = {
  minHeight: "100vh", display: "grid", placeItems: "center", background: "#f6f8fb", padding: 20,
};
const cardStyle: React.CSSProperties = {
  width: "100%", maxWidth: 440, background: "#fff", borderRadius: 16, padding: 24,
  border: "1px solid #e2e8f0", boxShadow: "0 1px 2px rgba(0,0,0,0.04)",
};
const inputStyle: React.CSSProperties = {
  width: "100%", padding: "12px 14px", fontSize: 18, borderRadius: 10,
  border: "1px solid #cbd5e1", marginTop: 8, letterSpacing: 4, textAlign: "center",
};
const btnStyle: React.CSSProperties = {
  marginTop: 14, width: "100%", padding: "12px 20px", fontSize: 14, fontWeight: 700,
  background: "#059669", color: "#fff", border: "none", borderRadius: 10, cursor: "pointer",
};
