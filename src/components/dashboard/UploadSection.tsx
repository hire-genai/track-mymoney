"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useFinance } from "@/context/FinanceContext";
import { MONTHS, PEOPLE } from "@/lib/finance-data";
import type { PersonId } from "@/lib/types";
import Icon from "@/components/Icon";
import styles from "./dashboard.module.css";

export default function UploadSection() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    activePerson,
    setActivePerson,
    simulateUpload,
    txns,
    uploadedPersons,
    authenticated,
    importsCount,
    registerImportPicker,
  } = useFinance();
  const [over, setOver] = useState(false);
  const [flash, setFlash] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const activePersonName = PEOPLE[activePerson].name;
  const filesCount = authenticated
    ? importsCount
    : (uploadedPersons.A ? 1 : 0) + (uploadedPersons.B ? 1 : 0);
  const txnCount = useMemo(() => {
    let total = 0;
    for (const m of MONTHS) {
      total += (txns.A[m]?.length ?? 0) + (txns.B[m]?.length ?? 0);
    }
    return total;
  }, [txns]);

  const setImportParam = useCallback(
    (value: PersonId | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (value) params.set("import", value);
      else params.delete("import");
      const qs = params.toString();
      router.replace(qs ? `/dashboard?${qs}` : "/dashboard", { scroll: false });
    },
    [router, searchParams],
  );

  function demoTrigger() {
    simulateUpload(activePerson);
    setFlash(true);
    setTimeout(() => setFlash(false), 700);
  }

  function clearFile(e: React.MouseEvent) {
    e.stopPropagation();
    setFile(null);
    setImportParam(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  const openPicker = useCallback(
    (id: PersonId) => {
      if (authenticated) {
        setActivePerson(id);
        setImportParam(id);
        setFlash(true);
        setTimeout(() => setFlash(false), 500);
        setTimeout(() => inputRef.current?.click(), 0);
      } else {
        simulateUpload(id);
      }
    },
    [authenticated, setActivePerson, setImportParam, simulateUpload],
  );

  useEffect(() => {
    registerImportPicker(openPicker);
    return () => registerImportPicker(null);
  }, [openPicker, registerImportPicker]);

  function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0] ?? null;
    if (!picked) return;
    if (authenticated) {
      setFile(picked);
      setImportParam(activePerson);
    } else {
      demoTrigger();
    }
    if (inputRef.current) inputRef.current.value = "";
  }

  function handleClick() {
    inputRef.current?.click();
  }

  return (
    <section className={styles.uploadWrap}>
      <div
        className={`${styles.dropzone} ${over ? styles.dropzoneOver : ""} ${
          flash ? styles.dropzoneFlash : ""
        }`}
        onClick={handleClick}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          const dropped = e.dataTransfer.files?.[0];
          if (authenticated) {
            if (dropped) {
              setFile(dropped);
              setImportParam(activePerson);
            }
          } else {
            demoTrigger();
          }
        }}
      >
        <div className={styles.dropIcon}>
          <Icon name="upload" size={20} />
        </div>
        <div style={{ flex: 1 }}>
          <h3 className={styles.dropTitle}>
            {authenticated && file ? (
              <>Ready: <strong>{file.name}</strong></>
            ) : (
              <>Upload <strong>{activePersonName === "You" ? "your" : "Partner's"}</strong> statement</>
            )}
          </h3>
          <p className={styles.dropHint}>
            {authenticated
              ? file
                ? `${(file.size / 1024).toFixed(0)} KB · click to replace`
                : "PDF, CSV or TXT · select a file to get started"
              : "PDF or CSV · auto-categorized (demo preview)"}
          </p>
        </div>
        {authenticated && file && (
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              onClick={clearFile}
              title="Clear selected file"
              aria-label="Clear selected file"
              style={{
                width: 26,
                height: 26,
                borderRadius: "50%",
                border: "1px solid var(--border, #e2e8f0)",
                background: "#fff",
                color: "#64748b",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                padding: 0,
              }}
            >
              <Icon name="x" size={11} />
            </button>
          </div>
        )}
        <input
          ref={inputRef}
          type="file"
          hidden
          accept={authenticated ? ".pdf,.csv,.txt,application/pdf,text/csv,text/plain" : ".pdf,.csv"}
          onChange={onFile}
        />
      </div>

      <div className={styles.uploadStats}>
        <div className={styles.statBadge}>
          <div className={styles.statIcon} data-tone="indigo">
            <Icon name="file" size={14} />
          </div>
          <div>
            <div className={styles.statLabel}>Files</div>
            <div className={styles.statValue}>{filesCount}</div>
          </div>
        </div>
        <div className={styles.statBadge}>
          <div className={styles.statIcon} data-tone="emerald">
            <Icon name="bot" size={14} />
          </div>
          <div>
            <div className={styles.statLabel}>Txns</div>
            <div className={styles.statValue}>{txnCount}</div>
          </div>
        </div>
      </div>
    </section>
  );
}
