import { projectAmountGoalReach, type FireGoalProjection, type FireMonthlyAddition } from "@/src/domain/fireGoals";
import type { SavingsGoalProgress } from "@/src/domain/savingsGoals";
import type { AmountSavingsGoal, FireSavingsGoal } from "@/src/types";

import { amountGoalVerdict, fireGoalVerdict } from "../goalVerdict";
import type { SavingsGoalView } from "../useSavingsGoals";

// Synthetic goals (#955).
const amountGoal: AmountSavingsGoal = {
  assumedAnnualReturnPct: 9, createdAt: "", id: "house", name: "House", scope: { kind: "portfolio" },
  targetAmountInr: 3_000_000, targetDate: "2036-01-01", updatedAt: "",
};
const progress: SavingsGoalProgress = {
  currentValueInr: 800_000, excludedNonInrCount: 0, missingItemCount: 0, monthsLeft: 109, projectedValueInr: 1_739_512,
  reachedPct: 26.67, requiredMonthlyInr: 14_150, status: "inProgress",
};
const known = (amountInr: number): FireMonthlyAddition => ({ amountInr, months: 12, status: "known" });

function amount(addition: FireMonthlyAddition, overrides: Partial<SavingsGoalProgress> = {}): Extract<SavingsGoalView, { kind: "amount" }> {
  const merged = { ...progress, ...overrides };
  return {
    goal: amountGoal, kind: "amount", monthlyAddition: addition, overlaps: false, progress: merged,
    reachAtPace: addition.status === "known" && merged.currentValueInr !== null
      ? projectAmountGoalReach({ additionInr: addition.amountInr, assumedAnnualReturnPct: 9, targetInr: 3_000_000, today: "2026-12-01",
          valueInr: merged.currentValueInr })
      : null,
  };
}

const fireGoal: FireSavingsGoal = {
  assumedAnnualReturnPct: 8, createdAt: "", fire: { inflationPct: 6, withdrawalRatePct: 4, yearlyPayoutInr: 400_000 },
  id: "fire", name: "FIRE", scope: { kind: "portfolio" }, targetDate: "2038-03-31", updatedAt: "",
};
const projection: FireGoalProjection = {
  currentValueInr: 3_000_000, excludedNonInrCount: 0, fiDate: { fiNumberThenInr: 16_000_000, month: "2034-07", months: 91, reached: true },
  fiNumberTodayInr: 10_000_000, missingItemCount: 0, monthlyAddition: known(90_000), reachedPct: 30, status: "inProgress",
  target: { coastReached: false, fiNumberThenInr: 19_000_000, months: 135, pastDue: false, requiredMonthlyInr: 52_300, targetDate: "2038-03-31" },
};
function fire(overrides: Partial<FireGoalProjection> = {}): Extract<SavingsGoalView, { kind: "fire" }> {
  return { countsLockedMoney: false, goal: fireGoal, kind: "fire", overlaps: false, projection: { ...projection, ...overrides } };
}

describe("amount goal verdict (#955)", () => {
  it("says on track, with the month and how early, when the average covers what's needed", () => {
    const verdict = amountGoalVerdict(amount(known(25_000)), false);
    expect(verdict.tone).toBe("onTrack");
    expect(verdict.headline).toMatch(/^On track: around \w+ 20\d\d, (\d+ years? )?(\d+ months? )?before your target$/u);
    expect(verdict.detail).toBe("You add about ₹25,000 a month; about ₹14,200 a month is needed by 01 Jan 2036.");
  });

  it("says behind, and by how much a month, when the average falls short", () => {
    const verdict = amountGoalVerdict(amount(known(10_040)), false);
    expect(verdict).toEqual({
      detail: "You add about ₹10,000 a month; about ₹14,200 a month is needed by 01 Jan 2036.",
      headline: "Behind: about ₹4,200 a month more needed",
      tone: "behind",
    });
  });

  it("counts money taken out as falling short", () => {
    const verdict = amountGoalVerdict(amount(known(-5_000)), false);
    expect(verdict.tone).toBe("behind");
    expect(verdict.detail).toMatch(/^You take out about ₹5,000 a month;/u);
  });

  it("leads with what's needed when there's no average", () => {
    expect(amountGoalVerdict(amount({ months: 1, status: "tooFewMonths" }), false))
      .toEqual({ detail: null, headline: "About ₹14,200 a month needed by 01 Jan 2036", tone: "neutral" });
  });

  it("says growth alone is enough, and covers reached, past due, pending and masked", () => {
    expect(amountGoalVerdict(amount(known(0), { requiredMonthlyInr: 0 }), false).headline)
      .toBe("On track from growth alone, with no more money added");
    expect(amountGoalVerdict(amount(known(0), { reachedPct: 100, status: "reached" }), false))
      .toMatchObject({ headline: "Target reached.", tone: "onTrack" });
    expect(amountGoalVerdict(amount(known(0), { requiredMonthlyInr: null, status: "pastDue" }), false).headline)
      .toBe("Target date has passed.");
    expect(amountGoalVerdict(amount(known(0), { currentValueInr: null, requiredMonthlyInr: null, status: "pending" }), false).headline)
      .toBe("Some counted holdings have no price yet.");
    const masked = amountGoalVerdict(amount(known(10_000)), true);
    expect(`${masked.headline} ${masked.detail}`).not.toMatch(/₹\d/u);
  });
});

describe("FIRE goal verdict (#955)", () => {
  it("says on track when the pace reaches FI before the target date, and by how long", () => {
    expect(fireGoalVerdict(fire(), false)).toEqual({
      detail: "You add about ₹90,000 a month; about ₹52,300 a month is needed by 31 Mar 2038.",
      headline: expect.stringMatching(/^On track: around \w+ 2034, 3 years 8 months before your target$/u),
      tone: "onTrack",
    });
  });

  it("says behind when the pace gets there after the target date", () => {
    const verdict = fireGoalVerdict(fire({ fiDate: { fiNumberThenInr: 22_000_000, month: "2040-01", months: 157, reached: true } }), false);
    expect(verdict.tone).toBe("behind");
    expect(verdict.headline).toMatch(/^Behind: around \w+ 2040, 1 year 10 months after your target$/u);
  });

  it("gives the pace without a verdict when there's no target date", () => {
    const verdict = fireGoalVerdict(fire({ target: null }), false);
    expect(verdict).toMatchObject({ detail: "You add about ₹90,000 a month, your 12-month average.", tone: "neutral" });
    expect(verdict.headline).toMatch(/^At your current pace: around \w+ 2034$/u);
  });

  it("leads with what's needed from growth alone when there's no average", () => {
    expect(fireGoalVerdict(fire({ monthlyAddition: { status: "selectedScope" } }), false))
      .toEqual({ detail: null, headline: "About ₹52,300 a month needed by 31 Mar 2038", tone: "neutral" });
    expect(fireGoalVerdict(fire({ monthlyAddition: { status: "selectedScope" }, target: null }), false).headline)
      .toMatch(/^Around \w+ 2034 from growth alone$/u);
  });

  it("covers reached, pending, never and masked", () => {
    expect(fireGoalVerdict(fire({ status: "reached" }), false)).toMatchObject({ tone: "onTrack" });
    expect(fireGoalVerdict(fire({ status: "pending" }), false).headline).toBe("Some counted holdings have no price yet.");
    expect(fireGoalVerdict(fire({ fiDate: { reached: false } }), false))
      .toMatchObject({ headline: "Not within 100 years at your current pace", tone: "behind" });
    const masked = fireGoalVerdict(fire(), true);
    expect(`${masked.headline} ${masked.detail}`).not.toMatch(/₹\d/u);
  });
});
