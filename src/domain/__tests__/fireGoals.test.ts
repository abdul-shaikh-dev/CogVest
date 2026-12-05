import {
  projectAmountGoalReach,
  averageMonthlyAddition,
  calculateFireGoalProjection,
  fiNumberTodayInr,
  type MonthlyNetAddition,
} from "@/src/domain/fireGoals";
import { savingsGoalProblems, type SavingsGoalValueSources } from "@/src/domain/savingsGoals";
import type { FireSavingsGoal, SavingsGoal } from "@/src/types";

const today = "2026-12-04";

const goal = (overrides: Partial<FireSavingsGoal> = {}, fire: Partial<FireSavingsGoal["fire"]> = {}): FireSavingsGoal => ({
  assumedAnnualReturnPct: 0,
  createdAt: "2026-12-04T00:00:00.000Z",
  fire: { inflationPct: 0, withdrawalRatePct: 4, yearlyPayoutInr: 120_000, ...fire },
  id: "goal-fire",
  name: "Financial independence",
  scope: { kind: "portfolio" },
  updatedAt: "2026-12-04T00:00:00.000Z",
  ...overrides,
});

const sources = (portfolioTotalInr: number | null, overrides: Partial<SavingsGoalValueSources> = {}): SavingsGoalValueSources => ({
  cashBalanceInr: 20_000,
  epfBalancesInr: new Map(),
  fixedDepositValuesInr: new Map(),
  holdingValuesInr: new Map([["stock", 100_000]]),
  nonInrAssetIds: new Set(),
  portfolioTotalInr,
  ppfBalancesInr: new Map(),
  ...overrides,
});

/** Months with the given flow for each of the last `count` complete months. */
const flows = (amount: number, count = 12): MonthlyNetAddition[] =>
  Array.from({ length: count }, (_, index) => {
    const month = new Date(Date.UTC(2026, 10 - index, 1));
    return { month: month.toISOString().slice(0, 7), netExternalFlowInr: amount };
  });

describe("FIRE goal figures (#916)", () => {
  it("derives the FI number in today's rupees from the payout and withdrawal rate", () => {
    expect(fiNumberTodayInr({ inflationPct: 6, withdrawalRatePct: 3.5, yearlyPayoutInr: 600_000 })).toBe(17_142_857.14);
    expect(fiNumberTodayInr({ inflationPct: 0, withdrawalRatePct: 4, yearlyPayoutInr: 120_000 })).toBe(3_000_000);
  });

  it("averages net new money over the last 12 complete months, needing at least 3 known months", () => {
    const months: MonthlyNetAddition[] = [
      { month: "2025-11", netExternalFlowInr: 999_999 },
      { month: "2025-12", netExternalFlowInr: 10_000 },
      { month: "2026-01", netExternalFlowInr: null },
      { month: "2026-02", netExternalFlowInr: 20_000 },
      { month: "2026-06", netExternalFlowInr: -3_000 },
      { month: "2026-12", netExternalFlowInr: 777 },
    ];
    expect(averageMonthlyAddition(months, today)).toEqual({ amountInr: 9_000, months: 3, status: "known" });
    expect(averageMonthlyAddition(months.filter((item) => item.month !== "2026-06"), today))
      .toEqual({ months: 2, status: "tooFewMonths" });
  });

  it("finds the first month the projection reaches the FI number, at zero return and inflation", () => {
    const projection = calculateFireGoalProjection(goal(), sources(1_000_000), flows(50_000), today);

    expect(projection).toMatchObject({
      currentValueInr: 1_000_000,
      fiDate: { fiNumberThenInr: 3_000_000, month: "2030-04", months: 40, reached: true },
      fiNumberTodayInr: 3_000_000,
      monthlyAddition: { amountInr: 50_000, months: 12, status: "known" },
      reachedPct: 33.33,
      status: "inProgress",
      target: null,
    });
  });

  it("needs new money when return equals inflation, and says never within 100 years without it", () => {
    const both = { assumedAnnualReturnPct: 6 };
    expect(calculateFireGoalProjection(goal(both, { inflationPct: 6 }), sources(1_000_000), [], today).fiDate)
      .toEqual({ reached: false });
    expect(calculateFireGoalProjection(goal(both, { inflationPct: 6 }), sources(1_000_000), flows(10_000), today).fiDate)
      .toMatchObject({ months: 748, reached: true });
  });

  it("uses growth alone with too few months, for chosen holdings, and never reaches with a negative average", () => {
    const growing = goal({ assumedAnnualReturnPct: 12 });
    const tooFew = calculateFireGoalProjection(growing, sources(1_000_000), flows(50_000, 2), today);
    const selected = calculateFireGoalProjection(
      { ...growing, scope: { assetIds: ["stock"], epfAccountIds: [], includeCash: true, kind: "selected", ppfAccountIds: [] } },
      sources(1_000_000), flows(50_000), today,
    );
    expect(tooFew.monthlyAddition).toEqual({ months: 2, status: "tooFewMonths" });
    expect(selected.monthlyAddition).toEqual({ status: "selectedScope" });
    expect(selected.currentValueInr).toBe(120_000);
    // 10,00,000 x 1.12^(n/12) first reaches 30,00,000 at n = 117 (ln 3 / ln 1.12 x 12 = 116.3).
    expect(tooFew.fiDate).toMatchObject({ months: 117, reached: true });

    expect(calculateFireGoalProjection(goal(), sources(1_000_000), flows(-5_000), today).fiDate).toEqual({ reached: false });
  });

  it("gives the monthly amount needed and Coast FI for a target date, inflating the FI number", () => {
    const inflated = calculateFireGoalProjection(
      goal({ targetDate: "2027-12-04" }, { inflationPct: 12 }), sources(1_000_000), [], today,
    );
    expect(inflated.target).toEqual({
      coastReached: false, fiNumberThenInr: 3_360_000, months: 12, pastDue: false,
      requiredMonthlyInr: 196_666.67, targetDate: "2027-12-04",
    });

    const coasting = calculateFireGoalProjection(
      goal({ assumedAnnualReturnPct: 10, targetDate: "2028-12-04" }), sources(2_900_000), [], today,
    );
    expect(coasting.target).toMatchObject({ coastReached: true, months: 24, requiredMonthlyInr: 0 });

    const past = calculateFireGoalProjection(goal({ targetDate: "2026-12-01" }), sources(1_000_000), [], today);
    expect(past.target).toMatchObject({ pastDue: true, requiredMonthlyInr: null });
  });

  it("is reached when today's value covers the FI number, and pending while a value is", () => {
    expect(calculateFireGoalProjection(goal({ targetDate: "2030-01-01" }), sources(3_000_000), flows(1), today))
      .toMatchObject({ fiDate: null, reachedPct: 100, status: "reached", target: null });
    expect(calculateFireGoalProjection(goal(), sources(null), flows(1), today))
      .toMatchObject({ currentValueInr: null, fiDate: null, reachedPct: null, status: "pending", target: null });
  });
});

describe("FIRE goal checks (#916)", () => {
  it("accepts the range limits and names each field outside them", () => {
    expect(savingsGoalProblems(goal({ assumedAnnualReturnPct: 30 }, { inflationPct: 15, withdrawalRatePct: 10, yearlyPayoutInr: 1_000_000_000 }))).toEqual({});
    expect(savingsGoalProblems(goal({}, { inflationPct: 0, withdrawalRatePct: 1, yearlyPayoutInr: 0.01 }))).toEqual({});
    expect(Object.keys(savingsGoalProblems(goal({ targetDate: "2026-02-30" },
      { inflationPct: 15.01, withdrawalRatePct: 0.99, yearlyPayoutInr: 1_000_000_000.01 }))).sort())
      .toEqual(["inflationPct", "targetDate", "withdrawalRatePct", "yearlyPayoutInr"]);
    expect(Object.keys(savingsGoalProblems(goal({}, { withdrawalRatePct: 3.555 })))).toEqual(["withdrawalRatePct"]);
  });

  it("rejects a FIRE goal that stores a target amount, and an amount goal without a date", () => {
    expect(savingsGoalProblems({ ...goal(), targetAmountInr: 1_000 } as unknown as SavingsGoal))
      .toEqual({ targetAmountInr: "A FIRE goal has no stored target amount." });
    const { fire: _fire, ...withoutFire } = goal();
    expect(Object.keys(savingsGoalProblems({ ...withoutFire, targetAmountInr: 1_000 } as unknown as SavingsGoal)))
      .toEqual(["targetDate"]);
  });
});

describe("amount goal pace (#955)", () => {
  it("finds the month a fixed target is reached with money added each month end", () => {
    // ₹1,00,000 at 0% plus ₹10,000 a month reaches ₹1,50,000 after 5 months.
    expect(projectAmountGoalReach({ additionInr: 10_000, assumedAnnualReturnPct: 0, targetInr: 150_000, today: "2026-11-20", valueInr: 100_000 }))
      .toEqual({ month: "2027-04", months: 5 });
    // Growth helps: at 12% a year it gets there sooner.
    expect(projectAmountGoalReach({ additionInr: 10_000, assumedAnnualReturnPct: 12, targetInr: 150_000, today: "2026-11-20", valueInr: 100_000 })?.months)
      .toBeLessThanOrEqual(5);
  });

  it("is already there, or never within 100 years", () => {
    expect(projectAmountGoalReach({ additionInr: 0, assumedAnnualReturnPct: 0, targetInr: 100, today: "2026-11-20", valueInr: 100 }))
      .toEqual({ month: "2026-11", months: 0 });
    expect(projectAmountGoalReach({ additionInr: -1_000, assumedAnnualReturnPct: 0, targetInr: 200, today: "2026-11-20", valueInr: 100 }))
      .toBeNull();
  });
});
