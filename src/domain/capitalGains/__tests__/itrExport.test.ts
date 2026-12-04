import {
  buildCapitalGainsReport, buildItrExport, itrFileNames, itrName, itrSummaryCsv, schedule112ACsv, type CapitalGainsInput,
  type Schedule112ARow,
} from "@/src/domain/capitalGains";
import type { Asset, OpeningPosition, TaxCategory, Trade } from "@/src/types";

// Synthetic holdings only.
const stock: Asset = { id: "stk", name: "Synthetic Industries", symbol: "SYN", ticker: "SYN.NS", currency: "INR",
  assetClass: "stock", exchange: "NSE", isin: "INE000S01010" };
const noIsin: Asset = { id: "stk2", name: "Synthetic & Sons (India) Ltd.", symbol: "SYNSONS", ticker: "SYNSONS.NS",
  currency: "INR", assetClass: "stock", exchange: "NSE" };
const fund: Asset = { id: "fund", name: "Synthetic Flexi Cap", symbol: "SYNFLEXI", ticker: "SYNFLEXI", currency: "INR",
  assetClass: "etf", instrumentType: "mutualFund" };
const debt: Asset = { id: "debt", name: "Synthetic Short Duration", symbol: "SYNDEBT", ticker: "SYNDEBT", currency: "INR",
  assetClass: "debt", instrumentType: "mutualFund" };
const gold: Asset = { id: "gold", name: "Synthetic Gold ETF", symbol: "SYNGOLD", ticker: "SYNGOLD.NS", currency: "INR",
  assetClass: "etf", instrumentType: "etf", exchange: "NSE", sectorType: "commodities" };
const coin: Asset = { id: "coin", name: "Synthetic Coin", symbol: "SYC", ticker: "syc", currency: "INR", assetClass: "crypto", exchange: "CRYPTO" };
const assets = [stock, noIsin, fund, debt, gold, coin];
const confirmed: Record<string, TaxCategory> = {
  coin: "crypto", debt: "debtFund", fund: "equityFund", gold: "otherFund", stk: "listedEquity", stk2: "listedEquity",
};

let next = 0;
const buy = (assetId: string, date: string, quantity: number, price: number, extra: Partial<Trade> = {}): Trade =>
  ({ id: `b${next += 1}`, assetId, type: "buy", date, quantity, pricePerUnit: price, totalValue: quantity * price, ...extra } as Trade);
const sell = (assetId: string, date: string, quantity: number, price: number, extra: Partial<Trade> = {}): Trade =>
  ({ id: `s${next += 1}`, assetId, type: "sell", date, quantity, pricePerUnit: price, totalValue: quantity * price, ...extra } as Trade);

const trades: Trade[] = [
  // Bought before 1 Feb 2018, 31 Jan 2018 value above cost; sold with ₹20 of fees.
  buy("stk", "2016-05-10", 10, 100), sell("stk", "2025-06-10", 10, 300, { fees: 20 }),
  // Bought after, sold at a loss.
  buy("stk", "2023-01-10", 4, 500), sell("stk", "2025-10-01", 4, 450),
  // Bought before 1 Feb 2018 with no ISIN, 31 Jan 2018 value below cost.
  buy("stk2", "2017-03-01", 5, 400), sell("stk2", "2025-08-01", 5, 500),
  // Equity fund: one long-term sale after 2018, one short-term.
  buy("fund", "2022-05-01", 20, 50), sell("fund", "2025-09-01", 20, 80),
  buy("fund", "2025-05-01", 10, 100), sell("fund", "2025-11-01", 10, 120),
  // Specified debt fund: always short-term. Gold ETF bought before April 2023: long-term.
  buy("debt", "2023-06-01", 10, 100), sell("debt", "2025-07-01", 10, 110),
  buy("gold", "2023-01-01", 10, 50), sell("gold", "2025-07-01", 10, 70),
  // Crypto: a gain and a loss, kept apart.
  buy("coin", "2025-04-10", 1, 1000), sell("coin", "2025-05-10", 1, 1500),
  buy("coin", "2025-06-01", 1, 1000), sell("coin", "2025-07-01", 1, 800),
];

function exportFor(overrides: Partial<CapitalGainsInput> = {}, records = trades) {
  const report = buildCapitalGainsReport({
    assets, confirmedCategories: confirmed, financialYearStart: 2025, jan2018Prices: { stk: 150, stk2: 380 },
    openingPositions: [], through: "2026-11-30", trades: records, ...overrides,
  });
  if (report.status !== "ready") throw new Error("unsupported");
  return { report, result: buildItrExport(report, assets, records) };
}

function ready(overrides: Partial<CapitalGainsInput> = {}) {
  const { report, result } = exportFor(overrides);
  if (result.status !== "ready") throw new Error(result.status);
  return { report, result };
}

describe("ITR capital gains export (#947)", () => {
  it("writes per-sale BE rows grouped by ISIN and one consolidated AE row", () => {
    const { rows } = ready().result;

    expect(rows).toEqual<Schedule112ARow[]>([
      {
        acquired: "BE", balance: 1480, cost: 1000, costWithoutIndexation: 1500, fullValue: 3000, isin: "INE000S01010",
        jan2018Floor: 1500, jan2018PricePerUnit: 150, jan2018Total: 1500, name: "Synthetic Industries",
        salePricePerUnit: 300, totalDeductions: 1520, transferExpenses: 20, units: 10,
      },
      {
        acquired: "BE", balance: 500, cost: 2000, costWithoutIndexation: 2000, fullValue: 2500, isin: "INNOTAVAILAB",
        jan2018Floor: 1900, jan2018PricePerUnit: 380, jan2018Total: 1900, name: "Synthetic Sons India Ltd",
        salePricePerUnit: 500, totalDeductions: 2000, transferExpenses: 0, units: 5,
      },
      {
        // Fund 1,600 − 1,000, and the share sold at a loss 1,800 − 2,000.
        acquired: "AE", balance: 400, cost: 3000, costWithoutIndexation: 3000, fullValue: 3400, isin: "INNOTREQUIRD",
        jan2018Floor: null, jan2018PricePerUnit: null, jan2018Total: null, name: "CONSOLIDATED",
        salePricePerUnit: null, totalDeductions: 3000, transferExpenses: 0, units: null,
      },
    ]);
  });

  it("keeps every row to the published cross-column rules", () => {
    for (const row of ready().result.rows) {
      if (row.acquired === "BE") {
        expect(row.fullValue).toBe(Math.round(row.units! * row.salePricePerUnit!));
        expect(row.jan2018Total).toBe(Math.round(row.units! * row.jan2018PricePerUnit!));
        expect(row.jan2018Floor).toBe(Math.min(row.jan2018Total!, row.fullValue));
        expect(row.costWithoutIndexation).toBe(Math.round(Math.max(row.cost, row.jan2018Floor!)));
      } else {
        expect(row.costWithoutIndexation).toBe(Math.round(row.cost));
      }
      expect(row.totalDeductions).toBe(Math.round(row.costWithoutIndexation + row.transferExpenses));
      expect(row.balance).toBe(row.fullValue - row.totalDeductions);
    }
  });

  it("totals each Schedule CG heading, with the exemption beside the 112A total", () => {
    const { result } = ready();

    expect(result.totals).toEqual({
      exemption112A: 125000, longTerm112: 200, longTerm112A: 2380, shortTerm111A: 200, shortTermSlab: 100,
      vdaGains: 500, vdaLosses: -200,
    });
    expect(result.withoutIsin).toEqual(["Synthetic Sons India Ltd"]);
    expect(result.formPublished).toBe(true);
  });

  it("writes an upload file with the template header and no forbidden characters", () => {
    const csv = schedule112ACsv(ready().result.rows);
    const [header, ...lines] = csv.trimEnd().split("\r\n");

    expect(header.startsWith("\"Share/Unit acquired(1a)\",\"ISIN Code(2)\"")).toBe(true);
    expect(header.split("\",\"")).toHaveLength(14);
    expect(lines).toEqual([
      "BE,INE000S01010,Synthetic Industries,10,300,3000,1500,1000,1500,150,1500,20,1520,1480",
      "BE,INNOTAVAILAB,Synthetic Sons India Ltd,5,500,2500,2000,2000,1900,380,1900,0,2000,500",
      "AE,INNOTREQUIRD,CONSOLIDATED,,,3400,3000,3000,,,,0,3000,400",
    ]);
    for (const line of lines) expect(line).not.toMatch(/[/_()&@\\'";:]|(?<=\S)-/u);
  });

  it("writes a summary that says it is an estimate and names its source", () => {
    const { report, result } = ready();
    const summary = itrSummaryCsv(report, result);

    expect(summary).toContain("Not tax advice.");
    expect(summary).toContain("Long-term gains under section 112A (total of Schedule 112A),2380.00");
    expect(summary).toContain("25 May 2026");
    expect(summary).not.toContain("isn't published yet");
    expect(itrFileNames(report)).toEqual({
      schedule112A: "cogvest-schedule-112a-2025-26.csv", summary: "cogvest-capital-gains-summary-2025-26.csv",
    });
  });

  it("marks tax year 2026-27, whose form isn't published", () => {
    const records = [buy("stk", "2023-01-10", 2, 100), sell("stk", "2026-06-01", 2, 150)];
    const { report, result } = exportFor({ financialYearStart: 2026 }, records);
    if (result.status !== "ready") throw new Error(result.status);

    expect(result.formPublished).toBe(false);
    expect(itrSummaryCsv(report, result)).toContain("The return form for this year isn't published yet.");
  });

  it("isn't offered for FY 2024-25", () => {
    expect(exportFor({ financialYearStart: 2024 }).result).toEqual({ reason: "yearNotSupported", status: "notOffered" });
  });

  it("blocks on a lot that needs fixing or a category not confirmed, never filling it in", () => {
    const missingValue = exportFor({ jan2018Prices: { stk: 150 } }).result;
    expect(missingValue).toMatchObject({ status: "blocked", blockers: [{ assetId: "stk2", reason: "lotNeedsFix" }] });

    const suggested = exportFor({ confirmedCategories: { ...confirmed, gold: undefined as unknown as TaxCategory } }).result;
    expect(suggested).toMatchObject({ status: "blocked", blockers: [{ assetId: "gold", reason: "categoryNotConfirmed" }] });

    const undated: OpeningPosition = {
      assetId: "debt", averageCostPrice: 90, date: null, id: "o1", measuredAsOf: "2024-03-31", quantity: 5,
    };
    const records = [sell("debt", "2025-07-01", 5, 110)];
    expect(exportFor({ openingPositions: [undated] }, records).result).toMatchObject({ status: "blocked" });
  });

  it("keeps names to letters, digits and spaces", () => {
    expect(itrName("A-1 / B_2 (C) & D@E; F:G 'H' \"I\"")).toBe("A 1 B 2 C D E F G H I");
  });
});
