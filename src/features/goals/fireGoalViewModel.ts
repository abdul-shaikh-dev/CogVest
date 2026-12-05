import { MASKED_INR_VALUE } from "@/src/components/common";
import type { FireGoalProjection } from "@/src/domain/fireGoals";
import { formatCompactINR, formatDate, formatINR } from "@/src/domain/formatters";
import type { FireSavingsGoal } from "@/src/types";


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

/** "40% of your FI number reached". */
export function fireReachedText(projection: FireGoalProjection) {
  return projection.reachedPct === null
    ? "Progress unavailable while prices are pending"
    : `${projection.reachedPct}% of your FI number reached`;
}

/** "₹2.84Cr in 2036 rupees (₹1.71Cr today)": a future amount never stands alone. */
export function futureFiNumberText(fiNumberThenInr: number, month: string, projection: FireGoalProjection, masked: boolean) {
  return `${compact(fiNumberThenInr, masked)} in ${month.slice(0, 4)} rupees (${compact(projection.fiNumberTodayInr, masked)} today)`;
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
