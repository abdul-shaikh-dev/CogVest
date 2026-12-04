import {
  buildGeneratedMonthEndSnapshot,
  getPreviousCompletedMonth,
} from "@/src/domain/calculations/monthEndSnapshots";
import { findSnapshotRecordDrift } from "@/src/domain/calculations/snapshotRecordDrift";
import { createMemoryJsonStorage } from "@/src/services/storage";
import { createPortfolioStore } from "@/src/store";
import { seedVisualQaPortfolio } from "@/src/testing/visualQaSeed";
import { historicalQuoteCacheKey, type HistoricalQuoteCache } from "@/src/types";

/** Local times, as the app reads them on the device. */
const loadDates = [new Date(2026, 11, 5, 12, 0), new Date(2027, 2, 21, 9, 30)];

function seedOn(now: Date, options: { historyMonths?: number; sparseHistory?: boolean } = {}) {
  const store = createPortfolioStore({ now: () => now, storage: createMemoryJsonStorage() });
  seedVisualQaPortfolio(store, { dates: "relative", now, ...options });
  return store.getState();
}

function monthOf(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function dayOf(date: Date) {
  return `${monthOf(date)}-${String(date.getDate()).padStart(2, "0")}`;
}

describe("seedVisualQaPortfolio with relative dates (#946)", () => {
  it.each(loadDates)("dates the records from the load day %s", (now) => {
    const state = seedOn(now);
    const months = state.monthlySnapshots.map((snapshot) => snapshot.month);

    expect(months).toHaveLength(7);
    expect(months.at(-1)).toBe(getPreviousCompletedMonth(now));
    // Consecutive months, so the chart has no gap before today.
    expect(new Set(months).size).toBe(7);
    expect(months).toEqual([...months].sort());
    // Every quote is today's; every Cash entry is this month and none is after today.
    for (const quote of Object.values(state.quoteCache)) {
      expect(Date.parse(quote.asOf)).toBeLessThanOrEqual(now.getTime());
      expect(now.getTime() - Date.parse(quote.asOf)).toBeLessThan(60 * 60_000);
    }
    for (const entry of state.cashEntries) {
      expect(entry.date.slice(0, 7)).toBe(monthOf(now));
      expect(entry.date.slice(0, 10) <= dayOf(now)).toBe(true);
    }
    for (const position of state.openingPositions) {
      expect(position.date && position.date.slice(0, 7) < monthOf(now)).toBe(true);
    }
  });

  it("moves every date with the load day and keeps the values", () => {
    const [early, late] = loadDates.map((now) => seedOn(now));

    expect(early.monthlySnapshots.at(-1)?.month).toBe("2026-11");
    expect(late.monthlySnapshots.at(-1)?.month).toBe("2027-02");
    expect(early.cashEntries.map((entry) => entry.date.slice(0, 10))).toEqual([
      "2026-12-03", "2026-12-05", "2026-12-05", "2026-12-05",
    ]);
    expect(late.cashEntries.map((entry) => entry.date.slice(0, 10))).toEqual([
      "2027-03-03", "2027-03-08", "2027-03-16", "2027-03-21",
    ]);
    expect(late.cashEntries.map((entry) => entry.amount)).toEqual(early.cashEntries.map((entry) => entry.amount));
    expect(Object.values(late.quoteCache).map((quote) => quote.price))
      .toEqual(Object.values(early.quoteCache).map((quote) => quote.price));
  });

  it("gives the same data for the same load day", () => {
    const first = seedOn(loadDates[0]);
    const second = seedOn(loadDates[0]);

    expect(second.monthlySnapshots).toEqual(first.monthlySnapshots);
    expect(second.cashEntries).toEqual(first.cashEntries);
    expect(second.historicalQuoteCache).toEqual(first.historicalQuoteCache);
  });

  it("works every month-end out from the seeded records, with no drift", () => {
    const state = seedOn(loadDates[0]);

    expect(state.monthlySnapshots.every((snapshot) =>
      snapshot.generated?.confidence === "confirmed" && snapshot.generated.priceBasis === "historical-close",
    )).toBe(true);
    expect(findSnapshotRecordDrift({
      assets: state.assets,
      cashEntries: state.cashEntries,
      monthlySnapshots: state.monthlySnapshots,
      now: loadDates[0],
      openingPositions: state.openingPositions,
      trades: state.trades,
    }).size).toBe(0);
  });

  it("differs from today's total only by the market change and this month's Cash", () => {
    const now = loadDates[1];
    const state = seedOn(now);
    const latest = state.monthlySnapshots.at(-1)!;
    const currentMonth = monthOf(now);
    const records = {
      assets: state.assets,
      cashEntries: state.cashEntries,
      openingPositions: state.openingPositions,
      quoteCache: state.quoteCache,
      trades: state.trades,
    };
    const atTodaysPrices = (month: string): HistoricalQuoteCache => Object.fromEntries(
      Object.values(state.quoteCache).map((quote) => [historicalQuoteCacheKey(quote.assetId, month), {
        asOfMonth: month,
        assetId: quote.assetId,
        basis: "historical-close" as const,
        currency: quote.currency,
        fetchedAt: quote.asOf,
        price: quote.price,
        source: quote.source,
      }]),
    );
    // The latest month-end's records at today's prices: only prices differ from the saved month.
    const repriced = buildGeneratedMonthEndSnapshot({
      ...records,
      existingSnapshots: [],
      historicalQuotes: atTodaysPrices(latest.month),
      now,
      targetMonth: latest.month,
    }).snapshot!;
    // Today's records at today's prices, as if this month had closed now.
    const today = buildGeneratedMonthEndSnapshot({
      ...records,
      existingSnapshots: [],
      historicalQuotes: atTodaysPrices(currentMonth),
      now: new Date(now.getFullYear(), now.getMonth() + 1, 1, 12),
      targetMonth: currentMonth,
    }).snapshot!;

    expect(repriced.investedValue).toBe(latest.investedValue);
    expect(repriced.cashValue).toBe(latest.cashValue);
    expect(repriced.portfolioValue).not.toBe(latest.portfolioValue);
    // This month's Cash: 70,000 + 10,000 added less 30,000 taken out.
    expect(today.cashValue - latest.cashValue).toBe(50000);
    expect(today.portfolioValue - repriced.portfolioValue).toBe(50000);
    expect(today.investedValue).toBe(latest.investedValue);
  });

  it("keeps the sparse history shape", () => {
    const state = seedOn(loadDates[0], { sparseHistory: true });
    const months = state.monthlySnapshots.map((snapshot) => snapshot.month);

    expect(months).toHaveLength(6);
    expect(months).not.toContain("2026-10");
    expect(state.monthlySnapshots.at(-1)).toMatchObject({
      generated: { confidence: "provisional" },
      month: "2026-11",
    });
  });

  it("refuses histories only the fixed fixture has", () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });

    expect(() => seedVisualQaPortfolio(store, { dates: "relative", longHistory: true })).toThrow("fixed fixture");
    expect(() => seedVisualQaPortfolio(store, { dates: "relative", historyMonths: 120 })).toThrow("fixed fixture");
  });
});
