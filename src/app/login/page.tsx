import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { isAdmin } from "@/lib/admin";
import Link from "next/link";
import LoginForm from "./LoginForm";
import styles from "./login.module.css";

export const instant = false;

function safeNext(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//")) return fallback;
  return raw;
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const sp = await searchParams;
  const user = await getSessionUser({ allowUnverified: true });
  if (user) redirect(safeNext(sp.next, isAdmin(user) ? "/admin" : "/dashboard"));

  return (
    <div className={styles.page}>
      {/* Left — brand story */}
      <div className={styles.left}>
        <div className={styles.leftInner}>
          <Link href="/" className={styles.backLink}>
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M9.5 2.5L5 7l4.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            Back to home
          </Link>

          <div className={styles.leftContent}>
            <div className={styles.leftLogo}>
              <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
                <path d="M2 15L6 8L10 11L14 5L18 10" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>
            <div className={styles.leftBrand}>Track<em>-MyMoney</em></div>

            <h2 className={styles.leftHeadline}>
              Know exactly where<br />every rupee goes.
            </h2>
            <p className={styles.leftSub}>
              Upload your bank statement, let AI categorize everything, and see your
              finances clearly — for yourself or as a couple.
            </p>

            <ul className={styles.leftFeatures}>
              {[
                process.env.NEXT_PUBLIC_ENABLE_PDF_UPLOAD === "true"
                  ? "Parses PDF & CSV statements instantly"
                  : "Parses CSV statements instantly",
                "AI categorizes every transaction",
                "Month-over-month trends & KPIs",
                "Couples mode with side-by-side view",
              ].map((f) => (
                <li key={f}>
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                    <path d="M2.5 7l3 3 6-6" stroke="#34d399" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                  {f}
                </li>
              ))}
            </ul>
          </div>

          {/* mini card preview */}
          <div className={styles.leftCard} aria-hidden="true">
            <div className={styles.lcRow}>
              <div className={styles.lcDot} style={{ background: "#059669" }} />
              <span>Groceries</span>
              <strong>$984</strong>
            </div>
            <div className={styles.lcRow}>
              <div className={styles.lcDot} style={{ background: "#4f46e5" }} />
              <span>Rent</span>
              <strong>$1,800</strong>
            </div>
            <div className={styles.lcRow}>
              <div className={styles.lcDot} style={{ background: "#f59e0b" }} />
              <span>Dining</span>
              <strong>$342</strong>
            </div>
            <div className={styles.lcMeta}>
              <div className={styles.lcDone}>
                <svg width="11" height="11" viewBox="0 0 11 11" fill="none">
                  <path d="M1.5 5.5l3 3 5-5" stroke="#059669" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
                AI categorized
              </div>
              <span>47 transactions</span>
            </div>
          </div>
        </div>
      </div>

      {/* Right — form (and mobile-only header/slogans) */}
      <div className={styles.right}>
        <div className={styles.mobileHero}>
          <div className={styles.mobileTopRow}>
            <Link href="/" className={styles.mobileBrandLink} aria-label="Go to home">
              <div className={styles.mobileLogo}>
                <svg width="22" height="22" viewBox="0 0 20 20" fill="none">
                  <path d="M2 15L6 8L10 11L14 5L18 10" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>
              <div className={styles.mobileBrand}>Track<em>-MyMoney</em></div>
            </Link>
            <div className={styles.mobileThanks}>Thanks for choosing us.</div>
          </div>
          <h2 className={styles.mobileHeadline}>
            Build the <span>money habit</span> that changes everything.
          </h2>
          <div className={styles.mobileSlogans}>
            <div className={styles.mobileSloganRow}>
              <span className={styles.mobileSloganEmoji}>💡</span>
              <div>
                <strong>Awareness beats willpower.</strong>
                <p>You can&apos;t manage what you can&apos;t see — we show every dollar, rupee, or euro clearly.</p>
              </div>
            </div>
            <div className={styles.mobileSloganRow}>
              <span className={styles.mobileSloganEmoji}>🌱</span>
              <div>
                <strong>Pay yourself first, always.</strong>
                <p>Set aside for future-you before anything else — small, automatic, compounding.</p>
              </div>
            </div>
            <div className={styles.mobileSloganRow}>
              <span className={styles.mobileSloganEmoji}>🧭</span>
              <div>
                <strong>A budget is a plan for freedom.</strong>
                <p>Needs, wants, savings — the 60/20/20 split keeps your money honest.</p>
              </div>
            </div>
            <div className={styles.mobileSloganRow}>
              <span className={styles.mobileSloganEmoji}>🛡️</span>
              <div>
                <strong>Insure the life you&apos;ve built.</strong>
                <p>Emergency fund, term cover, health — the three walls that stop one bad month from undoing a decade.</p>
              </div>
            </div>
          </div>
        </div>

        <div className={styles.card}>
          <div className={styles.cardHead}>
            <h1 className={styles.title}>Login to your account</h1>
            <p className={styles.subtitle}>
              Enter your email and we&apos;ll send a 10-character verification code — no password required.
            </p>
          </div>
          <LoginForm />
          <p className={styles.foot}>
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
              <path d="M6 1.5L2 3v4c0 2.5 1.8 4.8 4 5.4C8.2 11.8 10 9.5 10 7V3L6 1.5z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/>
            </svg>
            Secured by one-time verification code
          </p>
        </div>

        <div className={styles.mobileClose}>
          Track-MyMoney · Your data stays yours.
        </div>
      </div>
    </div>
  );
}
