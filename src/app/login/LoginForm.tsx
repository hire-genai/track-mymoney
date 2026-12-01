"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import styles from "./login.module.css";

type Step = "email" | "name" | "code" | "restricted";

// Only allow same-origin relative paths in `next` to prevent open-redirect.
function safeNext(raw: string | null): string {
  if (!raw) return "/dashboard";
  if (!raw.startsWith("/") || raw.startsWith("//")) return "/dashboard";
  return raw;
}

export default function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawNext = searchParams.get("next");
  const next = safeNext(rawNext);
  // When the join flow bounces here, it passes the invited email + lock=1 so
  // the field is pre-filled and immutable — partner must sign in as that
  // exact address, not as another account they also own.
  const lockedEmail = searchParams.get("lock") === "1" ? (searchParams.get("email") || "") : "";
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState(lockedEmail);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return;
    const id = setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => clearTimeout(id);
  }, [resendIn]);

  async function checkEmail(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, next: rawNext ?? undefined }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        exists?: boolean;
        restricted?: boolean;
      };
      if (data.restricted) {
        setStep("restricted");
        return;
      }
      if (!res.ok) {
        setError(data.error || "Could not check this email. Try again.");
        return;
      }
      if (data.exists) {
        await sendOtp();
      } else {
        setStep("name");
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function sendOtp(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, next: rawNext ?? undefined }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        devCode?: string;
        devReason?: string;
        restricted?: boolean;
      };
      if (data.restricted) {
        setStep("restricted");
        return;
      }
      if (!res.ok) {
        setError(data.error || "Could not send code. Try again.");
        return;
      }
      setStep("code");
      if (data.devCode) {
        setInfo(`Dev mode (${data.devReason}): your code is ${data.devCode}`);
      } else {
        setInfo(`Code sent to ${email}`);
      }
      setResendIn(30);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function verifyOtp(e?: React.FormEvent) {
    e?.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/verify-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code, name }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; isAdmin?: boolean; requiresMfa?: boolean };
      if (!res.ok) {
        setError(data.error || "Verification failed.");
        return;
      }
      // Resolve the final destination here so we can pass it through the MFA
      // step too. Precedence: explicit ?next= > admin default > user default.
      const explicitNext = searchParams.get("next");
      const finalDest = explicitNext ? next : data.isAdmin ? "/admin" : "/dashboard";
      const dest = data.requiresMfa
        ? `/mfa?next=${encodeURIComponent(finalDest)}`
        : finalDest;
      router.replace(dest);
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  if (step === "restricted") {
    return (
      <div className={styles.form}>
        <div className={styles.error} role="alert" style={{ textAlign: "center", padding: "14px 12px" }}>
          This page is restricted for you.
        </div>
        <button
          type="button"
          className={styles.linkBtn}
          onClick={() => {
            setStep("email");
            setEmail("");
            setError(null);
            setInfo(null);
          }}
        >
          Try another email
        </button>
      </div>
    );
  }

  if (step === "email") {
    return (
      <form className={styles.form} onSubmit={checkEmail}>
        <label className={styles.label}>
          Email address
          {lockedEmail && (
            <span style={{ fontWeight: 400, color: "#64748b", fontSize: 12, marginLeft: 8 }}>
              · locked by partner invite
            </span>
          )}
        </label>
        <input
          className={styles.input}
          type="email"
          placeholder="you@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          readOnly={Boolean(lockedEmail)}
          autoComplete="email"
          autoFocus
          style={lockedEmail ? { background: "#f1f5f9", cursor: "not-allowed" } : undefined}
        />
        {error && <div className={styles.error}>{error}</div>}
        <button
          type="submit"
          className={styles.primary}
          disabled={loading || !email}
        >
          {loading ? "Checking…" : "Continue"}
        </button>
      </form>
    );
  }

  if (step === "name") {
    return (
      <form className={styles.form} onSubmit={sendOtp}>
        <div className={styles.returnChip}>
          <span>{email}</span>
          <button
            type="button"
            className={styles.linkBtn}
            onClick={() => {
              setStep("email");
              setName("");
              setError(null);
              setInfo(null);
            }}
          >
            Change
          </button>
        </div>
        <label className={styles.label}>Your name</label>
        <input
          className={styles.input}
          type="text"
          placeholder="First Last Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
          required
          autoFocus
        />
        {error && <div className={styles.error}>{error}</div>}
        <button
          type="submit"
          className={styles.primary}
          disabled={loading || !name.trim()}
        >
          {loading ? "Sending…" : "Send verification code"}
        </button>
      </form>
    );
  }

  return (
    <form className={styles.form} onSubmit={verifyOtp}>
      <div className={styles.returnChip}>
        <span>{email}</span>
        <button
          type="button"
          className={styles.linkBtn}
          onClick={() => {
            setStep("email");
            setCode("");
            setError(null);
            setInfo(null);
          }}
        >
          Change
        </button>
      </div>
      <label className={styles.label}>10-character code</label>
      <input
        className={`${styles.input} ${styles.otpInput}`}
        type="text"
        inputMode="text"
        maxLength={10}
        autoCapitalize="characters"
        placeholder="XXXXXXXXXX"
        value={code}
        onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, "").slice(0, 10))}
        required
        autoFocus
      />
      {info && !error && <div className={styles.info}>{info}</div>}
      {error && <div className={styles.error}>{error}</div>}
      <button
        type="submit"
        className={styles.primary}
        disabled={loading || code.length !== 10}
      >
        {loading ? "Verifying…" : "Verify & continue"}
      </button>
      <button
        type="button"
        className={styles.linkBtn}
        onClick={() => sendOtp()}
        disabled={resendIn > 0 || loading}
      >
        {resendIn > 0 ? `Resend in ${resendIn}s` : "Resend code"}
      </button>
    </form>
  );
}
