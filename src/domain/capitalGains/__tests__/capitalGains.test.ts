import {
  addMonths, buildCapitalGainsReport, financialYearRange, isLongTerm, suggestTaxCategory, type CapitalGainsInput,
} from "@/src/domain/capitalGains";
import type { Asset, OpeningPosition, StockSplitEvent, Trade } from "@/src/types";

// Synthetic holdings only.
const stock: Asset = { id: "stk", name: "Synthetic Industries", symbol: "SYN", ticker: "SYN.NS", currency: "INR",
  assetClass: "stock", exchange: "NSE", isin: "INE000S01010" };
const fund: Asset = { id: "fund", name: "Synthetic Flexi Cap", symbol: "SYNFLEXI", ticker: "SYNFLEXI", currency: "INR",
  assetClass: "etf", instrumentType: "mutualFund" };
const debt: Asset = { id: "debt", name: "Synthetic Short Duration", symbol: "SYNDEBT", ticker: "SYNDEBT", currency: "INR",
  assetClass: "debt", instrumentType: "mutualFund" };
const gold: Asset = { id: "gold", name: "Synthetic Gold ETF", symbol: "SYNGOLD", ticker: "SYNGOLD.NS", currency: "INR",
  assetClass: "etf", instrumentType: "etf", exchange: "NSE", sectorType: "commodities" };
const coin: Asset = { id: "coin", name: "Synthetic Coin", symbol: "SYC", ticker: "syc", currency: "INR", assetClass: "crypto", exchange: "CRYPTO" };

let next = 0;
const buy = (assetId: string, date: string, quantity: number, price: number, extra: Partial<Trade> = {}): Trade =>
  ({ id: `b${next += 1}`, assetId, type: "buy", date, quantity, pricePerUnit: price, totalValue: quantity * price, ...extra } as Trade);
const sell = (assetId: string, date: string, quantity: number, price: number, extra: Partial<Trade> = {}): Trade =>
  ({ id: `s${next += 1}`, assetId, type: "sell", date, quantity, pricePerUnit: price, totalValue: quantity * price, ...extra } as Trade);

function report(trades: Trade[], overrides: Partial<CapitalGainsInput> = {}) {
  const result = buildCapitalGainsReport({
    assets: [stock, fund, debt, gold, coin], trades, openingPositions: [], financialYearStart: 2025, through: "2026-11-30", ...overrides,
  });
  if (result.status !== "ready") throw new Error("unsupported");
  return result;
}

describe("capital gains rules (#900)", () => {
  it("is long-term only after the anniversary, clamping 29 February", () => {
    expect(isLongTerm("2024-01-15", "2025-01-15", 12)).toBe(false);
    expect(isLongTerm("2024-01-15", "2025-01-16", 12)).toBe(true);
    expect(addMonths("2024-02-29", 12)).toBe("2025-02-28");
    expect(isLongTerm("2024-02-29", "2025-02-28", 12)).toBe(false);
    expect(isLongTerm("2024-02-29", "2025-03-01", 12)).toBe(true);
  });

  it("labels the year and starts at FY 2024-25", () => {
    expect(financialYearRange(2025)).toMatchObject({ from: "2025-04-01", to: "2026-03-31", label: "FY 2025-26" });
    expect(financialYearRange(2026).label).toBe("Tax year 2026-27");
    expect(buildCapitalGainsReport({ assets: [], trades: [], openingPositions: [], financialYearStart: 2023, through: "2026-11-30" }).status)
      .toBe("unsupported");
  });

  it("suggests a category from what CogVest knows, and nothing for accounts that aren't capital gains", () => {
    expect(suggestTaxCategory(stock)).toBe("listedEquity");
    expect(suggestTaxCategory(fund)).toBe("equityFund");
    expect(suggestTaxCategory({ ...fund, instrumentType: "arbitrageFund" })).toBe("equityFund");
    expect(suggestTaxCategory(debt)).toBe("debtFund");
    expect(suggestTaxCategory({ ...fund, instrumentType: "liquidFund" })).toBe("debtFund");
    expect(suggestTaxCategory(gold)).toBe("otherFund");
    expect(suggestTaxCategory({ ...fund, international: true })).toBe("otherFund");
    // An unset flag falls back to the name; a saved "not international" wins (#929).
    const overseas = { ...fund, name: "Synthetic S and P 500 Index Fund" };
    expect(suggestTaxCategory(overseas)).toBe("otherFund");
    expect(suggestTaxCategory({ ...overseas, international: false })).toBe("equityFund");
    expect(suggestTaxCategory(coin)).toBe("crypto");
    expect(suggestTaxCategory({ ...debt, instrumentType: "ppf" })).toBeNull();
    expect(suggestTaxCategory({ ...debt, instrumentType: "fixedDeposit" })).toBeNull();
    expect(suggestTaxCategory({ ...stock, currency: "USD" })).toBeNull();
  });
});

describe("FIFO matching (#900)", () => {
  it("matches a partial sale to the oldest lots first, across two lots", () => {
    const result = report([
      buy("stk", "2024-01-10", 10, 100), buy("stk", "2025-01-10", 10, 150), sell("stk", "2025-06-10", 15, 200),
    ]);
    const [sale] = result.sales;
    expect(sale.lots.map((lot) => [lot.acquiredOn, lot.quantity, lot.costUsed, lot.saleValue, lot.gain, lot.term, lot.rate])).toEqual([
      ["2024-01-10", 10, 1000, 2000, 1000, "long", "12.5% above the yearly exemption"],
      ["2025-01-10", 5, 750, 1000, 250, "short", "20%"],
    ]);
    expect(result.totals).toEqual([{ category: "listedEquity",
      short: { gains: 250, losses: 0, net: 250 }, long: { gains: 1000, losses: 0, net: 1000 }, noTerm: { gains: 0, losses: 0, net: 0 } }]);
  });

  it("continues FIFO from where an earlier sale stopped", () => {
    const result = report([
      buy("stk", "2023-01-10", 10, 100), buy("stk", "2024-01-10", 10, 120),
      sell("stk", "2024-05-01", 6, 130), sell("stk", "2025-05-01", 6, 140),
    ]);
    expect(result.sales).toHaveLength(1);
    expect(result.sales[0].lots.map((lot) => [lot.acquiredOn, lot.quantity])).toEqual([["2023-01-10", 4], ["2024-01-10", 2]]);
  });

  it("counts a loss, and gains and losses separately", () => {
    const result = report([buy("stk", "2025-04-02", 10, 100), sell("stk", "2025-05-02", 4, 90), sell("stk", "2025-06-02", 6, 120)]);
    expect(result.totals[0].short).toEqual({ gains: 120, losses: -40, net: 80 });
  });

  it("adds buy fees to cost and takes sale fees from value, leaving out imported taxes", () => {
    const provenance = (fees: number) => ({ importBatchId: "i", originalRowNumber: 1, sourceFormat: "synthetic", sourceVersion: "1", fees, taxes: 9 });
    const result = report([
      buy("stk", "2025-04-02", 10, 100, { fees: 5, importProvenance: provenance(2) } as Partial<Trade>),
      sell("stk", "2025-08-02", 10, 110, { importProvenance: provenance(3) } as Partial<Trade>),
    ]);
    expect(result.sales[0].lots[0]).toMatchObject({ costUsed: 1007, saleValue: 1097, gain: 90 });
  });

  it("only reports sales inside the year, on both boundaries", () => {
    const trades = [buy("stk", "2024-01-01", 30, 100), sell("stk", "2025-03-31", 10, 110), sell("stk", "2025-04-01", 10, 110),
      sell("stk", "2026-03-31", 5, 110), sell("stk", "2026-04-01", 5, 110)];
    expect(report(trades).sales.map((sale) => sale.soldOn)).toEqual(["2025-04-01", "2026-03-31"]);
  });

  it("uses the rates in force on the sale date across 23 July 2024", () => {
    const result = report([buy("stk", "2024-04-02", 20, 100), sell("stk", "2024-07-22", 10, 110), sell("stk", "2024-07-23", 10, 110)],
      { financialYearStart: 2024 });
    expect(result.sales.map((sale) => sale.lots[0].rate)).toEqual(["15%", "20%"]);
    expect(result.equityLongTerm.exemption).toBe(125000);
  });

  it("lists a sale of more units than were bought, without a gain", () => {
    const [sale] = report([buy("stk", "2025-04-02", 5, 100), sell("stk", "2025-05-02", 8, 110)]).sales;
    expect(sale.status).toBe("oversold");
    expect(sale.lots.every((lot) => lot.status === "needsReview" && lot.gain === null)).toBe(true);
  });

  it("lists a transfer out without a sale value", () => {
    const transfer = { id: "t1", assetId: "stk", type: "transferOut", date: "2025-05-02", quantity: 5 } as Trade;
    const result = report([buy("stk", "2025-04-02", 5, 100), transfer]);
    expect(result.sales[0]).toMatchObject({ status: "transferOut" });
    expect(result.totals).toEqual([]);
  });
});

describe("opening positions (#900)", () => {
  const opening = (date: string | null): OpeningPosition => ({
    id: "op", assetId: "stk", averageCostPrice: 80, date, quantity: 10, measuredAsOf: "2024-03-31",
  });

  it("uses a dated opening position as one lot at its date and average cost", () => {
    const [sale] = report([sell("stk", "2025-05-02", 4, 100)], { openingPositions: [opening("2022-06-01")] }).sales;
    expect(sale.lots).toEqual([expect.objectContaining({ source: "opening", acquiredOn: "2022-06-01", costUsed: 320, gain: 80, term: "long" })]);
  });

  it("asks for a date instead of guessing one, and leaves it out of the totals", () => {
    const result = report([sell("stk", "2025-05-02", 4, 100)], { openingPositions: [opening(null)] });
    expect(result.sales[0]).toMatchObject({ status: "partial", lots: [expect.objectContaining({ status: "needsDate", gain: null })] });
    expect(result.totals).toEqual([]);
  });
});

describe("corporate actions (#900)", () => {
  const evidence = { url: "https://example.com/synthetic", publishedDate: "2024-01-01", verifiedDate: "2024-01-02" };
  const split: StockSplitEvent = { id: "syn-split", kind: "split", effectiveDate: "2024-09-02", oldIsin: "INE000S01010",
    newIsin: "INE000S01028", oldShares: 1, newShares: 2, evidence };
  const bonus: StockSplitEvent = { id: "syn-bonus", kind: "bonus", effectiveDate: "2024-09-02", creditedDate: "2024-09-04",
    oldIsin: "INE000S01010", newIsin: "INE000S01010", oldShares: 1, newShares: 1, evidence };

  it("keeps a lot's date and cost through a split", () => {
    const asset = { ...stock, stockSplits: [split] };
    const [sale] = report([buy("stk", "2024-01-10", 10, 100), sell("stk", "2025-05-02", 20, 60)], { assets: [asset] }).sales;
    expect(sale.lots).toEqual([expect.objectContaining({ acquiredOn: "2024-01-10", quantity: 20, costUsed: 1000, gain: 200, term: "long" })]);
  });

  it("adds bonus shares as a nil-cost lot acquired when credited, sold after the original lot", () => {
    const asset = { ...stock, stockSplits: [bonus] };
    const [sale] = report([buy("stk", "2024-01-10", 10, 100), sell("stk", "2025-05-02", 15, 60)], { assets: [asset] }).sales;
    expect(sale.lots.map((lot) => [lot.source, lot.acquiredOn, lot.quantity, lot.costUsed, lot.term])).toEqual([
      ["buy", "2024-01-10", 10, 1000, "long"], ["bonus", "2024-09-04", 5, 0, "short"],
    ]);
  });

  it("splits cost on a demerger and keeps the parent's purchase dates for the new shares", () => {
    const parent: Asset = { ...stock, id: "parent", isin: "INE002A01018", symbol: "PARENT", ticker: "PARENT.NS",
      demerger: { eventId: "RELIANCE-JIOFIN-2023-v1", childAssetId: "child" } };
    const child: Asset = { ...stock, id: "child", isin: "INE758E01017", symbol: "JIOFIN", ticker: "JIOFIN.NS" };
    const result = report([
      buy("parent", "2021-05-10", 10, 2000), buy("parent", "2023-06-10", 10, 2500), sell("child", "2025-05-02", 20, 300),
    ], { assets: [child, parent] });
    const [sale] = result.sales;
    expect(sale.lots.map((lot) => [lot.source, lot.acquiredOn, lot.quantity, lot.costUsed])).toEqual([
      ["demerger", "2021-05-10", 10, 936], ["demerger", "2023-06-10", 10, 1170],
    ]);
  });
});

describe("31 January 2018 rule (#900)", () => {
  const trades = (price: number) => [buy("stk", "2016-05-10", 10, 100), sell("stk", "2025-05-02", 10, price)];

  it("uses the cost when it is above the 31 January 2018 value", () => {
    const [sale] = report(trades(300), { jan2018Prices: { stk: 90 } }).sales;
    expect(sale.lots[0]).toMatchObject({ jan2018Value: 900, costUsed: 1000, gain: 2000 });
  });

  it("uses the 31 January 2018 value when it is between cost and sale value", () => {
    const [sale] = report(trades(300), { jan2018Prices: { stk: 150 } }).sales;
    expect(sale.lots[0]).toMatchObject({ jan2018Value: 1500, costUsed: 1500, gain: 1500 });
  });

  it("uses the sale value when the 31 January 2018 value is above it, so there's no loss", () => {
    const [sale] = report(trades(120), { jan2018Prices: { stk: 150 } }).sales;
    expect(sale.lots[0]).toMatchObject({ costUsed: 1200, gain: 0 });
  });

  it("asks for the value when no close is available", () => {
    const result = report(trades(300));
    expect(result.sales[0].lots[0].status).toBe("needsJan2018Value");
    expect(result.totals).toEqual([]);
  });

  it("values the units held on 31 January 2018, before a later split", () => {
    const evidence = { url: "https://example.com/synthetic", publishedDate: "2020-01-01", verifiedDate: "2020-01-02" };
    const split: StockSplitEvent = { id: "syn-split-2020", kind: "split", effectiveDate: "2020-03-02", oldIsin: "INE000S01010",
      newIsin: "INE000S01028", oldShares: 1, newShares: 2, evidence };
    const [sale] = report([buy("stk", "2016-05-10", 10, 100), sell("stk", "2025-05-02", 20, 100)],
      { assets: [{ ...stock, stockSplits: [split] }], jan2018Prices: { stk: 150 } }).sales;
    expect(sale.lots[0]).toMatchObject({ quantity: 20, jan2018Value: 1500, costUsed: 1500, gain: 500 });
  });

  it("does not apply to debt funds", () => {
    const [sale] = report([buy("debt", "2016-05-10", 10, 100), sell("debt", "2025-05-02", 10, 300)], { jan2018Prices: { debt: 150 } }).sales;
    expect(sale.lots[0]).toMatchObject({ costUsed: 1000, gain: 2000 });
    expect(sale.lots[0].jan2018Value).toBeUndefined();
  });
});

describe("categories (#900)", () => {
  it("treats debt units bought from 1 April 2023 as short-term, and older ones by 24 months", () => {
    const result = report([
      buy("debt", "2023-03-31", 10, 100), buy("debt", "2023-04-01", 10, 100), sell("debt", "2025-06-01", 20, 120),
    ]);
    expect(result.sales[0].lots.map((lot) => [lot.acquiredOn, lot.term, lot.rate])).toEqual([
      ["2023-03-31", "long", "12.5%"], ["2023-04-01", "short", "Slab rate"],
    ]);
  });

  it("treats gold units bought from April 2023 as specified only for sales before 1 April 2025", () => {
    const trades = [buy("gold", "2022-01-10", 10, 50), buy("gold", "2024-01-10", 20, 60),
      sell("gold", "2025-03-03", 15, 70), sell("gold", "2025-06-02", 15, 80)];
    const before = report(trades, { financialYearStart: 2024 }).sales[0];
    expect(before.lots.map((lot) => [lot.acquiredOn, lot.term, lot.rate])).toEqual([
      ["2022-01-10", "long", "12.5%"], ["2024-01-10", "short", "Slab rate"],
    ]);
    const after = report(trades).sales[0];
    expect(after.lots.map((lot) => [lot.acquiredOn, lot.quantity, lot.term, lot.status])).toEqual([["2024-01-10", 15, "long", "ok"]]);
  });

  it("uses 24 months for unlisted non-equity fund units, such as a gold fund of funds", () => {
    const fof: Asset = { ...fund, id: "fof", sectorType: "commodities" };
    const result = report([buy("fof", "2024-01-10", 10, 10), sell("fof", "2025-06-02", 5, 12), sell("fof", "2026-02-02", 5, 12)],
      { assets: [fof] });
    expect(result.sales.map((sale) => sale.lots[0].term)).toEqual(["short", "long"]);
  });

  it("gives crypto no term and a flat rate", () => {
    const [sale] = report([buy("coin", "2020-01-01", 1, 1000), sell("coin", "2025-06-01", 1, 5000)]).sales;
    expect(sale.lots[0]).toMatchObject({ term: null, rate: "30% flat", gain: 4000 });
  });

  it("uses the category saved on the asset as confirmed", () => {
    const [sale] = report([buy("fund", "2023-06-01", 10, 100), sell("fund", "2025-06-01", 10, 120)],
      { assets: [{ ...fund, taxCategory: "debtFund" }] }).sales;
    expect(sale).toMatchObject({ category: "debtFund", categorySource: "confirmed" });
  });

  it("uses a confirmed category over the suggestion", () => {
    const [sale] = report([buy("fund", "2023-06-01", 10, 100), sell("fund", "2025-06-01", 10, 120)],
      { confirmedCategories: { fund: "debtFund" } }).sales;
    expect(sale).toMatchObject({ category: "debtFund", categorySource: "confirmed", lots: [expect.objectContaining({ term: "short" })] });
  });

  it("totals long-term equity across shares and equity funds against the yearly exemption", () => {
    const result = report([
      buy("stk", "2023-01-01", 100, 1000), sell("stk", "2025-06-01", 100, 2000),
      buy("fund", "2023-01-01", 100, 100), sell("fund", "2025-06-01", 100, 400),
    ]);
    expect(result.equityLongTerm).toEqual({ net: 130000, exemption: 125000, aboveExemption: 5000 });
  });

  it("lists sales it doesn't cover", () => {
    const usd: Asset = { ...stock, id: "usd", currency: "USD" };
    const bond: Asset = { ...debt, id: "bond", instrumentType: "bond" };
    const result = report([buy("usd", "2025-04-02", 1, 10), sell("usd", "2025-05-02", 1, 12), buy("bond", "2025-04-02", 1, 10),
      sell("bond", "2025-05-02", 1, 12)], { assets: [usd, bond] });
    expect(result.issues.map((issue) => [issue.assetId, issue.reason])).toEqual([["usd", "foreignCurrency"], ["bond", "notCovered"]]);
    expect(result.sales).toEqual([]);
  });
});
