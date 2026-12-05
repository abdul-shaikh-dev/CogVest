import { MASKED_INR_VALUE } from "@/src/components/common";
import type { FireMonthlyAddition } from "@/src/domain/fireGoals";
import { formatCompactINR, formatDate } from "@/src/domain/formatters";

import { monthYearText } from "./fireGoalViewModel";
import { durationText, formatEstimateINR, goalStatusText } from "./goalViewModel";
import type { SavingsGoalView } from "./useSavingsGoals";

/**
 * One verdict per goal (#955): whether the money added each month gets there
 * by the target date, said in words so it never relies on colour, with the
 * two monthly figures side by side and the gap worked out. Every figure is an
 * estimate from the user's own assumptions.
 */
export type GoalPace = {
  /** "You add" or "You take out", with the monthly average. */
  added: { label: string; value: string };
  /** What's needed a month by the target date; null without one. */
  needed: { label: string; value: string } | null;
  /** "₹3.12L a month short" or "₹10,800 a month to spare". */
  gap: string | null;
};

export type GoalVerdict = {
  tone: "onTrack" | "behind" | "neutral";
  /** The answer, shown on the goal and on its Progress card. */
  headline: string;
  /** The figures behind it, shown on the goal screen only. */
  pace: GoalPace | null;
};

/**
 * A monthly estimate, to the nearest ₹100 (an assumption can't claim rupee
 * precision): "₹8,900" below a lakh, "₹1.83L" from a lakh up.
 */
export function monthlyAmount(value: number, masked: boolean, round: "up" | "nearest" = "nearest") {
  if (masked) return MASKED_INR_VALUE;
  const rounded = roundedMonthly(value, round);
  return rounded >= 100_000 ? formatCompactINR(rounded) : formatEstimateINR(rounded);
}

/** The amount as shown: to ₹100, and to ₹1,000 (two decimals of a lakh) from a lakh up. */
function roundedMonthly(value: number, round: "up" | "nearest") {
  const hundreds = (round === "up" ? Math.ceil(value / 100) : Math.round(value / 100)) * 100;
  return hundreds >= 100_000 ? Math.round(hundreds / 1000) * 1000 : hundreds;
}

/** "7 months early", "1 year 9 months late", or "right on time". */
function marginText(months: number, when: "early" | "late") {
  return months === 0 ? "right on time" : `${durationText(months)} ${when}`;
}

/** "Jan 2036" from "2036-01-01". */
export function shortDate(date: string) {
  return monthYearText(date.slice(0, 7));
}

function pace(
  addition: Extract<FireMonthlyAddition, { status: "known" }>,
  needed: { inr: number; by: string } | null,
  masked: boolean,
): GoalPace {
  const added = {
    label: addition.amountInr < 0 ? "You take out" : "You add",
    value: `${monthlyAmount(Math.abs(addition.amountInr), masked)} a month`,
  };
  if (!needed) return { added, gap: null, needed: null };
  // From the rounded figures shown, so the gap is their difference to the eye too.
  const gap = roundedMonthly(needed.inr, "up") - Math.sign(addition.amountInr) * roundedMonthly(Math.abs(addition.amountInr), "nearest");
  return {
    added,
    gap: gap > 0
      ? `${monthlyAmount(gap, masked)} a month short`
      : gap < 0 ? `${monthlyAmount(-gap, masked)} a month to spare` : null,
    needed: { label: `Needed by ${shortDate(needed.by)}`, value: `${monthlyAmount(needed.inr, masked, "up")} a month` },
  };
}

/** Why there's no average to compare with. */
export function noAverageText(addition: Exclude<FireMonthlyAddition, { status: "known" }>) {
  return addition.status === "selectedScope"
    ? "No monthly average for chosen holdings: records can't say which holding new money went to."
    : "No monthly average yet: it needs at least 3 months of saved month-end records.";
}

const growthAlone = "On track from growth alone, with no more money added";

export function amountGoalVerdict(view: Extract<SavingsGoalView, { kind: "amount" }>, masked: boolean): GoalVerdict {
  const { goal, monthlyAddition: addition, progress, reachAtPace: reach } = view;
  if (progress.status !== "inProgress" || progress.requiredMonthlyInr === null || progress.currentValueInr === null) {
    return { headline: goalStatusText(goal, progress, masked), pace: null, tone: progress.status === "reached" ? "onTrack" : "neutral" };
  }
  const required = progress.requiredMonthlyInr;
  if (required === 0) return { headline: growthAlone, pace: null, tone: "onTrack" };
  if (addition.status !== "known") {
    return {
      headline: `About ${monthlyAmount(required, masked, "up")} a month needed by ${formatDate(goal.targetDate)}`,
      pace: null,
      tone: "neutral",
    };
  }
  const figures = pace(addition, { by: goal.targetDate, inr: required }, masked);
  const when = reach ? `around ${monthYearText(reach.month)}` : null;
  if (addition.amountInr >= required) {
    const early = reach ? progress.monthsLeft - reach.months : -1;
    return {
      headline: when && early >= 0 ? `On track: ${when}, ${marginText(early, "early")}` : "On track at your current pace",
      pace: figures,
      tone: "onTrack",
    };
  }
  const late = reach ? reach.months - progress.monthsLeft : 0;
  return {
    headline: when && late > 0 ? `Behind: ${when}, ${marginText(late, "late")}` : "Behind at your current pace",
    pace: figures,
    tone: "behind",
  };
}

export function fireGoalVerdict(view: Extract<SavingsGoalView, { kind: "fire" }>, masked: boolean): GoalVerdict {
  const { projection } = view;
  const addition = projection.monthlyAddition;
  if (projection.status === "pending") return { headline: "Some counted holdings have no price yet.", pace: null, tone: "neutral" };
  if (projection.status === "reached") return { headline: "FI number reached, in today's rupees", pace: null, tone: "onTrack" };

  const target = projection.target && !projection.target.pastDue ? projection.target : null;
  const fiDate = projection.fiDate?.reached ? projection.fiDate : null;
  const pastDue = projection.target?.pastDue ? "Target date has passed. " : "";

  if (addition.status !== "known") {
    // Growth alone: no pace to judge, so lead with what's needed.
    if (target?.requiredMonthlyInr === 0) return { headline: growthAlone, pace: null, tone: "onTrack" };
    if (target?.requiredMonthlyInr) {
      return {
        headline: `About ${monthlyAmount(target.requiredMonthlyInr, masked, "up")} a month needed by ${formatDate(target.targetDate)}`,
        pace: null,
        tone: "neutral",
      };
    }
    return {
      headline: `${pastDue}${fiDate ? `Around ${monthYearText(fiDate.month)} from growth alone` : "Not within 100 years from growth alone"}`,
      pace: null,
      tone: "neutral",
    };
  }

  const figures = pace(addition, target?.requiredMonthlyInr ? { by: target.targetDate, inr: target.requiredMonthlyInr } : null, masked);
  if (!fiDate) {
    return { headline: `${pastDue}Not within 100 years at your current pace`, pace: figures, tone: target ? "behind" : "neutral" };
  }
  const when = `around ${monthYearText(fiDate.month)}`;
  if (!target) return { headline: `${pastDue}At your current pace: ${when}`, pace: figures, tone: "neutral" };
  return fiDate.months <= target.months
    ? { headline: `On track: ${when}, ${marginText(target.months - fiDate.months, "early")}`, pace: figures, tone: "onTrack" }
    : { headline: `Behind: ${when}, ${marginText(fiDate.months - target.months, "late")}`, pace: figures, tone: "behind" };
}

export function goalVerdict(view: SavingsGoalView, masked: boolean) {
  return view.kind === "fire" ? fireGoalVerdict(view, masked) : amountGoalVerdict(view, masked);
}
