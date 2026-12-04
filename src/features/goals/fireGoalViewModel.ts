import { MASKED_INR_VALUE } from "@/src/components/common";
import type { FireGoalProjection } from "@/src/domain/fireGoals";
import { formatCompactINR, formatDate, formatINR } from "@/src/domain/formatters";
import type { FireSavingsGoal } from "@/src/types";

import { durationText, formatEstimateINR } from "./goalViewModel";

/**
 * FIRE goal wording (#916). Every amount says which rupees it is in: today's,
 * or a named year's. Every figure is an estimate from the user's own
 * assumptions.
 */

function percentText(pct: number) {
  return `${Number.isInteger(pct) ? pct : pct.toFixed(2).replace(/0$/u, "")}%`;
}

/** "Sept 2036" from "2036-09". */
export function monthYearText(month: string) {
  return formatDate(`${month}-01`).slice(3);
}

function compact(value: number, masked: boolean) {
  return masked ? MASKED_INR_VALUE : formatCompactINR(value);
}

/** "₹1.71Cr in today's ₹". */
export function fiNumberTodayText(projection: FireGoalProjection, masked: boolean) {
  return `${compact(projection.fiNumberTodayInr, masked)} in today's ₹`;
}

/** "40% of your FI number reached". */
export function fireReachedText(projection: FireGoalProjection) {
  return projection.reachedPct === null
    ? "Progress unavailable while prices are pending"
    : `${projection.reachedPct}% of your FI number reached`;
}

/** Where the money added each month comes from, or why there is none. */
export function fireAdditionText(projection: FireGoalProjection, masked: boolean) {
  const addition = projection.monthlyAddition;
  switch (addition.status) {
    case "known":
      if (addition.amountInr < 0) {
        return `With about ${masked ? MASKED_INR_VALUE : formatEstimateINR(Math.abs(addition.amountInr))} taken out a month, your average over the last ${addition.months} months.`;
      }
      return `With about ${masked ? MASKED_INR_VALUE : formatEstimateINR(addition.amountInr)} added a month, your average over the last ${addition.months} months.`;
    case "tooFewMonths":
      return "From growth alone, without new money: fewer than 3 months of saved month-end records.";
    case "selectedScope":
      return "From growth alone, without new money: records can't say which holding new money went to.";
  }
}

/** The card's one-line status. */
export function fireStatusText(projection: FireGoalProjection) {
  switch (projection.status) {
    case "pending":
      return "Some counted holdings have no price yet.";
    case "reached":
      return "FI number reached, in today's rupees.";
    case "inProgress": {
      const growthOnly = projection.monthlyAddition.status === "known" ? "" : " from growth alone";
      if (!projection.fiDate || !projection.fiDate.reached) return `Not reached within 100 years${growthOnly} at these assumptions.`;
      return `About ${durationText(projection.fiDate.months)}, around ${monthYearText(projection.fiDate.month)}${growthOnly} · estimate`;
    }
  }
}

/** "₹2.84Cr in 2036 rupees (₹1.71Cr today)": a future amount never stands alone. */
export function futureFiNumberText(fiNumberThenInr: number, month: string, projection: FireGoalProjection, masked: boolean) {
  return `${compact(fiNumberThenInr, masked)} in ${month.slice(0, 4)} rupees (${compact(projection.fiNumberTodayInr, masked)} today)`;
}

/** The monthly amount needed by the target date. */
export function fireRequiredText(projection: FireGoalProjection, masked: boolean) {
  const target = projection.target;
  if (!target) return null;
  if (target.pastDue || target.requiredMonthlyInr === null) return "Target date has passed.";
  if (target.requiredMonthlyInr === 0) return `Growth alone gets there by ${formatDate(target.targetDate)} · estimate`;
  const amount = masked ? MASKED_INR_VALUE : formatEstimateINR(Math.ceil(target.requiredMonthlyInr));
  return `About ${amount} a month needed by ${formatDate(target.targetDate)}, in rupees of each month · estimate`;
}

/** Coast FI: whether today's value alone grows to the FI number by the target date. */
export function coastFiText(projection: FireGoalProjection) {
  const target = projection.target;
  if (!target || target.pastDue) return null;
  return target.coastReached
    ? `Your current value reaches it by ${formatDate(target.targetDate)} with no more money added.`
    : `Your current value doesn't reach it by ${formatDate(target.targetDate)} without more money.`;
}

/** "Payout ₹6,00,000 a year in today's ₹ · 3.5% withdrawal · 6% inflation · 10% return". */
export function fireAssumptionsText(goal: FireSavingsGoal, masked: boolean) {
  const payout = masked ? MASKED_INR_VALUE : formatINR(goal.fire.yearlyPayoutInr).replace(/\.00$/u, "");
  return `Payout ${payout} a year in today's ₹ · ${percentText(goal.fire.withdrawalRatePct)} withdrawal · ` +
    `${percentText(goal.fire.inflationPct)} inflation · ${percentText(goal.assumedAnnualReturnPct)} return`;
}
