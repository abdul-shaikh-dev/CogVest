import type { DayChangeHolding } from "@/src/domain/dayChange";
import {
  matchesHoldingType,
  sortHoldingReviewItems,
  type HoldingReviewItem,
} from "@/src/features/holdings/holdingsReview";
import {
  formatHoldingWeight,
  formatQuantity,
  formatSignedCompactINR,
  getFilterButtonText,
  getFilterCounts,
  getFilterLabel,
  getListOrderText,
  getAvailableTypes,
  getSortLabel,
  getTypeLabel,
  hasFilterChanges,
  getHoldingRowAccessibilityLabel,
  getHoldingRowIdentity,
  getHoldingsListFootnote,
  getHoldingsSubtitle,
  getHoldingTodayChange,
  getQuoteStatus,
  isRawIsin,
} from "@/src/features/holdings/holdingsViewModel";
import type { QuoteFreshnessSummary } from "@/src/services/quotes";
import type { Asset } from "@/src/types";

const asset: Asset = {
  assetClass: "stock",
  currency: "INR",
  id: "asset",
  instrumentType: "stock",
  name: "Example Industries",
  symbol: "EXAMPLE",
  ticker: "EXAMPLE.NS",
};

function reviewItem({
  allocationPct = 10,
  itemAsset = asset,
  pnl = 20,
}: { allocationPct?: number; itemAsset?: Asset; pnl?: number | null } = {}): HoldingReviewItem {
  return {
    allocationPct,
    initialAllocationPct: allocationPct,
    holding: {
      asset: itemAsset,
      averageCostPrice: 100,
      currentPrice: 120,
      currentValue: 1200,
      totalInvested: 1000,
      totalUnits: 10,
      unrealisedPnL: pnl,
      unrealisedPnLPct: pnl === null ? null : pnl / 10,
      valuation: {
        asOf: "2026-08-01T00:00:00.000Z",
        currency: "INR",
        price: 120,
        source: "yahoo",
        status: "fetched",
      },
    },
  };
}

const freshness = (
  overrides: Partial<QuoteFreshnessSummary> = {},
): QuoteFreshnessSummary => ({
  current: 2,
  manual: 0,
  missing: 0,
  stale: 0,
  status: "current",
  total: 2,
  ...overrides,
});

describe("holdings subtitle", () => {
  it("counts market positions and adds PPF and EPF only when present", () => {
    expect(
      getHoldingsSubtitle({ epfAccounts: 0, marketPositions: 1, ppfRecords: 0 }),
    ).toBe("1 market position");
    expect(
      getHoldingsSubtitle({ epfAccounts: 2, marketPositions: 3, ppfRecords: 1 }),
    ).toBe("3 market positions · PPF 1 · EPF 2");
    expect(
      getHoldingsSubtitle({ epfAccounts: 0, fixedDeposits: 2, marketPositions: 0, ppfRecords: 0 }),
    ).toBe("0 market positions · FD 2");
  });
});

describe("quote status", () => {
  it("puts a failed save ahead of the refresh counts (#717)", () => {
    const status = getQuoteStatus({
      failed: 1, isRefreshing: false, quoteFreshness: freshness(), refreshError: "Prices were fetched but not saved.", timedOut: 0,
    });
    expect(status).toMatchObject({ prominent: true, title: "Prices not saved" });
    expect(status.detail).toContain("Prices were fetched but not saved.");
  });

  it("reports a partial refresh while saved prices remain usable", () => {
    const status = getQuoteStatus({
      failed: 1,
      isRefreshing: false,
      quoteFreshness: freshness({ current: 1, missing: 1 }),
      timedOut: 1,
    });
    expect(status.title).toBe("Refresh partially completed");
    expect(status.detail).toContain("1 failed · 1 timed out");
    expect(status.prominent).toBe(true);
  });

  it("reports a failed refresh when no usable price exists", () => {
    const status = getQuoteStatus({
      failed: 2,
      isRefreshing: false,
      quoteFreshness: freshness({ current: 0, missing: 2 }),
      timedOut: 0,
    });
    expect(status.title).toBe("Quote refresh failed");
    expect(status.detail).toContain("No usable prices are available.");
  });

  it("separates current, saved and missing coverage", () => {
    const base = { failed: 0, isRefreshing: false, timedOut: 0 };
    expect(getQuoteStatus({ ...base, quoteFreshness: freshness() }).title).toBe(
      "Prices up to date",
    );
    expect(
      getQuoteStatus({ ...base, quoteFreshness: freshness({ status: "stale" }) })
        .title,
    ).toBe("Using saved prices");
    expect(
      getQuoteStatus({ ...base, quoteFreshness: freshness({ missing: 1 }) }),
    ).toMatchObject({ prominent: true, title: "Price coverage needs attention" });
    expect(
      getQuoteStatus({ ...base, quoteFreshness: freshness({ status: "empty" }) })
        .title,
    ).toBe("No holdings to price");
    expect(
      getQuoteStatus({ ...base, isRefreshing: true, quoteFreshness: freshness() })
        .title,
    ).toBe("Refreshing quotes...");
  });
});

describe("holding filters", () => {
  it("counts break-even as a winner and hides high allocation without prices", () => {
    const items = [
      reviewItem({ allocationPct: 60, pnl: 0 }),
      reviewItem({ allocationPct: 5, pnl: -10 }),
      reviewItem({ allocationPct: 35, pnl: null }),
    ];
    expect(getFilterCounts(items, true)).toEqual({
      all: 3,
      "high-allocation": 2,
      losers: 1,
      winners: 1,
    });
    expect(getFilterCounts(items, false)["high-allocation"]).toBe(0);
  });

  it("labels filters and types for display", () => {
    expect(getFilterLabel("high-allocation")).toBe("High allocation");
    expect(getFilterLabel("winners")).toBe("Winners");
    expect(getTypeLabel("mutual-funds")).toBe("Mutual funds");
    expect(getTypeLabel("etfs")).toBe("ETFs");
  });

  it("names the active result on the button and the order in the heading (#860)", () => {
    expect(getFilterButtonText("all")).toBe("Filter");
    expect(getFilterButtonText("losers")).toBe("Filter · Losers");
    expect(getListOrderText("value")).toBe("Value order");
    expect(getListOrderText("pnl-pct")).toBe("P&L % order");
    expect(getSortLabel("name")).toBe("Name");
  });

  it("offers Clear only once the result or order has changed (#860)", () => {
    expect(hasFilterChanges("all", "value")).toBe(false);
    expect(hasFilterChanges("losers", "value")).toBe(true);
    expect(hasFilterChanges("all", "name")).toBe(true);
  });

  it("leaves out types with no holdings unless one is the current choice (#860)", () => {
    expect(getAvailableTypes([reviewItem()], "all")).toEqual(["all", "stocks"]);
    expect(getAvailableTypes([reviewItem()], "crypto")).toEqual(["all", "stocks", "crypto"]);
  });
});

describe("holding types (#860)", () => {
  const typed = (overrides: Partial<Asset>): Asset => ({ ...asset, instrumentType: undefined, ...overrides });

  it("goes by instrument for stocks, funds and ETFs, and by class for Debt and Crypto", () => {
    const debtFund = typed({ assetClass: "debt", instrumentType: "mutualFund" });
    expect(matchesHoldingType(debtFund, "mutual-funds")).toBe(true);
    expect(matchesHoldingType(debtFund, "debt")).toBe(true);
    expect(matchesHoldingType(debtFund, "stocks")).toBe(false);
    expect(matchesHoldingType(typed({ instrumentType: "arbitrageFund" }), "mutual-funds")).toBe(true);
    expect(matchesHoldingType(typed({ instrumentType: "liquidFund" }), "mutual-funds")).toBe(true);
    expect(matchesHoldingType(typed({ assetClass: "etf", instrumentType: "etf" }), "etfs")).toBe(true);
    expect(matchesHoldingType(typed({ assetClass: "crypto", instrumentType: "crypto" }), "crypto")).toBe(true);
    expect(matchesHoldingType(typed({ assetClass: "debt", instrumentType: "bond" }), "debt")).toBe(true);
  });

  it("falls back to the asset class when the instrument is missing or other", () => {
    expect(matchesHoldingType(typed({ assetClass: "stock" }), "stocks")).toBe(true);
    expect(matchesHoldingType(typed({ assetClass: "etf", instrumentType: "other" }), "etfs")).toBe(true);
    expect(matchesHoldingType(typed({ assetClass: "debt", instrumentType: "other" }), "stocks")).toBe(false);
  });
});

describe("holding sort (#860)", () => {
  const named = (name: string, allocationPct: number, pnl: number | null) =>
    reviewItem({ allocationPct, itemAsset: { ...asset, id: name, name }, pnl });
  const names = (items: HoldingReviewItem[]) => items.map((item) => item.holding.asset.name);
  // In value order, as the screen hands them over.
  const items = [named("beta", 20, 50), named("Alpha", 5, null), named("gamma", 40, -30), named("delta", 5, 50)];

  it("keeps value order as given", () => {
    expect(sortHoldingReviewItems(items, "value")).toBe(items);
  });

  it("sorts by weight and P&L %, high first, ties in value order and missing figures last", () => {
    expect(names(sortHoldingReviewItems(items, "weight"))).toEqual(["gamma", "beta", "Alpha", "delta"]);
    expect(names(sortHoldingReviewItems(items, "pnl-pct"))).toEqual(["beta", "delta", "gamma", "Alpha"]);
  });

  it("sorts names alphabetically, ignoring case", () => {
    expect(names(sortHoldingReviewItems(items, "name"))).toEqual(["Alpha", "beta", "delta", "gamma"]);
  });

  it("puts holdings awaiting a price last in weight order", () => {
    const pending = named("pending", 90, null);
    pending.holding.valuation = { ...pending.holding.valuation, status: "pending" } as typeof pending.holding.valuation;
    expect(names(sortHoldingReviewItems([pending, ...items], "weight"))[4]).toBe("pending");
  });
});

describe("holding row formatting", () => {
  it("formats quantities, signed amounts and small weights", () => {
    expect(formatQuantity(12)).toBe("12");
    expect(formatQuantity(1.25)).toBe("1.25");
    expect(formatSignedCompactINR(500)).toMatch(/^\+/);
    expect(formatSignedCompactINR(-500)).not.toMatch(/^\+/);
    expect(formatHoldingWeight(0.04)).toBe("<0.1%");
    expect(formatHoldingWeight(12.345)).toBe("12.3%");
  });

  it("hides raw ISIN symbols from the row identity", () => {
    expect(isRawIsin("ine000a01011")).toBe(true);
    expect(isRawIsin("EXAMPLE")).toBe(false);
    expect(getHoldingRowIdentity({ ...asset, symbol: "INE000A01011" })).not.toContain(
      "INE000A01011",
    );
    expect(getHoldingRowIdentity(asset)).toContain("EXAMPLE");
  });

  it("keeps masked values out of the row accessibility label", () => {
    const label = getHoldingRowAccessibilityLabel({
      identity: "EXAMPLE · Stock",
      item: reviewItem(),
      masked: true,
      minimal: false,
      weightAvailable: true,
    });
    expect(label).toContain("Current value hidden");
    expect(label).toContain("Invested value hidden");
    expect(label).not.toMatch(/1,200|1,000/);
    expect(label).toContain("Weight 10.0%");
  });

  it("leaves invested and P and L out in minimal mode", () => {
    const label = getHoldingRowAccessibilityLabel({
      identity: "EXAMPLE · Stock",
      item: reviewItem(),
      masked: false,
      minimal: true,
      weightAvailable: false,
    });
    expect(label).not.toContain("Invested");
    expect(label).not.toContain("P and L");
    expect(label).toContain("Weight unavailable");
  });
});

describe("today's change column (#901)", () => {
  const stock = (overrides: Partial<DayChangeHolding> = {}) => ({
    asset: { id: "syn", instrumentType: "stock" },
    currentValue: 110,
    dayChangeDate: "2026-11-27",
    dayChangePct: 10,
    valuation: { status: "fetched" },
    ...overrides,
  }) as DayChangeHolding;

  it("shows the change on the covered day, or a short reason", () => {
    expect(getHoldingTodayChange(stock(), { date: "2026-11-27", isToday: false })).toEqual({ amount: 10, kind: "value", percentage: 10 });
    expect(getHoldingTodayChange(stock(), { date: "2026-11-30", isToday: true })).toEqual({ kind: "note", text: "Not priced today" });
    expect(getHoldingTodayChange(stock({ asset: { id: "f", instrumentType: "mutualFund" } }), { date: "2026-11-30", isToday: true }))
      .toEqual({ kind: "note", text: "NAV after 9 pm" });
    expect(getHoldingTodayChange(stock(), null)).toEqual({ kind: "note", text: "—" });
  });

  it("explains what the column covers", () => {
    expect(getHoldingsListFootnote("overall", null)).toMatch(/^Returns are since investment/);
    expect(getHoldingsListFootnote("today", { date: "2026-11-27", isToday: false }))
      .toBe("No prices yet today. Showing Fri 27 Nov, the last trading day. Weight excludes cash and PPF.");
    expect(getHoldingsListFootnote("today", null)).toMatch(/^No day change yet/);
  });
});
