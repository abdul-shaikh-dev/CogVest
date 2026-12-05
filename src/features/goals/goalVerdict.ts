import { MASKED_INR_VALUE } from "@/src/components/common";
import type { FireMonthlyAddition } from "@/src/domain/fireGoals";
import { formatDate } from "@/src/domain/formatters";

import { monthYearText } from "./fireGoalViewModel";
import { durationText, formatEstimateINR, goalStatusText } from "./goalViewModel";
import type { SavingsGoalView } from "./useSavingsGoals";

/**
 * One verdict per goal (#955): whether the money added each month gets there
 * by the target date, said in words so it never relies on colour. Every figure
 * is an estimate from the user's own assumptions.
 */
export type GoalVerdict = {
  tone: "onTrack" | "behind" | "neutral";
  /** The answer, shown on the goal and on its Progress card. */
  headline: string;
  /** The monthly amounts behind it, shown on the goal screen only. */
  detail: string | null;
};

/** Monthly estimates to the nearest ₹100: an assumption can't claim rupee precision. */
function monthly(value: number, masked: boolean, round: "up" | "nearest" = "nearest") {
  if (masked) return MASKED_INR_VALUE;
  const hundreds = round === "up" ? Math.ceil(value / 100) : Math.round(value / 100);
  return formatEstimateINR(hundreds * 100);
}

/** "4 years 8 months before your target", or "on your target date". */
function marginText(months: number, when: "before" | "after") {
  return months === 0 ? "right on your target date" : `${durationText(months)} ${when} your target`;
}

function additionText(addition: Extract<FireMonthlyAddition, { status: "known" }>, masked: boolean) {
  return addition.amountInr < 0
    ? `You take out about ${monthly(-addition.amountInr, masked)} a month`
    : `You add about ${monthly(addition.amountInr, masked)} a month`;
}

/** Why there's no average to compare with. */
export function noAverageText(addition: Exclude<FireMonthlyAddition, { status: "known" }>) {
  return addition.status === "selectedScope"
    ? "No monthly average for chosen holdings: records can't say which holding new money went to."
    : "No monthly average yet: it needs at least 3 months of saved month-end records.";
}

export function amountGoalVerdict(view: Extract<SavingsGoalView, { kind: "amount" }>, masked: boolean): GoalVerdict {
  const { goal, monthlyAddition: addition, progress } = view;
  if (progress.status !== "inProgress" || progress.requiredMonthlyInr === null || progress.currentValueInr === null) {
    return { detail: null, headline: goalStatusText(goal, progress, masked), tone: progress.status === "reached" ? "onTrack" : "neutral" };
  }
  const required = progress.requiredMonthlyInr;
  const by = formatDate(goal.targetDate);
  if (required === 0) {
    return { detail: null, headline: "On track from growth alone, with no more money added", tone: "onTrack" };
  }
  const needed = `about ${monthly(required, masked, "up")} a month is needed by ${by}`;
  if (addition.status !== "known") {
    return { detail: null, headline: `About ${monthly(required, masked, "up")} a month needed by ${by}`, tone: "neutral" };
  }
  const detail = `${additionText(addition, masked)}; ${needed}.`;
  if (addition.amountInr >= required) {
    const reach = view.reachAtPace;
    const early = reach ? progress.monthsLeft - reach.months : null;
    return {
      detail,
      headline: reach && early !== null && early >= 0
        ? `On track: around ${monthYearText(reach.month)}, ${marginText(early, "before")}`
        : "On track at your current pace",
      tone: "onTrack",
    };
  }
  return {
    detail,
    headline: `Behind: about ${monthly(required - addition.amountInr, masked, "up")} a month more needed`,
    tone: "behind",
  };
}

export function fireGoalVerdict(view: Extract<SavingsGoalView, { kind: "fire" }>, masked: boolean): GoalVerdict {
  const { projection } = view;
  const addition = projection.monthlyAddition;
  if (projection.status === "pending") return { detail: null, headline: "Some counted holdings have no price yet.", tone: "neutral" };
  if (projection.status === "reached") return { detail: null, headline: "FI number reached, in today's rupees", tone: "onTrack" };

  const target = projection.target && !projection.target.pastDue ? projection.target : null;
  const fiDate = projection.fiDate?.reached ? projection.fiDate : null;
  const needed = target && target.requiredMonthlyInr
    ? `about ${monthly(target.requiredMonthlyInr, masked, "up")} a month is needed by ${formatDate(target.targetDate)}`
    : null;
  const pastDue = projection.target?.pastDue ? "Target date has passed. " : "";

  if (addition.status !== "known") {
    // Growth alone: no pace to judge, so lead with what's needed.
    if (target?.requiredMonthlyInr === 0) {
      return { detail: null, headline: "On track from growth alone, with no more money added", tone: "onTrack" };
    }
    if (target?.requiredMonthlyInr) {
      return {
        detail: null,
        headline: `About ${monthly(target.requiredMonthlyInr, masked, "up")} a month needed by ${formatDate(target.targetDate)}`,
        tone: "neutral",
      };
    }
    return {
      detail: null,
      headline: `${pastDue}${fiDate ? `Around ${monthYearText(fiDate.month)} from growth alone` : "Not within 100 years from growth alone"}`,
      tone: "neutral",
    };
  }

  const detail = needed ? `${additionText(addition, masked)}; ${needed}.` : `${additionText(addition, masked)}, your ${addition.months}-month average.`;
  if (!fiDate) {
    return { detail, headline: `${pastDue}Not within 100 years at your current pace`, tone: target ? "behind" : "neutral" };
  }
  const when = `around ${monthYearText(fiDate.month)}`;
  if (!target) return { detail, headline: `${pastDue}At your current pace: ${when}`, tone: "neutral" };
  return fiDate.months <= target.months
    ? { detail, headline: `On track: ${when}, ${marginText(target.months - fiDate.months, "before")}`, tone: "onTrack" }
    : { detail, headline: `Behind: ${when}, ${marginText(fiDate.months - target.months, "after")}`, tone: "behind" };
}

export function goalVerdict(view: SavingsGoalView, masked: boolean) {
  return view.kind === "fire" ? fireGoalVerdict(view, masked) : amountGoalVerdict(view, masked);
}
