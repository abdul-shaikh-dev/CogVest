import { buildHoldingTerms } from "@/src/domain/capitalGains";
import type { Asset, OpeningPosition, Trade } from "@/src/types";

// Synthetic holdings only (#972).
const stock: Asset = {
  id: "bank", name: "Synthetic Bank", symbol: "SBNK", ticker: "SBNK.NS", currency: "INR",
  assetClass: "stock", instrumentType: "stock", exchange: "NSE",
};
const etf: Asset = {
  id: "etf", name: "Synthetic Nifty ETF", symbol: "SNIF", ticker: "SNIF.NS", currency: "INR",
  assetClass: "etf", instrumentType: "etf", exchange: "NSE",
};
const debt: Asset = {
  id: "liquid", name: "Synthetic Liquid Fund", symbol: "SLIQ", ticker: "SLIQ", currency: "INR",
  assetClass: "debt", instrumentType: "liquidFund",
};
const coin: Asset = {
  id: "coin", name: "Synthetic Coin", symbol: "SCN", ticker: "SCN-INR", currency: "INR", assetClass: "crypto",
};
let next = 0;
const buy = (assetId: string, date: string, quantity: number): Trade =>
  ({ id: `t${next += 1}`, assetId, type: "buy", date, quantity, pricePerUnit: 100, totalValue: quantity * 100 } as Trade);
const sell = (assetId: string, date: string, quantity: number): Trade =>
  ({ id: `t${next += 1}`, assetId, type: "sell", date, quantity, pricePerUnit: 120, totalValue: quantity * 120 } as Trade);

const asOf = "2026-12-06";

function terms(assets: Asset[], trades: Trade[], openingPositions: OpeningPosition[] = []) {
  return buildHoldingTerms({ assets, asOf, openingPositions, trades });
}

describe("holding terms from FIFO lots (#972)", () => {
  it("splits several purchases into long-term and short-term units, with the next date", () => {
    const report = terms([stock], [
      buy("bank", "2024-03-10", 50),
      buy("bank", "2026-03-12", 30),
      buy("bank", "2026-08-01", 8),
    ]);
    expect(report.holdings).toEqual([{
      assetId: "bank", category: "listedEquity", categorySource: "suggested", rule: { kind: "term", months: 12 },
      totalUnits: 88, longUnits: 50, shortUnits: 38, undatedUnits: 0, noTermUnits: 0, alwaysShortUnits: 0,
      nextLongTerm: { on: "2027-03-13", units: 30 }, allLongTermOn: "2027-08-02",
    }]);
  });

  it("sells the oldest units first", () => {
    const report = terms([stock], [
      buy("bank", "2024-03-10", 50),
      buy("bank", "2026-08-01", 20),
      sell("bank", "2026-09-01", 60),
    ]);
    // The 50 old units and 10 new ones are gone; 10 short-term units remain.
    expect(report.holdings[0]).toMatchObject({ totalUnits: 10, longUnits: 0, shortUnits: 10, nextLongTerm: { on: "2027-08-02", units: 10 } });
  });

  it("covers ETFs and funds with their category, and debt funds bought since April 2023 stay short-term", () => {
    const report = terms([etf, debt], [buy("etf", "2025-01-02", 290), buy("liquid", "2025-06-01", 23.744)]);
    expect(report.holdings.find((item) => item.assetId === "etf")).toMatchObject({
      category: "equityFund", categorySource: "suggested", longUnits: 290, nextLongTerm: null, allLongTermOn: null,
    });
    expect(report.holdings.find((item) => item.assetId === "liquid")).toMatchObject({
      category: "debtFund", rule: { kind: "alwaysShort" }, alwaysShortUnits: 23.744, shortUnits: 0, allLongTermOn: null,
    });
  });

  it("marks crypto as having no term and counts undated units apart", () => {
    const transferIn = { ...buy("bank", "2026-01-05", 5), type: "transferIn" } as Trade;
    const report = terms([coin, stock], [buy("coin", "2024-01-01", 2), buy("bank", "2024-01-01", 10), transferIn]);
    expect(report.holdings.find((item) => item.assetId === "coin")).toMatchObject({ rule: { kind: "noTerm" }, noTermUnits: 2 });
    // A transfer in has no purchase date of its own.
    expect(report.holdings.find((item) => item.assetId === "bank")).toMatchObject({
      longUnits: 10, undatedUnits: 5, allLongTermOn: null, totalUnits: 15,
    });
  });

  it("leaves out a holding that's fully sold", () => {
    expect(terms([stock], [buy("bank", "2026-01-01", 5), sell("bank", "2026-02-01", 5)]).holdings).toEqual([]);
  });

  it("leaves out accounts with no holding period", () => {
    const ppf: Asset = { id: "ppf", name: "Synthetic PPF", symbol: "PPF", ticker: "PPF", currency: "INR", assetClass: "debt", instrumentType: "ppf" };
    expect(terms([ppf], [buy("ppf", "2025-01-01", 1000)])).toEqual({ asOf, holdings: [], issues: [] });
  });
});
