"use client";

import { useEffect, useState } from "react";
import Icon from "@/components/Icon";

export type UploadKind = "statement" | "receipt";

export type WizardStatus =
  | { phase: "idle" }
  | { phase: "parsing"; message: string }
  | { phase: "done";    message: string }
  | { phase: "error";   message: string };

interface Props {
  open: boolean;
  onClose: () => void;
  /** Called once the user has chosen kind and clicked Upload — host component then opens its own file picker. */
  onProceed: (kind: UploadKind) => void;
  receiptPrompt: string;
  bankPrompt: string;
  /** Host-driven parse/commit state. When phase != "idle", Step 3 is shown. */
  status?: WizardStatus;
}

/**
 * Three-step modal: pick kind → see the CSV conversion recipe → upload.
 * The host keeps the actual <input type="file"> so this stays presentation-only.
 */
export default function UploadWizard({ open, onClose, onProceed, receiptPrompt, bankPrompt, status }: Props) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [kind, setKind] = useState<UploadKind | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) { setStep(1); setKind(null); setCopied(false); }
  }, [open]);

  // Advance to step 3 the moment the host reports any non-idle status.
  useEffect(() => {
    if (status && status.phase !== "idle" && step !== 3) setStep(3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status?.phase]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const prompt = kind === "receipt" ? receiptPrompt : bankPrompt;

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch { /* ignore */ }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="uploadWizardTitle"
      onClick={onClose}
      style={{
        position: "fixed", inset: 0, background: "rgba(15,23,42,0.55)",
        display: "grid", placeItems: "center", zIndex: 1000, padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%", maxWidth: 560, background: "var(--bg-elev, #fff)",
          borderRadius: 16, overflow: "hidden", border: "1px solid var(--border, #e2e8f0)",
          boxShadow: "0 10px 30px rgba(15,23,42,0.18)",
        }}
      >
        <header style={{ padding: "16px 20px", borderBottom: "1px solid var(--border, #eef2f7)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div>
            <div style={{ fontSize: 11, color: "var(--fg-muted, #64748b)", textTransform: "uppercase", letterSpacing: 0.5 }}>
              Step {step} of 3
            </div>
            <h2 id="uploadWizardTitle" style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
              {step === 1 ? "What are you uploading?"
                : step === 2 ? (kind === "receipt" ? "Upload your receipt" : "Upload your statement")
                : status?.phase === "parsing" ? "Processing…"
                : status?.phase === "done" ? "Done"
                : "Something went wrong"}
            </h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" style={closeBtnStyle}>×</button>
        </header>

        {step === 1 && (
          <div style={{ padding: 20, display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
            <KindCard
              iconName="file"
              title="Bank or Credit Card Statement"
              body="PDF, CSV or Excel export from your bank's net-banking portal."
              onPick={() => { setKind("statement"); setStep(2); }}
            />
            <KindCard
              iconName="camera"
              title="Receipt"
              body="A photo or PDF of a till receipt, invoice, or bill."
              onPick={() => { setKind("receipt"); setStep(2); }}
            />
          </div>
        )}

        {step === 2 && (
          <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ fontSize: 13, lineHeight: 1.55, color: "var(--fg, #0f172a)" }}>
              {kind === "receipt" ? (
                <>
                  Upload a <b>photo or PDF</b> of the receipt directly — we&apos;ll read
                  merchant, amount and date with AI vision. If the photo is unclear, use
                  the prompt below to convert it to a CSV first and upload the CSV instead.
                </>
              ) : (
                <>
                  Most banks give you a <b>CSV or Excel</b> download in their statements page —
                  that&apos;s the cleanest path. If you only have a PDF, use the prompt below to
                  convert it to CSV in ChatGPT / Gemini, then upload the CSV.
                </>
              )}
            </div>

            <div style={{ background: "var(--bg-subtle, #f8fafc)", border: "1px dashed var(--border, #e2e8f0)", borderRadius: 10, padding: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, gap: 10 }}>
                <strong style={{ fontSize: 13 }}>
                  {kind === "receipt" ? "Convert receipt → CSV (prompt)" : "Convert statement → CSV (prompt)"}
                </strong>
                <button type="button" onClick={copyPrompt} style={copyBtnStyle}>
                  {copied ? "✓ Copied" : "📋 Copy prompt"}
                </button>
              </div>
              <p style={{ margin: 0, fontSize: 11, color: "var(--fg-muted, #64748b)", lineHeight: 1.5 }}>
                Paste into ChatGPT / Gemini, attach your {kind === "receipt" ? "receipt photo" : "statement PDF"}, save the reply as a <code>.csv</code>, then click Upload.
              </p>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <button type="button" onClick={() => setStep(1)} style={ghostBtnStyle}>← Back</button>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" onClick={onClose} style={ghostBtnStyle}>Cancel</button>
                <button
                  type="button"
                  onClick={() => kind && onProceed(kind)}
                  style={primaryBtnStyle}
                >
                  <Icon name="upload" size={13} />
                  <span>Upload {kind === "receipt" ? "receipt" : "statement"}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14, minHeight: 160 }}>
            {status?.phase === "parsing" && (
              <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14, padding: "20px 0" }}>
                <span
                  aria-hidden
                  style={{
                    width: 32, height: 32, borderRadius: "50%",
                    border: "3px solid #e2e8f0", borderTopColor: "#059669",
                    animation: "tmm-wizspin 0.8s linear infinite", display: "inline-block",
                  }}
                />
                <div style={{ fontSize: 13, color: "var(--fg, #0f172a)", textAlign: "center" }}>{status.message}</div>
                <style>{`@keyframes tmm-wizspin { to { transform: rotate(360deg); } }`}</style>
              </div>
            )}
            {status?.phase === "done" && (
              <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", color: "#065f46", padding: 14, borderRadius: 10, fontSize: 14, lineHeight: 1.6 }}>
                <div style={{ fontWeight: 800, marginBottom: 4 }}>✓ Upload complete</div>
                <div>{status.message}</div>
              </div>
            )}
            {status?.phase === "error" && (
              <div style={{ background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", padding: 14, borderRadius: 10, fontSize: 14, lineHeight: 1.6 }}>
                <div style={{ fontWeight: 800, marginBottom: 4 }}>⚠ Upload failed</div>
                <div>{status.message}</div>
              </div>
            )}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
              {status?.phase === "error" && (
                <button type="button" onClick={() => setStep(2)} style={ghostBtnStyle}>← Try again</button>
              )}
              <button
                type="button"
                onClick={onClose}
                disabled={status?.phase === "parsing"}
                style={status?.phase === "parsing" ? { ...primaryBtnStyle, opacity: 0.6, cursor: "wait" } : primaryBtnStyle}
              >
                {status?.phase === "done" ? "Done" : status?.phase === "parsing" ? "Working…" : "Close"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function KindCard({ iconName, title, body, onPick }: { iconName: string; title: string; body: string; onPick: () => void }) {
  return (
    <button
      type="button"
      onClick={onPick}
      style={{
        textAlign: "left", background: "var(--bg-subtle, #f8fafc)", border: "1px solid var(--border, #e2e8f0)",
        borderRadius: 12, padding: 14, cursor: "pointer", display: "flex", flexDirection: "column", gap: 6,
      }}
    >
      <div style={{ width: 36, height: 36, borderRadius: 10, background: "var(--brand, #059669)", color: "#fff", display: "grid", placeItems: "center" }}>
        <Icon name={iconName as never} size={18} />
      </div>
      <strong style={{ fontSize: 14 }}>{title}</strong>
      <span style={{ fontSize: 12, color: "var(--fg-muted, #64748b)", lineHeight: 1.5 }}>{body}</span>
    </button>
  );
}

const closeBtnStyle: React.CSSProperties = {
  background: "transparent", border: 0, fontSize: 22, cursor: "pointer", color: "var(--fg-muted, #64748b)", width: 32, height: 32, borderRadius: 8,
};
const copyBtnStyle: React.CSSProperties = {
  padding: "6px 10px", borderRadius: 999, border: "1px solid var(--brand, #10b981)",
  background: "var(--brand-soft, #d1fae5)", color: "var(--brand-dark, #047857)", fontWeight: 700,
  cursor: "pointer", fontSize: 11,
};
const primaryBtnStyle: React.CSSProperties = {
  padding: "8px 14px", borderRadius: 10, background: "var(--brand, #059669)", color: "#fff",
  border: "none", fontWeight: 700, fontSize: 13, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6,
};
const ghostBtnStyle: React.CSSProperties = {
  padding: "8px 12px", borderRadius: 10, background: "transparent", color: "var(--fg, #0f172a)",
  border: "1px solid var(--border, #cbd5e1)", fontWeight: 600, fontSize: 13, cursor: "pointer",
};
