"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Icon from "@/components/Icon";
import ConfirmModal from "./ConfirmModal";
import styles from "./statements.module.css";

interface DocumentsPanelProps {
  /** Pass false to render a sign-in prompt. If omitted we probe /api/imports. */
  authenticated?: boolean;
  /** When true, show the file list expanded on first render. */
  defaultOpen?: boolean;
  /** Change this value to force a reload (e.g. right after a new upload). */
  refreshKey?: number;
}

/**
 * Unified "Documents" panel — shows every file reference the user has
 * registered, whether that is an uploaded bank-statement CSV (server-backed)
 * or an asset-vault file link (localStorage only — we never store the file
 * itself, only the Drive URL the user pasted).
 *
 * Deleting a bank statement cascades to every transaction extracted from it,
 * because imports.transactions is a JSONB column on the same row.
 * Deleting an asset-vault link clears fileLink + docsFolder on the matching
 * entry (the structured data stays — only the file pointer goes).
 */

interface Statement {
  id: number;
  person: "A" | "B";
  filename: string;
  mime: string;
  rowCount: number;
  createdAt: string;
  totalCredit: number;
  totalDebit: number;
  firstDate: string | null;
  lastDate: string | null;
}

const VAULT_STORAGE_KEY = "tmm.assetVault.v1";
const VAULT_PEOPLE_KEY = "tmm.assetVault.people.v1";
const VAULT_UPLOADS_KEY = "tmm.assetVault.uploads.v1";

interface VaultUpload {
  id: string;
  filename: string;
  size: number;
  uploadedAt: string;
  entryCount: number;
  personCount: number;
  /** Set when the row came from the server-backed household ledger. */
  uploadedBy?: number;
  uploaderEmail?: string;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function formatMoney(n: number): string {
  return n.toLocaleString(undefined, { maximumFractionDigits: 0 });
}

function formatMonthRange(firstIso: string, lastIso: string): string {
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const parse = (iso: string) => {
    const [y, m] = iso.split("-");
    return { y, m: names[Number(m) - 1] ?? "" };
  };
  const a = parse(firstIso);
  const b = parse(lastIso);
  if (!a.m || !b.m) return "";
  if (a.m === b.m && a.y === b.y) return `${a.m} ${a.y}`;
  if (a.y === b.y) return `${a.m} – ${b.m} ${a.y}`;
  return `${a.m} ${a.y} – ${b.m} ${b.y}`;
}

function readVaultUploads(): VaultUpload[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(VAULT_UPLOADS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as VaultUpload[];
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

/** Remove the upload record and every vault entry/person this upload created. */
function deleteVaultUpload(uploadId: string): { entriesRemoved: number; peopleRemoved: number } {
  let entriesRemoved = 0;
  let peopleRemoved = 0;
  if (typeof window === "undefined") return { entriesRemoved, peopleRemoved };
  try {
    const raw = localStorage.getItem(VAULT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, Array<{ id: string; values: Record<string, string>; sourceUploadId?: string }>>;
      for (const key of Object.keys(parsed)) {
        const before = parsed[key].length;
        parsed[key] = parsed[key].filter((e) => e.sourceUploadId !== uploadId);
        entriesRemoved += before - parsed[key].length;
      }
      localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(parsed));
    }
    const rawP = localStorage.getItem(VAULT_PEOPLE_KEY);
    if (rawP) {
      const people = JSON.parse(rawP) as Array<{ id: string; sourceUploadId?: string }>;
      const before = people.length;
      const kept = people.filter((p) => p.sourceUploadId !== uploadId);
      peopleRemoved = before - kept.length;
      localStorage.setItem(VAULT_PEOPLE_KEY, JSON.stringify(kept));
    }
    const rawU = localStorage.getItem(VAULT_UPLOADS_KEY);
    if (rawU) {
      const uploads = JSON.parse(rawU) as VaultUpload[];
      const kept = uploads.filter((u) => u.id !== uploadId);
      localStorage.setItem(VAULT_UPLOADS_KEY, JSON.stringify(kept));
    }
    window.dispatchEvent(new CustomEvent("tmm:vault-uploads-changed"));
  } catch { /* noop */ }
  return { entriesRemoved, peopleRemoved };
}

type DeleteTarget =
  | { kind: "statement"; id: number; filename: string }
  | { kind: "vault-upload"; uploadId: string; filename: string; entryCount: number; personCount: number };

export default function DocumentsPanel({ authenticated = true, defaultOpen = false, refreshKey = 0 }: DocumentsPanelProps = {}) {
  const router = useRouter();
  const [statements, setStatements] = useState<Statement[] | null>(null);
  const [vaultUploads, setVaultUploads] = useState<VaultUpload[]>([]);
  const [viewerId, setViewerId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(!defaultOpen);

  const loadStatements = useCallback(async () => {
    if (!authenticated) { setStatements([]); return; }
    try {
      const res = await fetch("/api/imports");
      const data = (await res.json()) as { ok?: boolean; statements?: Statement[]; error?: string };
      if (!res.ok || !data.ok) throw new Error(data.error ?? `Failed to load (${res.status})`);
      setStatements(data.statements ?? []);
    } catch (e) {
      setError((e as Error).message);
      setStatements([]);
    }
  }, [authenticated]);

  const loadVault = useCallback(async () => {
    // Server is the source of truth so the household partner sees uploads
    // too. Fall back to the local ledger when offline or unauthenticated.
    if (!authenticated) { setVaultUploads(readVaultUploads()); return; }
    try {
      const res = await fetch("/api/vault/uploads");
      const data = (await res.json()) as { ok?: boolean; uploads?: VaultUpload[]; viewerId?: number };
      if (res.ok && data.ok && Array.isArray(data.uploads)) {
        setVaultUploads(data.uploads);
        setViewerId(typeof data.viewerId === "number" ? data.viewerId : null);
        return;
      }
    } catch { /* fall through */ }
    setVaultUploads(readVaultUploads());
  }, [authenticated]);

  useEffect(() => { void loadStatements(); void loadVault(); }, [loadStatements, loadVault, refreshKey]);

  // Refresh vault refs when the Asset Vault writes back to localStorage.
  // Storage events only fire cross-tab, so AssetVaultTab also dispatches a
  // custom "tmm:vault-uploads-changed" event for same-tab updates.
  useEffect(() => {
    function onStorage(e: StorageEvent) {
      if (e.key === VAULT_STORAGE_KEY || e.key === VAULT_UPLOADS_KEY || e.key === VAULT_PEOPLE_KEY) void loadVault();
    }
    function onVault() { void loadVault(); }
    function onImports() { void loadStatements(); }
    window.addEventListener("storage", onStorage);
    window.addEventListener("tmm:vault-uploads-changed", onVault);
    window.addEventListener("tmm:imports-changed", onImports);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("tmm:vault-uploads-changed", onVault);
      window.removeEventListener("tmm:imports-changed", onImports);
    };
  }, [loadVault, loadStatements]);

  async function doDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    setError(null);
    if (target.kind === "statement") {
      const key = `s:${target.id}`;
      setDeleting(key);
      try {
        const res = await fetch(`/api/imports/${target.id}`, { method: "DELETE" });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok || !data.ok) throw new Error(data.error ?? `Delete failed (${res.status})`);
        setStatements((prev) => (prev ? prev.filter((s) => s.id !== target.id) : prev));
        router.refresh();
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setDeleting(null);
      }
    } else {
      const key = `u:${target.uploadId}`;
      setDeleting(key);
      try {
        // /api/vault/uploads DELETE cascades through asset_entries AND the
        // upload ledger row, and rejects the call if the viewer isn't the
        // uploader (403 NOT_UPLOADER).
        const res = await fetch(`/api/vault/uploads?uploadId=${encodeURIComponent(target.uploadId)}`, { method: "DELETE" });
        const data = (await res.json()) as { ok?: boolean; error?: string; code?: string };
        if (!res.ok || !data.ok) throw new Error(data.error ?? `Delete failed (${res.status})`);
        // Clear the local mirror too so the Documents list updates instantly.
        deleteVaultUpload(target.uploadId);
        await loadVault();
        router.refresh();
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setDeleting(null);
      }
    }
  }

  const totalCount = (statements?.length ?? 0) + vaultUploads.length;

  return (
    <section className={styles.wrap} style={{ marginTop: 10 }}>
      <button
        type="button"
        onClick={() => setCollapsed((v) => !v)}
        aria-expanded={!collapsed}
        style={{
          display: "flex", alignItems: "center", gap: 8, width: "100%",
          background: "transparent", border: 0, padding: "6px 2px", cursor: "pointer",
          font: "inherit", color: "inherit",
        }}
      >
        <Icon name={collapsed ? "chevron-right" : "chevron-down"} size={14} />
        <strong style={{ flex: 1, textAlign: "left" }}>📁 Documents</strong>
        <span className={styles.count}>{totalCount} file{totalCount !== 1 ? "s" : ""}</span>
      </button>

      {!collapsed && (
        <div style={{ marginTop: 8 }}>
          <h4 style={{ margin: "8px 0 6px", fontSize: 13, color: "#64748b", fontWeight: 700 }}>
            Bank / Credit-Card Statements
          </h4>
          {!authenticated ? (
            <div className={styles.empty}>Sign in to see uploaded statements.</div>
          ) : statements === null ? (
            <div className={styles.empty}>Loading…</div>
          ) : statements.length === 0 ? (
            <div className={styles.empty}>No statements uploaded yet.</div>
          ) : (
            <div className={styles.list}>
              {statements.map((s) => {
                const key = `s:${s.id}`;
                return (
                  <div key={s.id} className={styles.strip}>
                    <div className={styles.fileIcon}><Icon name="file" size={16} /></div>
                    <div className={styles.body}>
                      <div className={styles.filename} title={s.filename}>{s.filename}</div>
                      <div className={styles.meta}>
                        <span className={`${styles.personPill} ${s.person === "B" ? styles.personPillPartner : ""}`}>
                          {s.person === "A" ? "You" : "Partner"}
                        </span>
                        <span className={styles.metaDot}>Uploaded {formatDate(s.createdAt)}</span>
                        <span className={styles.metaDot}>{s.rowCount} txns</span>
                        {s.firstDate && s.lastDate && (
                          <span className={styles.metaDot} style={{ fontWeight: 600, color: "#047857" }}>
                            {formatMonthRange(s.firstDate, s.lastDate)}
                          </span>
                        )}
                        <span className={styles.metaDot}>+{formatMoney(s.totalCredit)} / -{formatMoney(s.totalDebit)}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className={styles.deleteBtn}
                      onClick={() => setDeleteTarget({ kind: "statement", id: s.id, filename: s.filename })}
                      disabled={deleting === key}
                      title="Delete statement and all its transactions"
                      aria-label="Delete statement"
                    >
                      <Icon name="x" size={12} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <h4 style={{ margin: "14px 0 6px", fontSize: 13, color: "#64748b", fontWeight: 700 }}>
            Asset Vault CSV Imports
          </h4>
          {vaultUploads.length === 0 ? (
            <div className={styles.empty}>No CSV imports into the Asset Vault yet.</div>
          ) : (
            <div className={styles.list}>
              {vaultUploads.map((u) => {
                const key = `u:${u.id}`;
                // Server-backed rows carry uploadedBy; local-only rows (pre-
                // server-ledger, or offline) default to deletable since only
                // the uploader could possibly have them in localStorage.
                const canDelete = u.uploadedBy == null || viewerId == null || u.uploadedBy === viewerId;
                const uploaderLabel = u.uploadedBy != null && viewerId != null
                  ? (u.uploadedBy === viewerId ? "You" : (u.uploaderEmail || "Partner"))
                  : null;
                return (
                  <div key={u.id} className={styles.strip}>
                    <div className={styles.fileIcon}><Icon name="file" size={16} /></div>
                    <div className={styles.body}>
                      <div className={styles.filename} title={u.filename}>{u.filename}</div>
                      <div className={styles.meta}>
                        {uploaderLabel && (
                          <span className={`${styles.personPill} ${u.uploadedBy !== viewerId ? styles.personPillPartner : ""}`}>
                            {uploaderLabel}
                          </span>
                        )}
                        <span className={styles.metaDot}>Imported {formatDate(u.uploadedAt)}</span>
                        <span className={styles.metaDot}>{u.entryCount} vault entries</span>
                        {u.personCount > 0 && <span className={styles.metaDot}>{u.personCount} people added</span>}
                        <span className={styles.metaDot}>{(u.size / 1024).toFixed(1)} KB</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className={styles.deleteBtn}
                      onClick={() => setDeleteTarget({
                        kind: "vault-upload",
                        uploadId: u.id,
                        filename: u.filename,
                        entryCount: u.entryCount,
                        personCount: u.personCount,
                      })}
                      disabled={deleting === key || !canDelete}
                      title={canDelete
                        ? "Delete this import and every vault entry it created"
                        : "Only the partner who uploaded this file can delete it"}
                      aria-label="Delete vault import"
                    >
                      <Icon name="x" size={12} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <p style={{ marginTop: 10, fontSize: 12, color: "#64748b", lineHeight: 1.5 }}>
            Track-MyMoney never stores your actual files — only parsed transactions (for bank
            statements), the Drive link you pasted (for asset vault documents), or the parsed
            rows (for asset vault CSV imports). Deleting a statement or vault import removes{" "}
            <strong>everything it created</strong>.
          </p>
        </div>
      )}

      {error && <div className={styles.error}>⚠ {error}</div>}

      <ConfirmModal
        open={deleteTarget !== null}
        tone="danger"
        title={
          deleteTarget?.kind === "statement"
            ? "Delete this statement?"
            : "Delete this vault import?"
        }
        body={
          deleteTarget?.kind === "statement"
            ? <>&ldquo;{deleteTarget.filename}&rdquo; will be removed, along with every transaction from this statement. This can&apos;t be undone.</>
            : deleteTarget
            ? <>&ldquo;{deleteTarget.filename}&rdquo; will be removed, along with the <strong>{deleteTarget.entryCount} vault entries</strong>{deleteTarget.personCount > 0 ? <> and <strong>{deleteTarget.personCount} people</strong></> : null} this import created. Any edits you made to those entries will be lost. This can&apos;t be undone.</>
            : null
        }
        confirmLabel={deleteTarget?.kind === "statement" ? "Delete" : "Delete import"}
        onConfirm={() => void doDelete()}
        onClose={() => setDeleteTarget(null)}
      />
    </section>
  );
}
