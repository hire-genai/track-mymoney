"use client";

import { useState } from "react";
import styles from "./dashboard.module.css";
import ConfirmModal from "./ConfirmModal";

function generateId() {
  return `${Date.now()}-${Math.random().toString(36).substring(2, 11)}`;
}

const GOAL_ICONS = ["🏠", "✈️", "📚", "🚗", "💎", "🎓", "⚽", "🎵", "💻", "🌍"];
const GOAL_COLORS = ["#ec4899", "#f97316", "#eab308", "#22c55e", "#06b6d4", "#3b82f6", "#8b5cf6", "#ec4899"];

interface NewSharedGoalModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (goal: { id: string; name: string; subCat: string; icon: string; color: string; target: number; deadline: string }) => Promise<boolean>;
  submitting?: boolean;
}

export default function NewSharedGoalModal({ open, onClose, onCreate, submitting = false }: NewSharedGoalModalProps) {
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [deadline, setDeadline] = useState("");
  const [icon, setIcon] = useState(GOAL_ICONS[0]);
  const [color, setColor] = useState(GOAL_COLORS[0]);
  const [error, setError] = useState("");

  async function handleCreate() {
    setError("");
    if (!name.trim() || !target || !deadline) {
      setError("Please fill in all fields");
      return;
    }

    const goalTarget = Number(target);
    if (!Number.isFinite(goalTarget) || goalTarget <= 0) {
      setError("Target must be a positive number");
      return;
    }

    try {
      const success = await onCreate({
        id: generateId(),
        name: name.trim(),
        subCat: name.toLowerCase().replace(/\s+/g, "-"),
        icon,
        color,
        target: goalTarget,
        deadline,
      });

      if (success) {
        setName("");
        setTarget("");
        setDeadline("");
        setIcon(GOAL_ICONS[0]);
        setColor(GOAL_COLORS[0]);
        onClose();
      }
    } catch (e) {
      setError((e as Error).message || "Failed to create goal");
    }
  }

  return (
    <div
      style={{
        display: open ? "block" : "none",
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.5)",
        zIndex: 1000,
        animation: open ? "fadeIn 150ms" : "none",
      }}
      onClick={() => onClose()}
    >
      <div
        style={{
          position: "fixed",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 1001,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            background: "var(--bg)",
            borderRadius: 12,
            padding: 20,
            maxWidth: 400,
            width: "90%",
            maxHeight: "80vh",
            overflow: "auto",
            boxShadow: "0 20px 25px -5px rgba(0,0,0,0.1)",
          }}
        >
          <h2 style={{ fontSize: 18, fontWeight: 600, marginBottom: 12 }}>Create shared goal</h2>
          <p style={{ fontSize: 13, color: "var(--fg-muted)", marginBottom: 16 }}>
            Set a household savings target. Both of you can contribute and track progress.
          </p>

          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 500, marginBottom: 4, color: "var(--fg-muted)" }}>
                Goal name
              </label>
              <input
                type="text"
                placeholder="e.g., Summer vacation"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={submitting}
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  border: "1px solid var(--border)",
                  borderRadius: 6,
                  fontSize: 13,
                  fontFamily: "inherit",
                }}
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 500, marginBottom: 4, color: "var(--fg-muted)" }}>
                Target amount
              </label>
              <input
                type="number"
                placeholder="0.00"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                disabled={submitting}
                step="0.01"
                min="0"
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  border: "1px solid var(--border)",
                  borderRadius: 6,
                  fontSize: 13,
                  fontFamily: "inherit",
                }}
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 500, marginBottom: 4, color: "var(--fg-muted)" }}>
                Target deadline
              </label>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                disabled={submitting}
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  border: "1px solid var(--border)",
                  borderRadius: 6,
                  fontSize: 13,
                  fontFamily: "inherit",
                }}
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 500, marginBottom: 6, color: "var(--fg-muted)" }}>
                Icon
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 6 }}>
                {GOAL_ICONS.map((ic) => (
                  <button
                    key={ic}
                    type="button"
                    onClick={() => setIcon(ic)}
                    disabled={submitting}
                    style={{
                      fontSize: 20,
                      padding: 8,
                      border: icon === ic ? "2px solid var(--fg)" : "1px solid var(--border)",
                      borderRadius: 6,
                      background: icon === ic ? "var(--bg-subtle)" : "transparent",
                      cursor: "pointer",
                    }}
                  >
                    {ic}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label style={{ display: "block", fontSize: 12, fontWeight: 500, marginBottom: 6, color: "var(--fg-muted)" }}>
                Color
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
                {GOAL_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    disabled={submitting}
                    style={{
                      height: 36,
                      border: color === c ? "3px solid var(--fg)" : "1px solid var(--border)",
                      borderRadius: 6,
                      background: c,
                      cursor: "pointer",
                    }}
                  />
                ))}
              </div>
            </div>

            {error && (
              <div style={{ padding: 10, background: "#fef2f2", border: "1px solid #fca5a5", borderRadius: 6, color: "#b91c1c", fontSize: 12 }}>
                {error}
              </div>
            )}

            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <button
                type="button"
                onClick={() => onClose()}
                disabled={submitting}
                style={{
                  flex: 1,
                  padding: "10px 12px",
                  border: "1px solid var(--border)",
                  background: "transparent",
                  borderRadius: 6,
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleCreate()}
                disabled={submitting || !name.trim() || !target || !deadline}
                style={{
                  flex: 1,
                  padding: "10px 12px",
                  background: "#3b82f6",
                  color: "white",
                  border: "none",
                  borderRadius: 6,
                  fontSize: 13,
                  fontWeight: 500,
                  cursor: "pointer",
                  opacity: submitting || !name.trim() || !target || !deadline ? 0.5 : 1,
                }}
              >
                {submitting ? "Creating…" : "Create goal"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
