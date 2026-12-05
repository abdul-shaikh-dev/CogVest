import { decimal, normalizeMoney, normalizePercentage } from "@/src/domain/precision";
import {
  savingsGoalCurrentValue,
  wholeMonthsBetween,
  type SavingsGoalValueSources,
} from "@/src/domain/savingsGoals";
import type { FireGoalSettings, FireSavingsGoal } from "@/src/types";

/**
 * FIRE goals (#916, docs/roadmap/fire-goal-contract.md). Pure estimates from
 * the user's own assumptions: the FI number is the yearly payout divided by
 * the withdrawal rate, grown by inflation for future dates.
 */

/** Projections stop after 100 years. */
export const maxFireProjectionMonths = 1200;
/** Money added is averaged over this many complete months... */
export const fireAdditionWindowMonths = 12;
/** ...and needs at least this many of them with a known flow. */
export const minFireAdditionMonths = 3;

/** The monthly rate that compounds to a yearly percentage. */
export function monthlyRateFromYearlyPct(pct: number) {
  return Math.pow(1 + pct / 100, 1 / 12) - 1;
}

/** The FI number in today's rupees: payout / withdrawal rate. */
export function fiNumberTodayInr(settings: FireGoalSettings) {
  return normalizeMoney(decimal(settings.yearlyPayoutInr).dividedBy(settings.withdrawalRatePct).times(100));
}

/** One month's net new money (contributions less withdrawals); null when unknown. */
export type MonthlyNetAddition = { month: string; netExternalFlowInr: number | null };

export type FireMonthlyAddition =
  | { status: "known"; amountInr: number; months: number }
  /** Fewer than the minimum months with a known flow. */
  | { status: "tooFewMonths"; months: number }
  /** Records can't say which holding new money went to. */
  | { status: "selectedScope" };

function addMonths(month: string, count: number) {
  const [year, monthNumber] = month.split("-").map(Number);
  const index = year * 12 + (monthNumber - 1) + count;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/**
 * The average monthly net new money over the complete months before `today`'s
 * month, from saved month-end performance.
 */
export function averageMonthlyAddition(
  months: readonly MonthlyNetAddition[],
  today: string,
): Extract<FireMonthlyAddition, { status: "known" | "tooFewMonths" }> {
  const currentMonth = today.slice(0, 7);
  const firstMonth = addMonths(currentMonth, -fireAdditionWindowMonths);
  const flows = months
    .filter((item) => item.month >= firstMonth && item.month < currentMonth && item.netExternalFlowInr !== null)
    .map((item) => item.netExternalFlowInr as number);
  if (flows.length < minFireAdditionMonths) return { months: flows.length, status: "tooFewMonths" };
  const total = flows.reduce((sum, value) => sum.plus(value), decimal(0));
  return { amountInr: normalizeMoney(total.dividedBy(flows.length)), months: flows.length, status: "known" };
}

export type FireGoalProjection = {
  fiNumberTodayInr: number;
  /** Current value counted toward the goal; null while any counted value is pending. */
  currentValueInr: number | null;
  /** Share of today's FI number reached, capped at 100; null while pending. */
  reachedPct: number | null;
  status: "pending" | "reached" | "inProgress";
  monthlyAddition: FireMonthlyAddition;
  /**
   * When the projection first reaches the FI number, with the money added each
   * month (0 when it is not known). Null when pending or reached; `reached`
   * false when not within 100 years.
   */
  fiDate:
    | null
    | { reached: false }
    | { reached: true; months: number; month: string; fiNumberThenInr: number };
  /** Figures for the optional target date; null without one, or when pending or reached. */
  target: null | {
    targetDate: string;
    pastDue: boolean;
    months: number;
    fiNumberThenInr: number;
    /** Estimated monthly amount needed; 0 when growth alone gets there; null once the date has passed. */
    requiredMonthlyInr: number | null;
    /** Whether today's value alone grows to the FI number by the target date. */
    coastReached: boolean;
  };
  missingItemCount: number;
  excludedNonInrCount: number;
};

function growth(rate: number, months: number) {
  return Math.pow(1 + rate, months);
}

/** Value after `months` with `addition` invested at each month end. */
function projectedValue(value: number, addition: number, rate: number, months: number) {
  const factor = growth(rate, months);
  return value * factor + (rate === 0 ? addition * months : (addition * (factor - 1)) / rate);
}

/**
 * When a fixed target in today's rupees is first reached, with `additionInr`
 * invested at each month end at the assumed yearly return (#955). Null when
 * not within 100 years.
 */
export function projectAmountGoalReach({
  additionInr,
  assumedAnnualReturnPct,
  targetInr,
  today,
  valueInr,
}: {
  additionInr: number;
  assumedAnnualReturnPct: number;
  targetInr: number;
  today: string;
  valueInr: number;
}): { month: string; months: number } | null {
  if (valueInr >= targetInr) return { month: today.slice(0, 7), months: 0 };
  const rate = monthlyRateFromYearlyPct(assumedAnnualReturnPct);
  for (let count = 1; count <= maxFireProjectionMonths; count += 1) {
    if (projectedValue(valueInr, additionInr, rate, count) >= targetInr) {
      return { month: addMonths(today.slice(0, 7), count), months: count };
    }
  }
  return null;
}

/**
 * Projection for one FIRE goal on `today` (YYYY-MM-DD). `months` are the
 * portfolio's saved monthly net additions; a goal on chosen holdings and
 * accounts uses growth alone.
 */
export function calculateFireGoalProjection(
  goal: FireSavingsGoal,
  sources: SavingsGoalValueSources,
  months: readonly MonthlyNetAddition[],
  today: string,
): FireGoalProjection {
  const { excludedNonInrCount, missingItemCount, value } = savingsGoalCurrentValue(goal, sources);
  const fiToday = fiNumberTodayInr(goal.fire);
  const monthlyAddition: FireMonthlyAddition = goal.scope.kind === "selected"
    ? { status: "selectedScope" }
    : averageMonthlyAddition(months, today);
  const base = { excludedNonInrCount, fiNumberTodayInr: fiToday, missingItemCount, monthlyAddition };
  if (value === null) {
    return { ...base, currentValueInr: null, fiDate: null, reachedPct: null, status: "pending", target: null };
  }
  const ratio = decimal(Math.max(value, 0)).dividedBy(fiToday).times(100);
  const reachedPct = normalizePercentage(ratio.greaterThan(100) ? 100 : ratio);
  if (value >= fiToday) {
    return { ...base, currentValueInr: value, fiDate: null, reachedPct: 100, status: "reached", target: null };
  }
  const returnRate = monthlyRateFromYearlyPct(goal.assumedAnnualReturnPct);
  const inflationRate = monthlyRateFromYearlyPct(goal.fire.inflationPct);
  const addition = monthlyAddition.status === "known" ? monthlyAddition.amountInr : 0;
  const fiAfter = (count: number) => fiToday * growth(inflationRate, count);

  let fiDate: FireGoalProjection["fiDate"] = { reached: false };
  for (let count = 1; count <= maxFireProjectionMonths; count += 1) {
    if (projectedValue(value, addition, returnRate, count) >= fiAfter(count)) {
      fiDate = {
        fiNumberThenInr: normalizeMoney(fiAfter(count)),
        month: addMonths(today.slice(0, 7), count),
        months: count,
        reached: true,
      };
      break;
    }
  }

  let target: FireGoalProjection["target"] = null;
  if (goal.targetDate) {
    const count = wholeMonthsBetween(today, goal.targetDate);
    const pastDue = goal.targetDate <= today || count === 0;
    const fiThen = fiAfter(count);
    const grown = value * growth(returnRate, count);
    const shortfall = fiThen - grown;
    const required = pastDue
      ? null
      : shortfall <= 0
        ? 0
        : returnRate === 0
          ? shortfall / count
          : (shortfall * returnRate) / (growth(returnRate, count) - 1);
    target = {
      coastReached: grown >= fiThen,
      fiNumberThenInr: normalizeMoney(fiThen),
      months: count,
      pastDue,
      requiredMonthlyInr: required === null ? null : normalizeMoney(required),
      targetDate: goal.targetDate,
    };
  }

  return { ...base, currentValueInr: value, fiDate, reachedPct, status: "inProgress", target };
}
