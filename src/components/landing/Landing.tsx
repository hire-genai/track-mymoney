"use client";

import Link from "next/link";
import { useState, useEffect, useRef, useCallback } from "react";
import styles from "./landing.module.css";
import { useLocaleCurrency } from "./useLocaleCurrency";
import {
  IconArrowRight,
  IconSparkles,
  IconShield,
  IconUsers,
  IconTarget,
  IconTrendingUp,
  IconLock,
  IconZap,
  IconCheck,
  IconUpload,
  IconChart,
  IconFile,
} from "./icons";
import InstallButton from "@/components/pwa/InstallButton";

/* ─── Reveal-on-scroll (ENHANCEMENT only — content is visible by default) ─── */
function useReveal() {
  const [visible, setVisible] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Mark visible immediately if already in view at mount, so first-paint content never stays hidden.
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight) {
      setVisible(true);
      return;
    }
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          obs.disconnect();
        }
      },
      { threshold: 0.1, rootMargin: "0px 0px -60px 0px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return { ref, visible };
}

/* ─── Count-up number ─── */
function Counter({ to, suffix = "", duration = 1400 }: { to: number; suffix?: string; duration?: number }) {
  const [n, setN] = useState(0);
  const { ref, visible } = useReveal();
  useEffect(() => {
    if (!visible) return;
    let start: number | null = null;
    const step = (ts: number) => {
      if (start === null) start = ts;
      const t = Math.min(1, (ts - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setN(Math.round(to * eased));
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, [visible, to, duration]);
  return (
    <span ref={ref}>
      {n.toLocaleString()}
      {suffix}
    </span>
  );
}

const DEMO_BARS = [68, 52, 81, 44, 73];
const DEMO_MONTHS = ["Jun", "Jul", "Aug", "Sep", "Oct"];

export default function Landing() {
  const [scrolled, setScrolled] = useState(false);
  const [mouse, setMouse] = useState({ x: 50, y: 50 });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const heroRef = useRef<HTMLDivElement>(null);
  const money = useLocaleCurrency();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const onHeroMouse = useCallback((e: React.MouseEvent) => {
    const el = heroRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * 100;
    const y = ((e.clientY - r.top) / r.height) * 100;
    setMouse({ x, y });
  }, []);

  // Demo numbers (unit = your local currency, formatted via Intl)
  const d = {
    total: money.format(3428),
    delta: "-8.4%",
    goalCurrent: money.format(7200),
    goalTarget: money.format(10000),
    saved: money.format(314),
    rows: [
      { label: "Groceries", amount: money.format(984), pct: 29, color: "#10b981" },
      { label: "Rent", amount: money.format(1800), pct: 52, color: "#4f46e5" },
      { label: "Dining", amount: money.format(342), pct: 10, color: "#f59e0b" },
      { label: "Transport", amount: money.format(156), pct: 5, color: "#06b6d4" },
    ],
  };

  return (
    <div className={styles.page}>
      {/* ═══ NAV ═══ */}
      <header className={`${styles.nav} ${scrolled ? styles.navScrolled : ""}`}>
        <div className={styles.navInner}>
          <Link href="/" className={styles.brand}>
            <div className={styles.brandLogo}>
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                <path d="M2 14 L6 6 L9 10 L13 3 L16 9" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
              <span className={styles.brandLogoGlow} aria-hidden="true" />
            </div>
            <span className={styles.brandName}>Track<em>-MyMoney</em></span>
          </Link>

          <nav className={`${styles.navLinks} ${mobileMenuOpen ? styles.navLinksOpen : ""}`}>
            <a href="#control" onClick={() => setMobileMenuOpen(false)}>Why now</a>
            <a href="#showcase" onClick={() => setMobileMenuOpen(false)}>Dashboards</a>
            <a href="#vault" onClick={() => setMobileMenuOpen(false)}>Vault</a>
            <a href="#how" onClick={() => setMobileMenuOpen(false)}>How</a>
            <a href="#latest" onClick={() => setMobileMenuOpen(false)}>Features</a>
            <a href="#pricing" onClick={() => setMobileMenuOpen(false)}>Pricing</a>
          </nav>

          <div className={styles.navActions}>
            <InstallButton label="App" />
            <Link href="/login" className={styles.navLogin} aria-label="Login">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                <polyline points="10 17 15 12 10 7" />
                <line x1="15" y1="12" x2="3" y2="12" />
              </svg>
              <span>Login</span>
            </Link>
            <button
              type="button"
              className={styles.navHamburger}
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              aria-label="Toggle menu"
              aria-expanded={mobileMenuOpen}
            >
              <span />
              <span />
              <span />
            </button>
          </div>
        </div>
      </header>

      {/* ═══ HERO ═══ */}
      <section
        ref={heroRef}
        className={styles.hero}
        onMouseMove={onHeroMouse}
        style={{
          ["--mx" as string]: `${mouse.x}%`,
          ["--my" as string]: `${mouse.y}%`,
        }}
      >
        <div className={styles.heroSpotlight} aria-hidden="true" />
        <div className={styles.heroGrid} aria-hidden="true" />
        <div className={styles.heroGlowEmerald} aria-hidden="true" />
        <div className={styles.heroGlowIndigo} aria-hidden="true" />

        <div className={styles.heroContent}>
          <div className={styles.heroLeft}>
            <h1 className={styles.heroTitle}>
              Know exactly where<br />
              your <span className={styles.heroGrad}>money</span> goes.
            </h1>

            <p className={styles.heroSub}>
              Life is fragile. The spreadsheet in your head isn&apos;t a plan.
              Drop a statement, snap a receipt, and turn months of noise into a
              clear, honest picture — for you, your partner, and the people you love.
            </p>

            <div className={styles.heroCtas}>
              <Link href="#pricing" className={styles.ctaHeroSignIn}>
                See plans — start free
                <IconArrowRight size={14} />
              </Link>
            </div>

          </div>

          {/* ── Hero visual ── */}
          <div className={styles.heroRight} aria-hidden="true">
            <div className={styles.heroStage}>
              <div className={`${styles.heroCard} ${styles.heroCardBack}`}>
                <div className={styles.hcMiniHead}>
                  <IconTarget size={14} />
                  <span>Vacation fund</span>
                  <strong>72%</strong>
                </div>
                <div className={styles.hcMiniBar}>
                  <div style={{ width: "72%" }} />
                </div>
                <div className={styles.hcMiniMeta}>
                  <span>{d.goalCurrent} of {d.goalTarget}</span>
                  <span>On track</span>
                </div>
              </div>

              <div className={`${styles.heroCard} ${styles.heroCardMain}`}>
                <div className={styles.hcHeader}>
                  <div className={styles.hcHeaderLeft}>
                    <div className={styles.hcAvatar}>M</div>
                    <div>
                      <div className={styles.hcName}>October 2026</div>
                      <div className={styles.hcSmall}>47 transactions</div>
                    </div>
                  </div>
                  <span className={styles.hcLive}>
                    <span className={styles.hcLiveDot} />
                    Live
                  </span>
                </div>

                <div className={styles.hcTotalRow}>
                  <div>
                    <div className={styles.hcTotalLabel}>Total spent</div>
                    <div className={styles.hcTotal}>{d.total}</div>
                  </div>
                  <div className={styles.hcDelta}>
                    <IconTrendingUp size={12} />
                    <span>{d.delta}</span>
                  </div>
                </div>

                <div className={styles.hcBars}>
                  {DEMO_BARS.map((h, i) => (
                    <div key={i} className={styles.hcBarCol}>
                      <div
                        className={`${styles.hcBar} ${i === 4 ? styles.hcBarActive : ""}`}
                        style={{ height: `${h}%` }}
                      />
                      <span>{DEMO_MONTHS[i]}</span>
                    </div>
                  ))}
                </div>

                <div className={styles.hcDivider} />

                <div className={styles.hcRows}>
                  {d.rows.map((row) => (
                    <div key={row.label} className={styles.hcRow}>
                      <div className={styles.hcRowDot} style={{ background: row.color }} />
                      <span className={styles.hcRowLabel}>{row.label}</span>
                      <div className={styles.hcRowBar}>
                        <div style={{ width: `${row.pct}%`, background: `linear-gradient(90deg, ${row.color}aa, ${row.color})` }} />
                      </div>
                      <strong>{row.amount}</strong>
                    </div>
                  ))}
                </div>
              </div>

              <div className={`${styles.floatChip} ${styles.floatChipA}`}>
                <IconSparkles size={14} />
                <div>
                  <strong>AI categorized</strong>
                  <span>47 transactions · 2.3s</span>
                </div>
              </div>

              <div className={`${styles.floatChip} ${styles.floatChipB}`}>
                <div className={styles.floatChipIcon}>
                  <IconTrendingUp size={13} />
                </div>
                <div>
                  <strong>Saved {d.saved}</strong>
                  <span>vs last month</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ═══ TAKE CONTROL — primary manifesto, moved to the top ═══ */}
      <TakeControlSection money={money} />

      {/* ═══ FINAL CTA — section 3 per product decision ═══ */}
      <FinalCta />

      {/* ═══ WHY — compact "whole story" framing ═══ */}
      <WhySection symbol={money.symbol} />

      {/* ═══ SHOWCASE — Smart Budget / Action Plan / Goals / Household ═══ */}
      <ShowcaseSection money={money.format} symbol={money.symbol} />

      {/* ═══ VAULT — Family Emergency Vault (new section) ═══ */}
      <VaultSection />

      {/* ═══ HOW — Three steps. One honest view. ═══ */}
      <HowSection symbol={money.symbol} />

      {/* ═══ WHAT'S NEW — reframed as "built from your asks" ═══ */}
      <LatestFeaturesSection symbol={money.symbol} />

      {/* ═══ PRICING ═══ */}
      <PricingSection />

      {/* ═══ FOOTER ═══ */}
      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div className={styles.footerTop}>
            <div className={styles.brand}>
              <div className={styles.brandLogo}>
                <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
                  <path d="M2 14 L6 6 L9 10 L13 3 L16 9" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>
              <span className={styles.brandName}>Track<em>-MyMoney</em></span>
            </div>
            <p className={styles.footerTag}>
              Budgeting built on your real bank statements.<br />Honest numbers, every month.
            </p>
          </div>
          <div className={styles.footerLinks}>
            <div>
              <h5>Product</h5>
              <a href="#features">Features</a>
              <a href="#showcase">Showcase</a>
              <a href="#how">How it works</a>
            </div>
            <div>
              <h5>Account</h5>
              <Link href="/login">Sign in</Link>
              <Link href="/login">Create account</Link>
              <Link href="/admin">Admin</Link>
            </div>
            <div>
              <h5>Learn</h5>
              <a href="#why">Why it matters</a>
              <a href="#how">Getting started</a>
              <Link href="/banks">Download bank statement</Link>
            </div>
          </div>
        </div>
        <div className={styles.footerBottom}>
          <span>© 2026 Track-MyMoney · Built with care</span>
          <span>Your data stays yours</span>
        </div>
      </footer>

      <Link href="/login" className={styles.floatingCta} aria-label="Start free">
        <IconSparkles size={15} />
        <span>Start free</span>
      </Link>
    </div>
  );
}

/* ──────────────────────────────────────────────────────────── */

function StatsBar() {
  return (
    <section className={styles.statsBar}>
      <div className={styles.statsInner}>
        {[
          { value: 60, suffix: "s", label: "From statement to insights", color: "#10b981" },
          { value: 47, suffix: "+", label: "Smart categories detected", color: "#4f46e5" },
          { value: 100, suffix: "%", label: "Private — your data stays yours", color: "#9333ea" },
          { value: 0, suffix: "", label: "Manual entry required", color: "#f59e0b" },
        ].map((s) => (
          <div key={s.label} className={styles.statCell}>
            <div className={styles.statValue} style={{ color: s.color }}>
              <Counter to={s.value} suffix={s.suffix} />
            </div>
            <div className={styles.statLabel}>{s.label}</div>
            <div className={styles.statGlow} style={{ background: `radial-gradient(circle, ${s.color}22, transparent 70%)` }} />
          </div>
        ))}
      </div>
    </section>
  );
}

function WhySection({ symbol }: { symbol: string }) {
  return (
    <section id="why" className={styles.whyCompact}>
      <div className={styles.whyCompactInner}>
        <div className={styles.sectionEyebrow}>Why Track-MyMoney</div>
        <h2 className={styles.whyCompactTitle}>
          Your bank shows <span className={styles.titleItalic}>transactions</span>.{" "}
          We show you the <span className={styles.heroGrad}>whole story</span>.
        </h2>
        <p className={styles.whyCompactBody}>
          Money slips through small purchases, forgotten subscriptions, and &ldquo;just this once&rdquo;
          dinners. You feel it — you can&apos;t name it. We turn a raw bank statement into a clear,
          categorized picture in under a minute so you stop guessing and start deciding.
        </p>
        <SeePricingCta symbol={symbol} />
      </div>
    </section>
  );
}

function VaultSection() {
  return (
    <section id="vault" className={styles.vaultSection}>
      <div className={styles.vaultInner}>
        <div className={styles.vaultBadge}>🔐 Family Emergency Vault</div>
        <div className={styles.sectionEyebrow}>Before you need it</div>

        <h2 className={styles.vaultTitle}>One place. Everything your family needs in a crisis.</h2>

        <p className={styles.vaultSub}>
          Most families discover what's missing only after the worst has happened. Life insurance,
          investment logins, the will, the lawyer's number — all scattered. We change that.
        </p>

        <p className={styles.vaultUrgency}>Secure it before you need it.</p>

        <div className={styles.vaultGrid}>
          {[
            { icon: "💰", t: "Assets", s: "Life insurance, mutual funds, gold, bank accounts, property, money given — with current value" },
            { icon: "📉", t: "Liabilities", s: "Loans — home, car, personal, credit card — with outstanding balance" },
            { icon: "📂", t: "Documents", s: "Education, marriage, birth, passport — organised per family member" },
            { icon: "🔐", t: "Access", s: "Will, POA, digital logins, 2FA, recovery codes" },
            { icon: "☎️", t: "Contacts", s: "Spouse, lawyer, CA — in the order to call" },
            { icon: "📊", t: "Net Worth", s: "Live Assets − Liabilities snapshot at the top" },
          ].map((it) => (
            <div key={it.t} className={styles.vaultItem}>
              <div className={styles.vaultItemIcon}>{it.icon}</div>
              <div className={styles.vaultItemTitle}>{it.t}</div>
              <div className={styles.vaultItemDesc}>{it.s}</div>
            </div>
          ))}
        </div>

        <div className={styles.vaultFootNote}>
          <strong>Share with your partner on consent.</strong> Access in seconds from any device.
        </div>

        <div className={styles.vaultCta}>
          <Link href="/login" className={`${styles.ctaHeroSignIn} ${styles.vaultCtaBtn}`}>
            Start your vault — it's free
            <IconArrowRight size={14} />
          </Link>
        </div>
      </div>
    </section>
  );
}

function ShowcaseSection({ money, symbol }: { money: (n: number) => string; symbol: string }) {
  // Values mirror the real in-app screens so new visitors see a faithful preview.
  return (
    <section id="showcase" className={styles.showcase}>
      <div className={styles.showcaseInner}>
        <div className={styles.showcaseHead}>
          <div className={styles.sectionEyebrow}>What you&apos;ll see</div>
          <h2 className={styles.sectionTitle}>Four tabs. One honest<br />picture of your money.</h2>
          <p className={styles.showcaseLead}>
            From today&apos;s spend to your six-month plan, from solo goals to a shared
            household view — every number comes from your own statements.
          </p>
        </div>

        <div className={styles.showcaseGrid}>
          {/* ───────── Asset Details — Family Emergency Vault (MOVED TO FIRST) ───────── */}
          <div className={`${styles.showcaseCard} ${styles.showcaseWide}`}>
            <div className={styles.scHeadRow}>
              <div className={styles.scBadge} style={{ background: "#fef3c7", color: "#92400e" }}>⚡ Do this first</div>
              <div className={styles.scMonthChip}>Family Emergency Vault</div>
            </div>
            <div className={styles.scTitle}>Take control of your life — a MUST-have step for every family.</div>
            <div className={styles.scSub}>
              Assets, liabilities, documents, every access and emergency contact — organised so you and your partner
              can act in minutes when it matters most. Be prepared for any unforeseen circumstance.
            </div>

            <p style={{ fontSize: "0.82rem", color: "#ef4444", fontWeight: 600, margin: "8px 0 0" }}>
              Most families only realise what's missing when it's too late.
            </p>

            <ul style={{ listStyle: "none", padding: 0, margin: "14px 0 0", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
              {[
                { icon: "💰", t: "Assets", s: "Life insurance, mutual funds, gold, bank accounts, property, money given — with current value" },
                { icon: "📉", t: "Liabilities", s: "Loans — home, car, personal, credit card — with outstanding balance" },
                { icon: "📂", t: "Documents", s: "Education, marriage, birth, passport — organised per family member" },
                { icon: "🔐", t: "Access", s: "Will, POA, digital logins, 2FA, recovery codes" },
                { icon: "☎️", t: "Contacts", s: "Spouse, lawyer, CA — in the order to call" },
                { icon: "📊", t: "Net Worth", s: "Live Assets − Liabilities snapshot at the top" },
              ].map((it) => (
                <li key={it.t} style={{ background: "var(--bg)", border: "1px solid var(--border)", borderRadius: 12, padding: "10px 12px" }}>
                  <div style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--fg)" }}>
                    <span aria-hidden style={{ marginRight: 6 }}>{it.icon}</span>{it.t}
                  </div>
                  <div style={{ fontSize: "0.74rem", color: "var(--fg-muted)", marginTop: 2 }}>{it.s}</div>
                </li>
              ))}
            </ul>

            <div style={{ marginTop: 12, padding: "10px 12px", background: "var(--bg-subtle)", border: "1px dashed var(--border)", borderRadius: 10, fontSize: "0.78rem", color: "var(--fg-muted)", lineHeight: 1.55 }}>
              <strong style={{ color: "var(--fg)" }}>Prepared for anything.</strong> Share with your partner on consent.
              Let Gemini pre-fill the vault from your documents. One tap away from everything — insurance to passports to loans.
            </div>
          </div>

          {/* ───────── Smart Budget ───────── */}
          <div className={`${styles.showcaseCard} ${styles.showcaseWide}`}>
            <div className={styles.scHeadRow}>
              <div className={styles.scBadge}>Smart Budget</div>
              <div className={styles.scMonthChip}>Oct 2026</div>
            </div>
            <div className={styles.scTitle}>Save first. Cover essentials. Enjoy the rest.</div>
            <div className={styles.scSub}>Every transaction lands in Income, Savings, Needs or Wants — with a live chip vs target.</div>

            <div className={styles.scBudgetCols}>
              {[
                { name: "Income",  pct: null,  amount: money(15311), target: null,         status: "received", color: "#475569", chip: "RECEIVED" },
                { name: "Savings", pct: "20%", amount: money(1000),  target: money(3062),  status: "under",    color: "#059669", chip: `UNDER ${money(2062)}` },
                { name: "Needs",   pct: "60%", amount: money(10164), target: money(9186),  status: "over",     color: "#0284c7", chip: `OVER ${money(978)}` },
                { name: "Wants",   pct: "20%", amount: money(4.4),   target: money(3062),  status: "under",    color: "#d97706", chip: `UNDER ${money(3058)}` },
              ].map((c) => (
                <div key={c.name} className={styles.scBudgetCol} style={{ ["--sc-accent" as string]: c.color }}>
                  <div className={styles.scBudgetTop}>
                    <span className={styles.scBudgetName}>{c.name}</span>
                    {c.pct && <span className={styles.scBudgetPct}>{c.pct}</span>}
                  </div>
                  <div className={styles.scBudgetAmt}>{c.amount}</div>
                  <div className={styles.scBudgetMeta}>
                    {c.target ? <>Target <b>{c.target}</b></> : <>2 rows</>}
                  </div>
                  <span className={`${styles.scBudgetChip} ${styles[`scChip_${c.status}`]}`}>{c.chip}</span>
                </div>
              ))}
            </div>
          </div>

          {/* ───────── Action Plan ───────── */}
          <div className={styles.showcaseCard}>
            <div className={styles.scHeadRow}>
              <div className={styles.scBadge} style={{ background: "#ecfccb", color: "#365314" }}>Action Plan</div>
              <div className={styles.scMonthChip}>Nov 2026 → Apr 2027</div>
            </div>
            <div className={styles.scTitle}>Plan the next 6 months</div>
            <div className={styles.scSub}>Slide Needs &amp; Wants — Savings live-updates. Lock it to Monthly View.</div>

            <div className={styles.scPlanBaseline}>
              <div className={styles.scPlanLbl}>6-month baseline · May → Oct 2026</div>
              <div className={styles.scPlanBaselineGrid}>
                <div><span>Avg Income</span><strong>{money(15311)}<em>/mo</em></strong></div>
                <div><span>Avg Savings</span><strong>{money(1000)}<em>/mo</em></strong><small>7% rate · target 20%</small></div>
                <div><span>Avg Needs</span><strong>{money(10164)}<em>/mo</em></strong></div>
                <div><span>Avg Wants</span><strong>{money(4.4)}<em>/mo</em></strong></div>
              </div>
            </div>

            <div className={styles.scPlanSliders}>
              {[
                { name: "Groceries", was: money(1428), now: money(571), pct: 60, color: "#059669" },
                { name: "Loan payments", was: money(329.75), now: money(131.9), pct: 60, color: "#059669" },
                { name: "Eating out", was: money(0.73), now: money(0.29), pct: 60, color: "#059669" },
              ].map((s) => (
                <div key={s.name} className={styles.scPlanSlider}>
                  <div className={styles.scPlanSliderHead}>
                    <span>{s.name}</span>
                    <span className={styles.scPlanWas}>{s.was}</span>
                    <strong style={{ color: s.color }}>{s.now}</strong>
                  </div>
                  <div className={styles.scPlanTrack}>
                    <div className={styles.scPlanFill} style={{ width: `${s.pct}%`, background: s.color }} />
                    <div className={styles.scPlanThumb} style={{ left: `${s.pct}%`, background: s.color }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* ───────── Goals ───────── */}
          <div className={styles.showcaseCard}>
            <div className={styles.scHeadRow}>
              <div className={styles.scBadge} style={{ background: "#dbeafe", color: "#1e40af" }}>Goals</div>
              <div className={styles.scMonthChip}>Target Apr 2027</div>
            </div>
            <div className={styles.scTitle}>Your savings goals</div>
            <div className={styles.scSub}>Each goal auto-tracks against your Savings bucket, nudges every month.</div>

            <div className={styles.scGoalCard}>
              <div className={styles.scGoalBadge}>
                <svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M3 2v8l3-2 3 2V2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg>
                IN PROGRESS
              </div>
              <div className={styles.scGoalName}>Spending-plan savings (1055/mo · 6 mo)</div>
              <div className={styles.scGoalAmt}>{money(0)} <span>of {money(6330)}</span></div>
              <div className={styles.scGoalBar}>
                <div style={{ width: "0%", background: "#059669" }} />
              </div>
              <div className={styles.scGoalMeta}>
                <span>0% funded</span>
                <span>{money(6330)} to go</span>
              </div>
            </div>

            <div className={styles.scGoalTips}>
              <div className={styles.scGoalTip}><strong>FD</strong><span>Lock a lump sum</span></div>
              <div className={styles.scGoalTip}><strong>RD</strong><span>Auto-debit monthly</span></div>
              <div className={styles.scGoalTip}><strong>Auto-sweep</strong><span>Idle cash works</span></div>
            </div>
          </div>

          {/* ───────── Household ───────── */}
          <div className={`${styles.showcaseCard} ${styles.showcaseWide}`}>
            <div className={styles.scHeadRow}>
              <div className={styles.scBadge} style={{ background: "#fef3c7", color: "#b45309" }}>Household</div>
              <div className={styles.scMonthChip}>You vs Sandeep · Oct 2026</div>
            </div>
            <div className={styles.scTitle}>Compare month-by-month without sharing transactions</div>
            <div className={styles.scSub}>Only monthly bucket totals are shared — merchants and lines stay private on both sides.</div>

            <div className={styles.scHhGrid}>
              {[
                { name: "Income",  mine: 15311,  theirs: 15311, delta: "− same",         tone: "income"  },
                { name: "Savings", mine: 0,      theirs: 1000,  delta: `Partner +${money(1000)}`, tone: "savings" },
                { name: "Needs",   mine: 11098,  theirs: 10164, delta: `You +${money(934)}`,     tone: "needs"   },
                { name: "Wants",   mine: 71.05,  theirs: 4.00,  delta: `You +${money(67)}`,      tone: "wants"   },
              ].map((t) => {
                const max = Math.max(1, t.mine, t.theirs);
                return (
                  <div key={t.name} className={`${styles.scHhTile} ${styles[`scHh_${t.tone}`]}`}>
                    <div className={styles.scHhHead}>
                      <span className={styles.scHhName}>{t.name}</span>
                      <span className={styles.scHhDelta}>{t.delta}</span>
                    </div>
                    <div className={styles.scHhRow}>
                      <span>You</span><strong>{money(t.mine)}</strong>
                    </div>
                    <div className={styles.scHhTrack}><div className={styles.scHhBarMine} style={{ width: `${(t.mine / max) * 100}%` }} /></div>
                    <div className={styles.scHhRow}>
                      <span>Sandeep</span><strong>{money(t.theirs)}</strong>
                    </div>
                    <div className={styles.scHhTrack}><div className={styles.scHhBarTheirs} style={{ width: `${(t.theirs / max) * 100}%` }} /></div>
                  </div>
                );
              })}
            </div>

            <div className={styles.scCoupleFoot}>
              <div><span>Joint income</span><strong>{money(30622)}</strong></div>
              <div><span>Household savings rate</span><strong>3%</strong></div>
              <div><span>Months available</span><strong>2</strong></div>
            </div>
          </div>

        </div>

        <SeePricingCta symbol={symbol} />
      </div>
    </section>
  );
}

function HowSection({ symbol }: { symbol: string }) {
  return (
    <section id="how" className={styles.howModern}>
      <div className={styles.howModernBg} aria-hidden="true">
        <div className={styles.howOrbA} />
        <div className={styles.howOrbB} />
      </div>
      <div className={styles.howModernInner}>
        <div className={styles.sectionEyebrow} style={{ textAlign: "center" }}>How it works</div>
        <h2 className={styles.howModernTitle}>
          From statement to clarity — <span className={styles.howModernGrad}>in 60 seconds.</span>
        </h2>
        <p className={styles.howModernSub}>
          No bank linking. No manual entry. Three steps, zero spreadsheets.
        </p>

        <div className={styles.howModernTimeline}>
          <Link href="/banks" className={styles.howPreStep}>
            <div className={styles.howPreStepIcon} aria-hidden="true">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3v12m0 0l-4-4m4 4l4-4" />
                <path d="M4 17v2a2 2 0 002 2h12a2 2 0 002-2v-2" />
              </svg>
            </div>
            <div className={styles.howPreStepText}>
              <div className={styles.howPreStepTag}>First — grab your statement</div>
              <div className={styles.howPreStepTitle}>Download bank statement</div>
              <div className={styles.howPreStepBody}>
                Step-by-step guides for HDFC, DBS, Chase, Barclays and more. We route you to your country automatically.
              </div>
            </div>
            <span className={styles.howPreStepArrow} aria-hidden="true">→</span>
          </Link>
          <HowStep
            n="01"
            tag="Upload"
            tagColor="#10b981"
            title="Drop your statement"
            body={process.env.NEXT_PUBLIC_ENABLE_PDF_UPLOAD === "true"
              ? "PDF or CSV from 50+ banks, or snap a receipt directly from your phone. We parse it on your device — your data never leaves."
              : "CSV statement from 50+ banks, or snap a receipt directly from your phone. We parse it on your device — your data never leaves."}
            bullets={process.env.NEXT_PUBLIC_ENABLE_PDF_UPLOAD === "true"
              ? ["Drag-and-drop PDF or CSV", "Snap receipts from your phone camera", "50+ banks supported", "Duplicates auto-detected"]
              : ["Drag-and-drop CSV", "Snap receipts from your phone camera", "50+ banks supported", "Duplicates auto-detected"]}
            visual={<UploadVisual />}
            reverse={false}
          />
          <HowStep
            n="02"
            tag="AI categorize"
            tagColor="#4f46e5"
            title="Every transaction labelled, automatically"
            body="Our AI reads merchant names and tags each line into Needs, Wants, Savings. One-click fixes anything it missed."
            bullets={["Groceries, rent, dining, EMI — all tagged", "Learns your overrides", "Works across currencies"]}
            visual={<CategorizeVisual />}
            reverse={true}
          />
          <HowStep
            n="03"
            tag="Plan & act"
            tagColor="#9333ea"
            title="See the plan, hit the goal"
            body="Compare months, split 20/60/20, and funnel surplus straight into savings goals you&apos;ve set."
            bullets={["Month-over-month trends", "Household / couples mode", "Goal progress + nudges"]}
            visual={<PlanVisual symbol={symbol} />}
            reverse={false}
          />
        </div>

        <SeePricingCta symbol={symbol} />
      </div>
    </section>
  );
}

function HowStep({
  n,
  tag,
  tagColor,
  title,
  body,
  bullets,
  visual,
  reverse,
}: {
  n: string;
  tag: string;
  tagColor: string;
  title: string;
  body: string;
  bullets: string[];
  visual: React.ReactNode;
  reverse: boolean;
}) {
  const { ref, visible } = useReveal();
  return (
    <div
      ref={ref}
      className={`${styles.howStepRow} ${reverse ? styles.howStepRowReverse : ""} ${visible ? styles.howStepVisible : ""}`}
      style={{ ["--step-c" as string]: tagColor }}
    >
      <div className={styles.howStepText}>
        <div className={styles.howStepTag} style={{ background: `${tagColor}15`, color: tagColor }}>
          <span className={styles.howStepNum}>{n}</span>
          {tag}
        </div>
        <h3 className={styles.howStepTitle}>{title}</h3>
        <p className={styles.howStepBody}>{body}</p>
        <ul className={styles.howStepBullets}>
          {bullets.map((b) => (
            <li key={b}>
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <path d="M2.5 7l3 3 6-6" stroke={tagColor} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {b}
            </li>
          ))}
        </ul>
      </div>
      <div className={styles.howStepVisual}>{visual}</div>
    </div>
  );
}

function UploadVisual() {
  return (
    <div className={styles.visualFrame}>
      <div className={styles.visualHead}>
        <span className={styles.visualDot} style={{ background: "#ef4444" }} />
        <span className={styles.visualDot} style={{ background: "#f59e0b" }} />
        <span className={styles.visualDot} style={{ background: "#10b981" }} />
        <span className={styles.visualTitle}>Upload statement</span>
      </div>
      <div className={styles.uploadDrop}>
        <div className={styles.uploadIcon}>
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3v12m0 0l-4-4m4 4l4-4M5 21h14" />
          </svg>
        </div>
        <div className={styles.uploadTitle}>{process.env.NEXT_PUBLIC_ENABLE_PDF_UPLOAD === "true" ? "Drop PDF or CSV here" : "Drop a CSV here"}</div>
        <div className={styles.uploadSub}>or click to browse — HDFC, ICICI, Chase, DBS…</div>
        <div className={styles.uploadFiles}>
          <div className={styles.uploadFile}>
            <span>📄</span>
            <div>
              <div className={styles.uploadFileName}>HDFC_Oct_2026.pdf</div>
              <div className={styles.uploadFileMeta}>218 KB · 47 transactions</div>
            </div>
            <span className={styles.uploadFileOk}>✓</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function CategorizeVisual() {
  const money = useLocaleCurrency();
  const rows = [
    { merchant: "WHOLE FOODS", cat: "Groceries & market", color: "#10b981", amt: `-${money.format(184)}` },
    { merchant: "UBER TRIP", cat: "Transport / fuel",     color: "#4f46e5", amt: `-${money.format(31)}` },
    { merchant: "NETFLIX",   cat: "Subscriptions & apps", color: "#f59e0b", amt: `-${money.format(15)}` },
    { merchant: "PAYROLL",   cat: "Net monthly income",   color: "#059669", amt: `+${money.format(8500)}` },
    { merchant: "INDEX FUND", cat: "Investments",         color: "#9333ea", amt: `-${money.format(1000)}` },
  ];
  return (
    <div className={styles.visualFrame}>
      <div className={styles.visualHead}>
        <span className={styles.visualDot} style={{ background: "#ef4444" }} />
        <span className={styles.visualDot} style={{ background: "#f59e0b" }} />
        <span className={styles.visualDot} style={{ background: "#10b981" }} />
        <span className={styles.visualTitle}>AI categorizing · 47 rows</span>
      </div>
      <div className={styles.catList}>
        {rows.map((r) => (
          <div key={r.merchant} className={styles.catRow}>
            <div className={styles.catMerchant}>{r.merchant}</div>
            <div className={styles.catTag} style={{ background: `${r.color}15`, color: r.color }}>
              {r.cat}
            </div>
            <div className={`${styles.catAmt} ${r.amt.startsWith("+") ? styles.catAmtPos : ""}`}>{r.amt}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function PlanVisual({ symbol }: { symbol: string }) {
  return (
    <div className={styles.visualFrame}>
      <div className={styles.visualHead}>
        <span className={styles.visualDot} style={{ background: "#ef4444" }} />
        <span className={styles.visualDot} style={{ background: "#f59e0b" }} />
        <span className={styles.visualDot} style={{ background: "#10b981" }} />
        <span className={styles.visualTitle}>Smart Budget · 20/60/20</span>
      </div>
      <div className={styles.planGrid}>
        {[
          { label: "Savings", pct: "20%", amt: `${symbol}17k`, color: "#10b981", filled: 85 },
          { label: "Needs", pct: "60%", amt: `${symbol}51k`, color: "#4f46e5", filled: 68 },
          { label: "Wants", pct: "20%", amt: `${symbol}17k`, color: "#f59e0b", filled: 92 },
        ].map((b) => (
          <div key={b.label} className={styles.planBucket}>
            <div className={styles.planBucketHead}>
              <strong>{b.label}</strong>
              <span>{b.pct}</span>
            </div>
            <div className={styles.planBucketAmt}>{b.amt}</div>
            <div className={styles.planBucketBar}>
              <span style={{ width: `${b.filled}%`, background: b.color }} />
            </div>
          </div>
        ))}
      </div>
      <div className={styles.planGoal}>
        <div className={styles.planGoalLabel}>
          <span>🎯</span> Emergency fund
        </div>
        <div className={styles.planGoalBar}>
          <span style={{ width: "72%" }} />
        </div>
        <div className={styles.planGoalMeta}>
          <span>{symbol}36,000 of {symbol}50,000</span>
          <strong>72%</strong>
        </div>
      </div>
    </div>
  );
}

function FinalCta() {
  return (
    <section className={styles.cta}>
      <div className={styles.ctaBg} aria-hidden="true">
        <div className={styles.ctaOrb1} />
        <div className={styles.ctaOrb2} />
        <div className={styles.ctaOrb3} />
        <div className={styles.ctaGrid} />
      </div>
      <div className={styles.ctaInner}>
        <div className={styles.ctaBadge}>
          <IconSparkles size={13} />
          Start today — free forever
        </div>
        <h2 className={styles.ctaTitle}>
          Your future self will thank you<br />
          for starting right now.
        </h2>
        <p className={styles.ctaSub}>
          Every month you wait is another month of blind spending.
          Take 60 seconds — see the real picture.
        </p>

        <div className={styles.ctaButtons}>
          <a href="#pricing" className={styles.ctaPrimaryDark}>
            Pick your plan — start free
            <IconArrowRight size={14} />
          </a>
        </div>
        <div className={styles.ctaMicro}>
          <span><IconCheck size={13} /> No credit card</span>
          <span><IconCheck size={13} /> Delete anytime</span>
          <span><IconCheck size={13} /> Setup in 60 seconds</span>
        </div>
      </div>
    </section>
  );
}

/* ──────────────────────────────────────────────────────────── */
/*  TAKE CONTROL — manifesto: coffee cup, see-to-improve, bravery */
/* ──────────────────────────────────────────────────────────── */

function TakeControlSection({ money }: { money: { symbol: string } }) {
  return (
    <section id="control" className={styles.controlWrap}>
      <div className={styles.controlInner}>
        <div className={styles.controlEyebrow}>
          <span className={styles.controlEyebrowPulse} />
          The truth about your money
        </div>

        <h2 className={styles.controlTitle}>
          For the price of <span className={styles.controlCoffeeEmoji} aria-hidden>☕</span>{" "}
          <span className={styles.controlCoffee}>one cup of coffee</span>,
          <br />
          <span className={styles.controlHeadlineGrad}>take control of your money — and your life.</span>
        </h2>

        <div className={styles.controlGrid}>
          <div className={styles.controlCard}>
            <div className={styles.controlNum}>01</div>
            <h3>You can&apos;t improve what you can&apos;t see.</h3>
            <p>
              Your bank hands you a wall of transactions. No totals, no categories, no trend.
              If you can&apos;t <i>see</i> where your money flows, you can&apos;t decide where it goes.
              Start seeing. Start deciding.
            </p>
          </div>

          <div className={styles.controlCard}>
            <div className={styles.controlNum}>02</div>
            <h3>The truth can be uncomfortable.</h3>
            <p>
              Facing the number is the bravest thing you&apos;ll do this year.
              Not the biggest, not the hardest — the <i>bravest</i>. Once you look it in the eye,
              it stops controlling you.
            </p>
          </div>

          <div className={styles.controlCard}>
            <div className={styles.controlNum}>03</div>
            <h3>Set a goal. Watch it grow. Finish it.</h3>
            <p>
              A real goal tracker that sits with you every month, nudging you quietly.
              You&apos;ll watch the bar climb and the finish line move closer — and you&apos;ll know
              exactly which habits got you there.
            </p>
          </div>
        </div>

        <div className={styles.controlQuote}>
          <p>
            Banks won&apos;t tell you where your money goes — a financially literate customer is
            their least profitable one. Schools skip it too. Our entire life depends on this skill
            no one teaches us. It&apos;s time to teach yourself. We&apos;re here to help.
          </p>
          <div className={styles.controlQuoteFoot}>— The reason we built Track-MyMoney</div>
        </div>

        <SeePricingCta symbol={money.symbol} />
      </div>
    </section>
  );
}

/* ──────────────────────────────────────────────────────────── */
/*  LATEST FEATURES — showcases what we shipped                */
/* ──────────────────────────────────────────────────────────── */

const LATEST_FEATURES: Array<{
  icon: React.ComponentType<{ size?: number }>;
  color: string;
  tag: string;
  title: string;
  body: string;
}> = [
  {
    icon: IconUpload,
    color: "#10b981",
    tag: "SHIPPED",
    title: "Upload Statement — or update manually",
    body:
      "Drop a PDF/CSV and we extract every row with AI. Or add a cash purchase, forgotten expense, or out-of-band credit by hand in seconds. Your month stays honest either way.",
  },
  {
    icon: IconFile,
    color: "#06b6d4",
    tag: "SHIPPED",
    title: "Snap a Receipt — it enters itself",
    body:
      "Point your phone at any receipt — grocery run, dinner split, petrol. We read the merchant, amount and date and drop it straight into your month. No forgotten cash spend. No manual row.",
  },
  {
    icon: IconTrendingUp,
    color: "#4f46e5",
    tag: "SHIPPED",
    title: "Action Plan — a 6-month plan, not a wish",
    body:
      "Slide your Needs and Wants down, watch your Savings rate climb live, then lock it into real monthly targets. No spreadsheet, no yearly budget rituals.",
  },
  {
    icon: IconTarget,
    color: "#9333ea",
    tag: "SHIPPED",
    title: "Goals that remind you every month",
    body:
      "Create a goal — vacation, laptop, emergency fund — and a soft reminder appears in your Savings bucket every month until the deadline. You see it, you fund it.",
  },
  {
    icon: IconUsers,
    color: "#f59e0b",
    tag: "SHIPPED",
    title: "Invite your partner, decide together",
    body:
      "Send an email invite, your partner joins with one click, and from then on both of you log in to the same household view — see each person's income, spending by bucket, and shared goal progress on one screen. No sharing passwords, no spreadsheets passed back and forth.",
  },
];

function LatestFeaturesSection({ symbol }: { symbol: string }) {
  return (
    <section id="latest" className={styles.latestWrap}>
      <div className={styles.latestInner}>
        <div className={styles.sectionEyebrow}>Born from your asks</div>
        <h2 className={styles.latestTitle}>
          You asked. <span className={styles.heroGrad}>We built.</span>
        </h2>
        <p className={styles.latestLead}>
          These are not &ldquo;new app&rdquo; features. Each one came from the overwhelming
          ask of real people — hundreds of survey responses from around the world kept
          repeating the same four pains. We listened, and we shipped.
        </p>

        <div className={styles.latestGrid}>
          {LATEST_FEATURES.map((f) => {
            const Icon = f.icon;
            return (
              <div key={f.title} className={styles.latestCard}>
                <div className={styles.latestCardTop}>
                  <div className={styles.latestCardIcon} style={{ background: `${f.color}18`, color: f.color }}>
                    <Icon size={20} />
                  </div>
                  <span className={styles.latestCardTag} style={{ background: `${f.color}18`, color: f.color }}>{f.tag}</span>
                </div>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
                <div className={styles.latestCardAccent} style={{ background: `linear-gradient(90deg, ${f.color}, transparent)` }} />
              </div>
            );
          })}
        </div>

        {/* Deep-dive explainer for Household — the feature people ask about most */}
        <div className={styles.householdExplainer}>
          <div className={styles.householdHead}>
            <div className={styles.householdBadge}><IconUsers size={16} /> How Household works</div>
            <h3 className={styles.householdTitle}>One account, two people, zero drama.</h3>
            <p className={styles.householdLead}>
              Most money fights start with <i>&ldquo;wait, who spent what?&rdquo;</i>.
              Household makes that question disappear — both partners log in to the <b>same shared view</b>,
              with each person&apos;s own bank data merged on one screen.
            </p>
          </div>

          <div className={styles.householdSteps}>
            <div className={styles.householdStep}>
              <div className={styles.householdStepNum}>1</div>
              <h4>Send a one-click invite</h4>
              <p>
                From the <b>Household</b> tab, type your partner&apos;s email. We email them a secure
                link that expires in 7 days. You never share your password.
              </p>
            </div>

            <div className={styles.householdStep}>
              <div className={styles.householdStepNum}>2</div>
              <h4>Partner joins with one click</h4>
              <p>
                They click the link, sign in (new account or existing), and the two accounts
                are linked as Person A and Person B. Each of you keeps your own login.
              </p>
            </div>

            <div className={styles.householdStep}>
              <div className={styles.householdStepNum}>3</div>
              <h4>Each uploads their own statements</h4>
              <p>
                Person A uploads their bank PDFs, Person B uploads theirs. Nothing is shared
                across accounts outside this app. Each person sees their own data <i>plus</i> the combined view.
              </p>
            </div>

            <div className={styles.householdStep}>
              <div className={styles.householdStepNum}>4</div>
              <h4>Plan together on the Household tab</h4>
              <p>
                Side-by-side monthly income, Needs vs Wants vs Savings per person, shared goals
                with partner split, and household-level insights. You both see the same truth
                — now you can decide what to do about it.
              </p>
            </div>
          </div>

          <div className={styles.householdPerks}>
            <div className={styles.householdPerk}>
              <IconLock size={14} /> Revoke access anytime — their view empties instantly.
            </div>
            <div className={styles.householdPerk}>
              <IconShield size={14} /> Each person&apos;s raw transactions stay private to them by default; the Household tab aggregates to totals.
            </div>
            <div className={styles.householdPerk}>
              <IconCheck size={14} /> Works on Pro Monthly and Pro Annual.
            </div>
          </div>
        </div>

        <SeePricingCta symbol={symbol} />
      </div>
    </section>
  );
}

/* ──────────────────────────────────────────────────────────── */
/*  PRICING — Free / Pro Monthly / Pro Annual                  */
/* ──────────────────────────────────────────────────────────── */

function SeePricingCta(_props: { symbol?: string } = {}) {
  return (
    <div className={styles.seePricingRow}>
      <a href="#pricing" className={styles.seePricingBtn}>
        Start free — see your first month in 60 seconds
        <IconArrowRight size={14} />
      </a>
      <span className={styles.seePricingNote}>
        For you, your partner, and the people you love. Cancel in one click.
      </span>
    </div>
  );
}

async function startCheckout(plan: "pro_monthly" | "pro_annual"): Promise<void> {
  // Pro plans go directly to Stripe Checkout (card + subscription in one page).
  // The unauthenticated path bounces through login → dashboard, where
  // DashboardApp reads `?subscribe=plan_X` and auto-starts checkout.
  try {
    const me = await fetch("/api/auth/me").then((r) => r.json()).catch(() => null);
    if (!me?.user) {
      const next = encodeURIComponent(`/dashboard?subscribe=${plan}`);
      window.location.href = `/login?next=${next}`;
      return;
    }
    const res = await fetch("/api/billing/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan }),
    });
    const data = (await res.json()) as { url?: string; error?: string; detail?: string };
    if (data.url) {
      window.location.href = data.url;
      return;
    }
    alert(`Could not start checkout: ${data.error ?? "unknown"}${data.detail ? ` — ${data.detail}` : ""}`);
  } catch (e) {
    alert(`Could not start checkout: ${(e as Error).message}`);
  }
}

function PricingSection() {
  return (
    <section id="pricing" className={styles.pricingWrap}>
      <div className={styles.pricingInner}>
        <div className={styles.sectionEyebrow}>Pricing</div>
        <h2 className={styles.pricingTitle}>
          Simple pricing. <span className={styles.heroGrad}>Life-changing value.</span>
        </h2>
        <p className={styles.pricingLead}>
          Start free. Go Pro when you&apos;re ready to put this on autopilot.
        </p>

        <div className={styles.pricingGrid}>
          {/* Free */}
          <div className={styles.priceCard}>
            <div className={styles.priceCardHead}>
              <div className={styles.priceName}>Free</div>
              <div className={styles.priceSub}>See how it works. No card needed.</div>
            </div>
            <div className={styles.priceAmount}>
              <span className={styles.priceCurr}>$</span>
              <span className={styles.priceBig}>0</span>
              <span className={styles.pricePeriod}>/forever</span>
            </div>
            <ul className={styles.priceFeatures}>
              <li><IconCheck size={14} /> Bank statement upload (CSV / PDF)</li>
              <li><IconCheck size={14} /> Smart Budget view</li>
              <li><IconCheck size={14} /> AI-powered categorization</li>
              <li><IconCheck size={14} /> Mobile + desktop access</li>
              <li><IconCheck size={14} /> Two-factor authentication</li>
              <li><IconCheck size={14} /> Delete your data anytime</li>
              <li className={styles.priceFeatureMuted}><span className={styles.priceDash}>—</span> Asset Vault, Household, Receipts, Adviser (Pro)</li>
            </ul>
            <Link href="/subscribe?plan=free" className={styles.priceCta}>
              Start free →
            </Link>
          </div>

          {/* Pro Monthly — recommended */}
          <div className={`${styles.priceCard} ${styles.priceCardFeatured}`}>
            <div className={styles.priceBadge}>MOST POPULAR</div>
            <div className={styles.priceCardHead}>
              <div className={styles.priceName}>Pro Monthly</div>
              <div className={styles.priceSub}>Enough for every bank you use.</div>
            </div>
            <div className={styles.priceAmount}>
              <span className={styles.priceCurr}>$</span>
              <span className={styles.priceBig}>5</span>
              <span className={styles.pricePeriod}>/month</span>
            </div>
            <ul className={styles.priceFeatures}>
              <li><IconCheck size={14} /> Bank statements — PDF, CSV, Excel</li>
              <li><IconCheck size={14} /> <b>Receipts</b> — snap a photo, we read it</li>
              <li><IconCheck size={14} /> Action Plan — 6-month planning</li>
              <li><IconCheck size={14} /> Unlimited Goals + monthly reminders</li>
              <li><IconCheck size={14} /> Manual transactions</li>
              <li>
                <IconCheck size={14} />
                <span>
                  <b>Household:</b> invite your partner — each of you keeps your own login,
                  sees a merged view, and chooses View / Edit access to the shared Asset Vault.
                </span>
              </li>
              <li><IconCheck size={14} /> <b>Asset Vault</b> — the file your family will thank you for</li>
              <li><IconCheck size={14} /> Multi-currency + Hide amounts</li>
              <li><IconCheck size={14} /> Two-factor authentication</li>
              <li className={styles.priceFeatureMuted}><span className={styles.priceDash}>—</span> AI Adviser (Pro Annual only)</li>
            </ul>
            <button
              type="button"
              className={`${styles.priceCta} ${styles.priceCtaFeatured}`}
              onClick={() => void startCheckout("pro_monthly")}
            >
              Go Pro — $5 / month →
            </button>
            <div className={styles.priceFinePrint}>
              Less than a coffee a week. Cancel anytime.
            </div>
          </div>

          {/* Pro Annual — launch offer */}
          <div className={`${styles.priceCard} ${styles.priceCardAnnual}`}>
            <div className={`${styles.priceBadge} ${styles.priceBadgeOffer}`}>LAUNCH OFFER · FIRST 1,000</div>
            <div className={styles.priceCardHead}>
              <div className={styles.priceName}>Pro Annual</div>
              <div className={styles.priceSub}>The full stack. Locked at launch price.</div>
            </div>
            <div className={styles.priceAmount}>
              <span className={styles.priceCurr}>$</span>
              <span className={styles.priceBig}>30</span>
              <span className={styles.pricePeriod}>/year</span>
            </div>
            <div className={styles.priceStrike}>
              <s>$60/year</s> <span className={styles.priceSave}>Save 50%</span>
            </div>
            <ul className={styles.priceFeatures}>
              <li><IconCheck size={14} /> Bank statements + Receipts</li>
              <li><IconCheck size={14} /> <b>AI Adviser</b> — chat with your money</li>
              <li><IconCheck size={14} /> Everything in Pro Monthly</li>
              <li><IconCheck size={14} /> Asset Vault — for the people you love</li>
              <li><IconCheck size={14} /> Household with partner access controls</li>
              <li><IconCheck size={14} /> Priority support</li>
              <li><IconCheck size={14} /> Grandfathered pricing — forever</li>
              <li><IconCheck size={14} /> Early access to new features</li>
            </ul>
            <button
              type="button"
              className={styles.priceCta}
              onClick={() => void startCheckout("pro_annual")}
            >
              Grab launch price →
            </button>
            <div className={styles.priceFinePrint}>
              Limited to first 1,000 users. After that, standard annual pricing applies.
            </div>
          </div>
        </div>

        <p className={styles.pricingFooter}>
          All plans include bank-grade encryption, zero ads, and no selling of your data —
          that&apos;s the whole point.
        </p>
      </div>
    </section>
  );
}
