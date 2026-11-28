export type PersonId = "A" | "B";

export type TxType = "credit" | "debit";

export interface Transaction {
  id: string;
  date: string;
  particulars: string;
  amount: number;
  type: TxType;
  category: string;
  primaryCategory?: string;
}

export type GoalStatus = "inprogress" | "onhold" | "completed" | "cancelled";

export interface Goal {
  id: string;
  name: string;
  subCat: string;
  icon: string;
  color: string;
  target: number;
  deadline: string;
  status: GoalStatus;
  /** Monthly contribution the user plans to funnel into Savings for this goal. */
  monthlyContribution?: number;
  /** Set only on goals auto-created by Plan & Progress lock. A stable key so
   *  an unlock-then-relock patches the same goal instead of making a second.
   *  Absent on user-created goals. */
  sourcePlanId?: string;
  /** Months (e.g. ["Oct 2026", "Nov 2026"]) covered by the locked plan that
   *  created this goal. Used to rewrite reminder transactions on update. */
  sourceMonths?: string[];
  /** True if this is a shared household goal. Both partners can see and contribute. */
  shared?: boolean;
  /** Partner's monthly contribution to this shared goal (household context only). */
  partnerContribution?: number;
}

export interface MonthSummary {
  income: number;
  fixed: number;
  invest: number;
  savings: number;
  guilt: number;
  net: number;
}

export interface TargetRule {
  min: number | null;
  max: number | null;
  label: string;
  better: "higher" | "lower";
}

export type StatusLevel = "good" | "warn" | "bad" | "neutral";

export interface StatusResult {
  pct: number | null;
  status: StatusLevel;
  label: string;
  targetLabel: string;
}

export interface Person {
  id: PersonId;
  name: string;
  initial: string;
  color: string;
  bg: string;
}

export interface AuthUser {
  id: number;
  email: string;
  name: string;
}
