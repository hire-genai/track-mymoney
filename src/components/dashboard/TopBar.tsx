"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { AuthUser } from "@/lib/types";
import Icon from "@/components/Icon";
import LoginModal from "@/components/auth/LoginModal";
import { usePwa } from "@/components/pwa/PwaBoot";
import GlobalCurrencyPicker from "./GlobalCurrencyPicker";
import HideAmountsToggle from "./HideAmountsToggle";
import NotificationsBell from "./NotificationsBell";
import TourModal from "./TourModal";
import tourStyles from "./tour-modal.module.css";
import styles from "./dashboard.module.css";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p.charAt(0).toUpperCase()).join("") || "U";
}

const SHARE_URL = "https://track-mymoney.com";
const SHARE_TITLE = "Track-MyMoney";
const SHARE_TEXT =
  "I use Track-MyMoney to see exactly where my money goes every month — try it:";

export default function TopBar({ user }: { user: AuthUser | null }) {
  const router = useRouter();
  const { canInstall, isIOS, promptInstall } = usePwa();
  const [loginOpen, setLoginOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [tourOpen, setTourOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const tourKey = user ? `tmm.tour.dismissed.${user.id}` : null;

  useEffect(() => {
    if (!user || !tourKey) return;
    try {
      if (localStorage.getItem(tourKey) !== "1") setTourOpen(true);
    } catch { /* noop */ }
  }, [user, tourKey]);

  function closeTour() { setTourOpen(false); }
  function dismissTourPermanently() {
    if (!tourKey) return;
    try { localStorage.setItem(tourKey, "1"); } catch { /* noop */ }
  }

  useEffect(() => {
    if (!menuOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    const onEsc = (e: KeyboardEvent) => { if (e.key === "Escape") setMenuOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onEsc);
    };
  }, [menuOpen]);

  async function logout() {
    setMenuOpen(false);
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/");
    router.refresh();
  }

  async function doShare() {
    setMenuOpen(false);
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ title: SHARE_TITLE, text: SHARE_TEXT, url: SHARE_URL });
        return;
      }
    } catch {
      /* fallthrough to copy */
    }
    try {
      await navigator.clipboard.writeText(`${SHARE_TEXT} ${SHARE_URL}`);
      setToast("Share link copied");
      setTimeout(() => setToast(null), 2200);
    } catch {
      setToast("Could not copy");
      setTimeout(() => setToast(null), 2200);
    }
  }

  async function doInstall() {
    setMenuOpen(false);
    if (canInstall) {
      await promptInstall();
      return;
    }
    if (isIOS) {
      setToast("On iPhone: Share → Add to Home Screen");
      setTimeout(() => setToast(null), 3200);
      return;
    }
    setToast("App already installed or not supported here");
    setTimeout(() => setToast(null), 2200);
  }

  return (
    <header className={styles.topbar}>
      <div className={styles.brand}>
        <div className={styles.brandMark} aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
            <path d="M2 14 L6 6 L9 10 L13 3 L16 9" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
        <div className={styles.brandText}>
          Track<strong>-MyMoney</strong>
        </div>
      </div>

      <div className={styles.topbarRight}>
        <span data-tour="currency" style={{ display: "inline-flex" }}><GlobalCurrencyPicker /></span>
        <span data-tour="hide-amounts" style={{ display: "inline-flex" }}><HideAmountsToggle /></span>
        {user && (
          <button
            type="button"
            className={tourStyles.helpBtn}
            onClick={() => setTourOpen(true)}
            title="Open feature tour"
            aria-label="Open feature tour"
            data-tour="help"
          >
            ?
          </button>
        )}
        {user && <NotificationsBell />}

        {user ? (
          <div className={styles.userMenuWrap} ref={menuRef}>
            <button
              type="button"
              className={styles.userAvatarBtn}
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              title={user.name}
              data-tour="user-menu"
            >
              {initials(user.name)}
            </button>
            {menuOpen && (
              <div className={styles.userMenuPop} role="menu">
                <div className={styles.userMenuHead}>
                  <div className={styles.userMenuAvatar}>{initials(user.name)}</div>
                  <div>
                    <div className={styles.userMenuName}>{user.name}</div>
                    <div className={styles.userMenuEmail}>{user.email}</div>
                  </div>
                </div>
                <Link href="/profile" className={styles.userMenuItem} role="menuitem" onClick={() => setMenuOpen(false)}>
                  <Icon name="target" size={14} />
                  <span>Profile & subscription</span>
                </Link>
                <Link href="/dashboard?tab=documents" className={styles.userMenuItem} role="menuitem" onClick={() => setMenuOpen(false)}>
                  <Icon name="file" size={14} />
                  <span>Documents</span>
                </Link>
                <button type="button" className={styles.userMenuItem} onClick={doShare} role="menuitem">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 12v7a2 2 0 002 2h12a2 2 0 002-2v-7M16 6l-4-4-4 4M12 2v14" />
                  </svg>
                  <span>Share Track-MyMoney</span>
                </button>
                <button type="button" className={styles.userMenuItem} onClick={doInstall} role="menuitem">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 3v12m0 0l-4-4m4 4l4-4M5 21h14" />
                  </svg>
                  <span>Download app</span>
                </button>
                <div className={styles.userMenuDivider} />
                <button type="button" className={styles.userMenuItem} onClick={logout} role="menuitem">
                  <Icon name="logout" size={14} />
                  <span>Sign out</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <button
            type="button"
            className={styles.loginBtn}
            onClick={() => setLoginOpen(true)}
          >
            <Icon name="logout" size={14} style={{ transform: "scaleX(-1)" }} />
            <span>Login</span>
          </button>
        )}
      </div>
      {!user && <LoginModal open={loginOpen} onClose={() => setLoginOpen(false)} />}
      {user && (
        <TourModal
          open={tourOpen}
          onClose={closeTour}
          onDismissPermanently={dismissTourPermanently}
        />
      )}
      {toast && <div className={styles.topbarToast}>{toast}</div>}
    </header>
  );
}
