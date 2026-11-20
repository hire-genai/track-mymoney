"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useLocaleCurrency } from "@/components/landing/useLocaleCurrency";
import type { CountrySection } from "@/lib/bank-guides";
import styles from "./banks.module.css";

export default function BanksClient({ countries }: { countries: CountrySection[] }) {
  const locale = useLocaleCurrency();
  const [countryCode, setCountryCode] = useState<string>(countries[0]?.code ?? "US");
  const [openBank, setOpenBank] = useState<string | null>(null);

  // On mount, swap to the user's detected country if we have a guide for it.
  useEffect(() => {
    const match = countries.find((c) => c.code === locale.country);
    if (match) setCountryCode(match.code);
  }, [locale.country, countries]);

  const country = useMemo(
    () => countries.find((c) => c.code === countryCode) ?? countries[0],
    [countries, countryCode],
  );

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <Link href="/" className={styles.back} aria-label="Track-MyMoney — back to home">
          <span className={styles.backLogo} aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
              <path d="M2 14 L6 6 L9 10 L13 3 L16 9" stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          <span className={styles.backBrand}>Track<strong>-MyMoney</strong></span>
        </Link>
        <h1 className={styles.title}>How to download your bank statement</h1>
        <p className={styles.sub}>
          Follow the quick steps for your bank. Then upload the file in Track-MyMoney and we&apos;ll do the rest.
        </p>

        <div className={styles.countryRow} role="tablist" aria-label="Country">
          {countries.map((c) => (
            <button
              key={c.code}
              type="button"
              role="tab"
              aria-selected={c.code === countryCode}
              className={`${styles.countryBtn} ${c.code === countryCode ? styles.countryBtnActive : ""}`}
              onClick={() => { setCountryCode(c.code); setOpenBank(null); }}
            >
              <span className={styles.flag} aria-hidden="true">{c.flag}</span>
              {c.label}
            </button>
          ))}
        </div>
      </header>

      <section className={styles.banks}>
        {country.banks.map((b) => {
          const open = openBank === b.id;
          return (
            <article key={b.id} className={`${styles.bank} ${open ? styles.bankOpen : ""}`}>
              <button
                type="button"
                className={styles.bankHead}
                onClick={() => setOpenBank(open ? null : b.id)}
                aria-expanded={open}
              >
                <span className={styles.bankName}>{b.name}</span>
                <span className={styles.bankFmt}>{b.format}</span>
                <span className={styles.chev} aria-hidden="true">{open ? "▴" : "▾"}</span>
              </button>
              {open && (
                <div className={styles.bankBody}>
                  {b.note && <div className={styles.note}>ⓘ {b.note}</div>}
                  <ol className={styles.steps}>
                    {b.steps.map((s, i) => (
                      <li key={i}>
                        <span className={styles.stepN}>{i + 1}</span>
                        <div>
                          <div className={styles.stepTitle}>{s.title}</div>
                          <div className={styles.stepBody}>{s.body}</div>
                        </div>
                      </li>
                    ))}
                  </ol>
                  <div className={styles.cta}>
                    <Link href="/dashboard/import" className={styles.ctaBtn}>
                      Done — upload it now →
                    </Link>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </section>

      <footer className={styles.foot}>
        Don&apos;t see your bank? Download whatever your bank offers as a <b>PDF or CSV</b> — our parser works with most formats.
        For help, email <a href="mailto:hello@track-mymoney.com">hello@track-mymoney.com</a>.
      </footer>
    </div>
  );
}
