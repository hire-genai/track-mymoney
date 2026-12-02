import { redirect } from "next/navigation";
import Link from "next/link";
import { getSessionUser } from "@/lib/auth";
import { isAdmin } from "@/lib/admin";
import { loadAdminOverview } from "@/lib/admin-data";
import { requireMfaVerifiedPage } from "@/lib/mfa-guard";
import AdminApp from "@/components/admin/AdminApp";
import styles from "./restricted.module.css";

export const instant = false;

export default async function AdminPage() {
  const user = await getSessionUser({ allowUnverified: true });

  if (!user) {
    redirect("/login?next=/admin");
  }

  if (!isAdmin(user)) {
    return (
      <main className={styles.page}>
        <section className={styles.card} role="alert" aria-labelledby="restricted-title">
          <div className={styles.brandRow}>
            <span className={styles.brandLogo} aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 20 20" fill="none">
                <path d="M2 15L6 8L10 11L14 5L18 10" stroke="white" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            Track-MyMoney · Admin
          </div>

          <div className={styles.iconWrap} aria-hidden="true">
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none">
              <path
                d="M7 10V8a5 5 0 0110 0v2m-11 0h12a1 1 0 011 1v8a1 1 0 01-1 1H6a1 1 0 01-1-1v-8a1 1 0 011-1z"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="12" cy="15" r="1.4" fill="currentColor" />
            </svg>
          </div>

          <span className={styles.eyebrow}>Access restricted</span>
          <h1 id="restricted-title" className={styles.title}>
            This page is restricted for you.
          </h1>
          <p className={styles.subtitle}>
            The admin console is available only to the Track-MyMoney owners.
            Your account doesn&apos;t have the privileges required to view this page.
          </p>

          <div className={styles.actions}>
            <Link href="/dashboard" className={styles.btnPrimary}>
              Back to dashboard
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                <path d="M3 7h8m0 0L7.5 3.5M11 7l-3.5 3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </Link>
            <Link href="/" className={styles.btnGhost}>
              Return to home
            </Link>
          </div>

          <div className={styles.divider} />

          <div className={styles.foot}>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M6 1.5L2 3v4c0 2.5 1.8 4.8 4 5.4C8.2 11.8 10 9.5 10 7V3L6 1.5z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
            </svg>
            Signed in as {user.email}
          </div>
        </section>
      </main>
    );
  }

  await requireMfaVerifiedPage(user, "/admin");
  const overview = await loadAdminOverview();
  return <AdminApp user={user} overview={overview} />;
}
