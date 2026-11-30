import { buildCapitalGainsReport, estimateCapitalGainsTax } from "@/src/domain/capitalGains";
import type { Asset, Trade } from "@/src/types";

// Synthetic holdings only.
const stock: Asset = { id: "stk", name: "Synthetic Industries", symbol: "SYN", ticker: "SYN.NS", currency: "INR",
  assetClass: "stock", exchange: "NSE", isin: "INE000S01010", taxCategory: "listedEquity" };
const debt: Asset = { id: "debt", name: "Synthetic Short Duration", symbol: "SYNDEBT", ticker: "SYNDEBT", currency: "INR",
  assetClass: "debt", instrumentType: "mutualFund", taxCategory: "debtFund" };
const gold: Asset = { id: "gold", name: "Synthetic Gold ETF", symbol: "SYNGOLD", ticker: "SYNGOLD.NS", currency: "INR",
  assetClass: "etf", instrumentType: "etf", exchange: "NSE", sectorType: "commodities", taxCategory: "otherFund" };
const coin: Asset = { id: "coin", name: "Synthetic Coin", symbol: "SYC", ticker: "syc", currency: "INR", assetClass: "crypto",
  exchange: "CRYPTO", taxCategory: "crypto" };
const coin2: Asset = { ...coin, id: "coin2", name: "Other Coin", ticker: "oc" };
const stock2: Asset = { ...stock, id: "stk2", name: "Other Synthetic", ticker: "OSYN.NS", isin: "INE000S01028" };

let next = 0;
const trade = (type: "buy" | "sell", assetId: string, date: string, quantity: number, price: number): Trade =>
  ({ id: `t${next += 1}`, assetId, type, date, quantity, pricePerUnit: price, totalValue: quantity * price } as Trade);

function estimate(trades: Trade[], slabRate?: number, year = 2025) {
  const report = buildCapitalGainsReport({
    assets: [stock, stock2, debt, gold, coin, coin2], trades, openingPositions: [], financialYearStart: year, through: "2026-11-30",
  });
  if (report.status !== "ready") throw new Error("unsupported");
  return estimateCapitalGainsTax(report, slabRate);
}

describe("tax estimate (#926)", () => {
  it("taxes long-term equity above the exemption at 12.5% and short-term at 20%", () => {
    const result = estimate([
      trade("buy", "stk", "2023-01-10", 1000, 100), trade("sell", "stk", "2025-06-10", 1000, 300),
      trade("buy", "stk", "2025-05-01", 10, 100), trade("sell", "stk", "2025-09-01", 10, 200),
    ]);
    expect(result.lines.map((line) => [line.kind, line.taxable, line.rate, line.tax])).toEqual([
      ["equityShort", 1000, 20, 200],
      ["equityLong", 75_000, 12.5, 9375],
    ]);
    expect(result).toMatchObject({ total: 9575, complete: true });
  });

  it("shows nothing below the exemption, or for a net loss", () => {
    expect(estimate([trade("buy", "stk", "2023-01-10", 10, 100), trade("sell", "stk", "2025-06-10", 10, 300)]).lines).toEqual([]);
    expect(estimate([trade("buy", "stk", "2025-05-01", 10, 100), trade("sell", "stk", "2025-09-01", 10, 50)]))
      .toEqual({ lines: [], total: 0, complete: true });
  });

  it("uses the rates in force before 23 July 2024, putting the exemption against the higher rate first", () => {
    const result = estimate([
      trade("buy", "stk", "2022-01-10", 2000, 100),
      trade("sell", "stk", "2024-06-10", 1000, 200), trade("sell", "stk", "2024-09-10", 1000, 200),
      trade("buy", "stk2", "2024-05-01", 10, 100), trade("sell", "stk2", "2024-06-01", 10, 200),
    ], undefined, 2024);
    expect(result.lines.map((line) => [line.kind, line.taxable, line.rate, line.tax])).toEqual([
      ["equityShort", 1000, 15, 150],
      // 1,00,000 at 12.5% is fully exempt; the remaining 25,000 of exemption comes off the 10% gains.
      ["equityLong", 75_000, 10, 7500],
    ]);
  });

  it("taxes crypto gains at 30% without setting off losses", () => {
    const result = estimate([
      trade("buy", "coin", "2024-01-01", 1, 1000), trade("sell", "coin", "2025-06-01", 1, 5000),
      trade("buy", "coin2", "2024-01-01", 1, 3000), trade("sell", "coin2", "2025-06-01", 1, 1000),
    ]);
    expect(result.lines).toEqual([expect.objectContaining({ kind: "crypto", taxable: 4000, rate: 30, tax: 1200 })]);
  });

  it("leaves slab-rate gains unestimated until a slab rate is chosen", () => {
    const trades = [trade("buy", "debt", "2024-01-01", 100, 10), trade("sell", "debt", "2025-06-01", 100, 15)];
    expect(estimate(trades)).toEqual({
      lines: [expect.objectContaining({ kind: "slab", taxable: 500, rate: null, tax: null })], total: 0, complete: false,
    });
    expect(estimate(trades, 30)).toMatchObject({ lines: [expect.objectContaining({ rate: 30, tax: 150 })], total: 150, complete: true });
  });

  it("taxes long-term gold at 12.5% and short-term gold at the slab rate", () => {
    const result = estimate([
      trade("buy", "gold", "2023-01-02", 10, 50), trade("sell", "gold", "2025-08-01", 10, 70),
      trade("buy", "gold", "2025-05-02", 10, 50), trade("sell", "gold", "2025-09-01", 10, 60),
    ], 20);
    expect(result.lines.map((line) => [line.kind, line.taxable, line.rate, line.tax])).toEqual([
      ["otherLong", 200, 12.5, 25],
      ["slab", 100, 20, 20],
    ]);
  });
});
