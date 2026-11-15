"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { AuthUser } from "@/lib/types";
import Icon from "@/components/Icon";
import LoginModal from "@/components/auth/LoginModal";
import InstallButton from "@/components/pwa/InstallButton";
import ShareButton from "@/components/share/ShareButton";
import GlobalCurrencyPicker from "./GlobalCurrencyPicker";
import HideAmountsToggle from "./HideAmountsToggle";
import PlanChip from "./PlanChip";
import styles from "./dashboard.module.css";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p.charAt(0).toUpperCase()).join("") || "U";
}

export default function TopBar({ user }: { user: AuthUser | null }) {
  const router = useRouter();
  const [loginOpen, setLoginOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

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

  return (
    <header className={styles.topbar}>
      <div className={styles.brand}>
        <div className={styles.brandMark}>T</div>
        <div className={styles.brandText}>
          Track-<strong>MyMoney</strong>
        </div>
      </div>

      <div className={styles.topbarRight}>
        <div className={styles.toolbarGroup} aria-label="App controls">
          <GlobalCurrencyPicker />
          <HideAmountsToggle />
          <ShareButton />
          <InstallButton />
        </div>

        {user && <PlanChip />}

        {user ? (
          <div className={styles.userMenuWrap} ref={menuRef}>
            <button
              type="button"
              className={styles.userAvatarBtn}
              onClick={() => setMenuOpen((v) => !v)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              title={user.name}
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
    </header>
  );
}
