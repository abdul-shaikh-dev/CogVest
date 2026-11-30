import { buildUnrealisedGains, type UnrealisedInput } from "@/src/domain/capitalGains";
import type { Asset, OpeningPosition, Trade } from "@/src/types";

// Synthetic holdings only.
const stock: Asset = { id: "stk", name: "Synthetic Industries", symbol: "SYN", ticker: "SYN.NS", currency: "INR",
  assetClass: "stock", exchange: "NSE", isin: "INE000S01010" };
const debt: Asset = { id: "debt", name: "Synthetic Short Duration", symbol: "SYNDEBT", ticker: "SYNDEBT", currency: "INR",
  assetClass: "debt", instrumentType: "mutualFund" };
const coin: Asset = { id: "coin", name: "Synthetic Coin", symbol: "SYC", ticker: "syc", currency: "INR", assetClass: "crypto", exchange: "CRYPTO" };
const usStock: Asset = { id: "us", name: "Synthetic Corp", symbol: "SYNC", ticker: "SYNC", currency: "USD", assetClass: "stock" };
const ppf: Asset = { id: "ppf", name: "Synthetic PPF", symbol: "PPF", ticker: "PPF", currency: "INR", assetClass: "debt", instrumentType: "ppf" };

let next = 0;
const buy = (assetId: string, date: string, quantity: number, price: number): Trade =>
  ({ id: `b${next += 1}`, assetId, type: "buy", date, quantity, pricePerUnit: price, totalValue: quantity * price } as Trade);
const sell = (assetId: string, date: string, quantity: number, price: number): Trade =>
  ({ id: `s${next += 1}`, assetId, type: "sell", date, quantity, pricePerUnit: price, totalValue: quantity * price } as Trade);

function unrealised(trades: Trade[], overrides: Partial<UnrealisedInput> = {}) {
  return buildUnrealisedGains({
    assets: [stock, debt, coin, usStock, ppf], trades, openingPositions: [], asOf: "2026-11-30",
    prices: { stk: 200, debt: 15, coin: 50 }, ...overrides,
  });
}

describe("unrealised gains (#925)", () => {
  it("values the lots left after FIFO sales at today's price, with term and the date each turns long-term", () => {
    const result = unrealised([
      buy("stk", "2024-01-10", 10, 100), buy("stk", "2026-03-15", 10, 150), sell("stk", "2025-06-10", 4, 180),
    ]);
    const [holding] = result.holdings;
    expect(holding.lots.map((lot) => [lot.acquiredOn, lot.quantity, lot.costUsed, lot.value, lot.gain, lot.term, lot.longTermFrom])).toEqual([
      ["2024-01-10", 6, 600, 1200, 600, "long", null],
      ["2026-03-15", 10, 1500, 2000, 500, "short", "2027-03-16"],
    ]);
    expect(result.totals).toEqual([{ category: "listedEquity",
      short: { gains: 500, losses: 0, net: 500 }, long: { gains: 600, losses: 0, net: 600 }, noTerm: { gains: 0, losses: 0, net: 0 } }]);
  });

  it("leaves out holdings sold in full", () => {
    expect(unrealised([buy("stk", "2024-01-10", 10, 100), sell("stk", "2025-06-10", 10, 180)]).holdings).toEqual([]);
  });

  it("counts an unrealised loss", () => {
    const result = unrealised([buy("stk", "2026-01-10", 10, 250)]);
    expect(result.holdings[0].lots[0]).toMatchObject({ gain: -500, term: "short" });
    expect(result.totals[0].short).toEqual({ gains: 0, losses: -500, net: -500 });
  });

  it("asks for a price instead of guessing a value, and leaves the lot out of the totals", () => {
    const result = unrealised([buy("stk", "2024-01-10", 10, 100)], { prices: {} });
    expect(result.holdings[0]).toMatchObject({ price: null, lots: [expect.objectContaining({ status: "needsPrice", gain: null })] });
    expect(result.totals).toEqual([]);
  });

  it("asks for a date for an undated opening position", () => {
    const opening: OpeningPosition = { id: "op", assetId: "stk", averageCostPrice: 80, date: null, quantity: 10, measuredAsOf: "2024-03-31" };
    const result = unrealised([], { openingPositions: [opening] });
    expect(result.holdings[0].lots[0]).toMatchObject({ source: "opening", status: "needsDate", gain: null });
  });

  it("applies the 31 January 2018 rule with today's value, and asks for the close when it's missing", () => {
    const trades = [buy("stk", "2016-05-10", 10, 100)];
    expect(unrealised(trades, { jan2018Prices: { stk: 150 } }).holdings[0].lots[0])
      .toMatchObject({ jan2018Value: 1500, costUsed: 1500, gain: 500, term: "long" });
    expect(unrealised(trades, { jan2018Prices: { stk: 150 }, prices: { stk: 120 } }).holdings[0].lots[0])
      .toMatchObject({ costUsed: 1200, gain: 0 });
    expect(unrealised(trades).holdings[0].lots[0].status).toBe("needsJan2018Value");
  });

  it("keeps debt units bought from April 2023 short-term with no date to turn long-term", () => {
    const lot = unrealised([buy("debt", "2023-06-01", 100, 10)]).holdings[0].lots[0];
    expect(lot).toMatchObject({ term: "short", longTermFrom: null, gain: 500 });
  });

  it("gives crypto no term", () => {
    const result = unrealised([buy("coin", "2024-01-01", 10, 20)]);
    expect(result.holdings[0].lots[0]).toMatchObject({ term: null, longTermFrom: null, gain: 300 });
    expect(result.totals[0].noTerm.net).toBe(300);
  });

  it("works out the exemption left after this year's realised long-term equity gains", () => {
    const result = unrealised([
      buy("stk", "2023-01-10", 1000, 100), sell("stk", "2026-05-10", 500, 200), sell("stk", "2025-05-10", 100, 300),
    ]);
    expect(result.equity).toEqual({ unrealisedLongTermNet: 40_000, realisedLongTermNet: 50_000, exemption: 125_000, exemptionLeft: 75_000 });
    const used = unrealised([buy("stk", "2023-01-10", 1000, 100), sell("stk", "2026-05-10", 900, 300)]);
    expect(used.equity.exemptionLeft).toBe(0);
    const loss = unrealised([buy("stk", "2023-01-10", 1000, 100), sell("stk", "2026-05-10", 500, 50)]);
    expect(loss.equity.exemptionLeft).toBe(125_000);
  });

  it("notes foreign holdings still held, but not accounts that aren't capital gains", () => {
    const result = unrealised([buy("us", "2024-01-10", 5, 100), buy("ppf", "2024-04-01", 1, 50_000)]);
    expect(result.issues).toEqual([expect.objectContaining({ assetId: "us", reason: "foreignCurrency" })]);
    expect(unrealised([buy("us", "2024-01-10", 5, 100), sell("us", "2025-01-10", 5, 120)]).issues).toEqual([]);
  });
});
