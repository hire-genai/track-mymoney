"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { useFinance } from "@/context/FinanceContext";
import { useCurrency } from "@/context/CurrencyContext";
import { useHideAmounts } from "@/context/HideAmountsContext";
import { BUCKET_LABELS, type BucketKey } from "@/lib/finance-data";
import { buildInsights, type InsightsModel, type CategoryCut } from "@/lib/insights";
import styles from "./insights.module.css";

const BAND_CLASS: Record<string, string> = {
  excellent: styles.bandExcellent,
  good: styles.bandGood,
  fair: styles.bandFair,
  attention: styles.bandAttention,
};
const BAND_LABEL: Record<string, string> = {
  excellent: "Excellent",
  good: "Healthy",
  fair: "Room to tighten",
  attention: "Attention",
};
const BAND_RING: Record<string, string> = {
  excellent: "#10b981",
  good: "#0284c7",
  fair: "#d97706",
  attention: "#e11d48",
};
const BUCKET_FILL: Record<BucketKey, string> = {
  savings: styles.bfSavings,
  needs: styles.bfNeeds,
  wants: styles.bfWants,
};
const CHIP_CLASS: Record<"ok" | "over" | "under", string> = {
  ok: styles.chipOk,
  over: styles.chipOver,
  under: styles.chipUnder,
};

export function useInsightsForActiveMonth(): InsightsModel {
  const { activePerson, currentMonth, txns } = useFinance();
  const monthTxns = useMemo(
    () => txns[activePerson]?.[currentMonth] ?? [],
    [txns, activePerson, currentMonth],
  );
  return useMemo(() => buildInsights(currentMonth, monthTxns), [currentMonth, monthTxns]);
}

function useMoneyFormatter() {
  const currency = useCurrency();
  const { currentMonth } = useFinance();
  const { mask } = useHideAmounts();
  return (v: number) => mask(currency.format(v, currentMonth));
}

export function BucketMeters({ model }: { model: InsightsModel }) {
  const fmt = useMoneyFormatter();
  return (
    <div className={styles.bucketsRow}>
      {(["savings", "needs", "wants"] as BucketKey[]).map((key) => {
        const b = model.buckets[key];
        const meta = BUCKET_LABELS[key];
        const widthPct = b.target > 0 ? Math.min(100, (b.actual / b.target) * 100) : 0;
        return (
          <div key={key} className={styles.bucketTile}>
            <div className={styles.bucketHead}>
              <span className={styles.bucketName}>{meta.emoji} {meta.label}</span>
              <span className={styles.bucketPct}>{Math.round(b.pct * 100)}%</span>
            </div>
            <div className={styles.bucketAmt}>{fmt(b.actual)}</div>
            <div className={styles.bucketBar} aria-hidden>
              <div
                className={`${styles.bucketBarFill} ${BUCKET_FILL[key]}`}
                style={{ width: `${widthPct}%` }}
              />
            </div>
            <div className={styles.bucketTarget}>
              target <b>{fmt(b.target)}</b>
              <span className={styles.chipRow} style={{ display: "inline-flex", marginLeft: 8 }}>
                <span className={`${styles.chip} ${CHIP_CLASS[b.status]}`}>{b.status}</span>
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function HealthCheck({ model }: { model: InsightsModel }) {
  const fmt = useMoneyFormatter();
  const router = useRouter();
  const pct = Math.max(0, Math.min(100, model.health.score));
  return (
    <>
      <div className={styles.healthCard}>
        <div
          className={styles.healthRing}
          style={{
            // CSS vars consumed by conic-gradient + border.
            ['--pct' as string]: pct,
            ['--ring-c' as string]: BAND_RING[model.health.band],
          } as React.CSSProperties}
          role="img"
          aria-label={`Financial health score ${pct} out of 100`}
        >
          <span className={styles.healthScore}>{pct}</span>
        </div>
        <div className={styles.healthBody}>
          <span className={`${styles.healthBand} ${BAND_CLASS[model.health.band]}`}>
            {BAND_LABEL[model.health.band]}
          </span>
          <p className={styles.healthHeadline}>{model.health.headline}</p>
          <div className={styles.healthMeta}>
            <span>Income <b>{fmt(model.income)}</b></span>
            <span>Savings rate <b>{Math.round(model.health.savingsRate * 100)}%</b> / target <b>{Math.round(model.health.savingsTargetRate * 100)}%</b></span>
            <span>Spend <b>{fmt(model.totalSpend)}</b></span>
          </div>
        </div>
      </div>

      {model.health.actions.length > 0 && (
        <div className={styles.actions}>
          <h3 className={styles.actionsTitle}>Suggested actions</h3>
          {model.health.actions.map((a) => {
            const bulletClass = a.bucket === "needs" ? styles.actionBulletNeeds
              : a.bucket === "wants" ? styles.actionBulletWants
              : styles.actionBulletGoal;
            const bulletText = a.bucket === "needs" ? "N" : a.bucket === "wants" ? "W" : "G";
            return (
              <div key={a.id} className={styles.actionRow}>
                <span className={`${styles.actionBullet} ${bulletClass}`} aria-hidden>{bulletText}</span>
                <span>{a.text}</span>
                {a.bucket === "savings-goal" ? (
                  <button type="button" className={styles.actionGoalCta} onClick={() => router.push("/dashboard?tab=goals")}>
                    Open Goals →
                  </button>
                ) : a.impact > 0 ? (
                  <span className={styles.actionImpact} title="Estimated monthly impact">~{fmt(a.impact)}</span>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

function CutList({ cuts, bucket, fmt, statusClass, total }: {
  cuts: CategoryCut[];
  bucket: "needs" | "wants";
  fmt: (v: number) => string;
  statusClass: string;
  total: number;
}) {
  const fill = bucket === "needs" ? styles.cutBarFillNeeds : styles.cutBarFillWants;
  if (cuts.length === 0) {
    return <div className={styles.cutEmpty}>No transactions landed in this bucket this month — upload a statement or re-tag items in Monthly View.</div>;
  }
  return (
    <div className={styles.cutList}>
      {cuts.map((c) => (
        <div key={c.sub} className={styles.cutItem}>
          <div className={styles.cutItemHead}>
            <span className={styles.cutItemLabel}>{c.sub}</span>
            <span className={styles.cutItemAmt}>{fmt(c.amount)}</span>
          </div>
          <div className={styles.cutBarTrack} aria-hidden>
            <div className={fill} style={{ width: `${Math.round(c.share * 100)}%` }} />
          </div>
          <div className={styles.cutMeta}>
            {Math.round(c.share * 100)}% of bucket · {c.count} tx
            {c.share >= 0.35 && <span className={statusClass}> · top candidate to trim</span>}
          </div>
        </div>
      ))}
      {total > 0 && (
        <div className={styles.cutMeta} style={{ marginTop: 4 }}>
          Shares are of the <b>{bucket}</b> bucket total ({fmt(total)}).
        </div>
      )}
    </div>
  );
}

export function CutsPair({ model }: { model: InsightsModel }) {
  const fmt = useMoneyFormatter();
  const needs = model.buckets.needs;
  const wants = model.buckets.wants;
  const needsStatus = needs.status === "over" ? styles.cutStatusOver : needs.status === "under" ? styles.cutStatusUnder : styles.cutStatusOk;
  const wantsStatus = wants.status === "over" ? styles.cutStatusOver : wants.status === "under" ? styles.cutStatusUnder : styles.cutStatusOk;
  return (
    <div className={styles.cutsGrid}>
      <div className={styles.cutCard}>
        <div className={styles.cutHead}>
          <h3 className={styles.cutTitle}>Total Monthly Fixed Cut</h3>
          <span className={styles.cutTotal}>{fmt(needs.actual)}</span>
        </div>
        <p className={styles.cutSub}>
          Real items under your Needs bucket (target {fmt(needs.target)}). <span className={needsStatus}>{needs.status === "over" ? "Over target" : needs.status === "under" ? "Under target" : "In band"}.</span>
        </p>
        <CutList cuts={needs.topCuts.slice(0, 6)} bucket="needs" fmt={fmt} statusClass={needsStatus} total={needs.actual} />
      </div>
      <div className={styles.cutCard}>
        <div className={styles.cutHead}>
          <h3 className={styles.cutTitle}>Total Monthly Wants Cut</h3>
          <span className={styles.cutTotal}>{fmt(wants.actual)}</span>
        </div>
        <p className={styles.cutSub}>
          Real items under your Wants bucket (target {fmt(wants.target)}). <span className={wantsStatus}>{wants.status === "over" ? "Over target" : wants.status === "under" ? "Under target" : "In band"}.</span>
        </p>
        <CutList cuts={wants.topCuts.slice(0, 6)} bucket="wants" fmt={fmt} statusClass={wantsStatus} total={wants.actual} />
      </div>
    </div>
  );
}
