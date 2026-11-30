import {
  calculateDayChangeSummary, isPreviousBusinessDay, quoteSessionDate, withFundDayChange, type DayChangeHolding,
} from "@/src/domain/dayChange";
import type { Quote } from "@/src/types";

// Synthetic prices only.
const nav = (asOf: string, price: number, extra: Partial<Quote> = {}): Quote => ({
  assetId: "fund", asOf, currency: "INR", price, source: "amfi", ...extra,
});

describe("quote session date (#901)", () => {
  it("uses the NAV date for AMFI and the local market date otherwise", () => {
    expect(quoteSessionDate({ asOf: "2026-11-28", source: "amfi" })).toBe("2026-11-28");
    expect(quoteSessionDate({ asOf: "2026-11-28T09:00:00", source: "yahoo" })).toBe("2026-11-28");
  });
});

describe("previous business day (#901)", () => {
  it("accepts the day before and Friday before Monday, and nothing older", () => {
    expect(isPreviousBusinessDay("2026-11-26", "2026-11-27")).toBe(true);
    expect(isPreviousBusinessDay("2026-11-27", "2026-11-30")).toBe(true);
    expect(isPreviousBusinessDay("2026-11-26", "2026-11-30")).toBe(false);
    expect(isPreviousBusinessDay("2026-11-30", "2026-11-30")).toBe(false);
  });
});

describe("fund day change from the previous NAV (#901)", () => {
  it("uses the NAV CogVest saw on the trading day before", () => {
    const quote = withFundDayChange({ cached: nav("2026-11-27", 100), next: nav("2026-11-30", 102) });
    expect([quote.dayChangeAbs, quote.dayChangePct]).toEqual([2, 2]);
  });

  it("shows no change when the saved NAV is older than the trading day before", () => {
    const quote = withFundDayChange({ cached: nav("2026-11-25", 100), next: nav("2026-11-30", 102) });
    expect(quote.dayChangePct).toBeUndefined();
  });

  it("takes the point before this NAV from chart history that reaches its date", () => {
    const quote = withFundDayChange({
      history: [{ date: "2026-11-20", close: 90 }, { date: "2026-11-24", close: 100 }, { date: "2026-11-30", close: 110 }],
      next: nav("2026-11-30", 110),
    });
    expect(quote.dayChangePct).toBe(10);
  });

  it("keeps the change already worked out when the same NAV is fetched again", () => {
    const cached = nav("2026-11-30", 102, { dayChangeAbs: 2, dayChangePct: 2 });
    expect(withFundDayChange({ cached, next: nav("2026-11-30", 102) }).dayChangePct).toBe(2);
  });

  it("drops any change the provider sent and leaves other sources alone", () => {
    expect(withFundDayChange({ next: nav("2026-11-30", 102, { dayChangePct: 9 }) }).dayChangePct).toBeUndefined();
    const stock = nav("2026-11-30T09:00:00", 50, { dayChangePct: 1, source: "yahoo" });
    expect(withFundDayChange({ next: stock })).toBe(stock);
  });
});

describe("portfolio day change summary (#901)", () => {
  const holding = (id: string, value: number, pct: number | undefined, date: string | undefined, instrumentType = "stock") => ({
    asset: { id, instrumentType },
    currentValue: value,
    dayChangeDate: date,
    dayChangePct: pct,
    valuation: { status: "fetched" },
  }) as DayChangeHolding;

  it("counts only holdings priced today, as a share of their own value", () => {
    const summary = calculateDayChangeSummary([
      holding("a", 110, 10, "2026-11-30"),
      holding("b", 1000, -5, "2026-11-27"),
      holding("f", 500, undefined, undefined, "mutualFund"),
    ], "2026-11-30");
    expect(summary).toEqual({
      status: "available", date: "2026-11-30", isToday: true, absolute: 10, percentage: 10, covered: 1, total: 3, fundsPending: 1,
    });
  });

  it("labels the last trading day when nothing is priced today, and counts a zero change", () => {
    const summary = calculateDayChangeSummary([holding("a", 100, 0, "2026-11-27"), holding("b", 50, 0, "2026-11-26")], "2026-11-29");
    expect(summary).toMatchObject({ status: "available", date: "2026-11-27", isToday: false, absolute: 0, covered: 1, fundsPending: 0 });
  });

  it("has nothing to show without a dated change", () => {
    expect(calculateDayChangeSummary([holding("a", 100, undefined, undefined)], "2026-11-30")).toEqual({ status: "none", total: 1 });
  });
});
