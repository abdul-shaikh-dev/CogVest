import { decimal, type FinancialDecimalInstance, normalizeMoney, sumFinancialValues } from "@/src/domain/precision";
import type { Asset, Trade } from "@/src/types";

import { csvCell } from "./csv";
import { tradeFees } from "./lots";
import type { CapitalGainsReport, GainLot, GainSale } from "./report";
import { grandfatheringCutoff, type TaxCategory } from "./taxRules";

type SellTrade = Extract<Trade, { type: "sell" }>;

/**
 * The capital gains report in the shape the income tax return asks for (#947,
 * docs/design/itr-capital-gains-export-contract.md): an upload-ready Schedule
 * 112A CSV and a summary of totals by Schedule CG heading.
 *
 * Format source: Income Tax Department e-filing, "Instructions for filling
 * Schedule 112A/115AD(1)(b)(iii)(P)" (PDF created 25 May 2026, AY 2026-27
 * utilities), checked 5 December 2026. The header row follows the utility's
 * template less column 1b, which AY 2026-27 dropped with the 23 July 2024
 * split; check it against the template downloaded from the utility before
 * relying on an upload.
 */

export const itrFormatSource =
  "Schedule 112A CSV rules from the Income Tax Department e-filing instructions dated 25 May 2026 (AY 2026-27 utilities)";

/** The first year the export is offered: FY 2025-26, whose form is published. */
export const firstItrExportYear = 2025;
/** Years from this one have no published return form yet (Income-tax Act, 2025). */
export const firstUnpublishedFormYear = 2026;

const headers = [
  "Share/Unit acquired(1a)",
  "ISIN Code(2)",
  "Name of the Share/Unit(3)",
  "No. of Shares/Units(4)",
  "Sale-price per Share/Unit(5)",
  "Full Value of Consideration(Total Sale Value)(6) = 4 * 5",
  "Cost of acquisition without indexation(7)",
  "Cost of acquisition(8)",
  "If the long term capital asset was acquired before 01.02.2018(9)",
  "Fair Market Value per share/unit as on 31st January,2018(10)",
  "Total Fair Market Value of capital asset as per section 55(2)(ac)(11) = 4 * 10",
  "Expenditure wholly and exclusively in connection with transfer(12)",
  "Total deductions(13) = 7 + 12",
  "Balance(14) = 6 - 13",
];

export type Schedule112ARow = {
  acquired: "BE" | "AE";
  isin: string;
  name: string;
  /** Blank (null) on the consolidated AE row. */
  units: number | null;
  salePricePerUnit: number | null;
  fullValue: number;
  costWithoutIndexation: number;
  cost: number;
  /** BE only: lower of column 11 and column 6. */
  jan2018Floor: number | null;
  jan2018PricePerUnit: number | null;
  jan2018Total: number | null;
  transferExpenses: number;
  totalDeductions: number;
  balance: number;
};

export type ItrBlocker = { assetId: string; tradeId?: string; reason: "lotNeedsFix" | "categoryNotConfirmed" | "unavailable" };

export type ItrExport =
  | { status: "notOffered"; reason: "yearNotSupported" }
  | { status: "blocked"; blockers: ItrBlocker[] }
  | {
    status: "ready";
    rows: Schedule112ARow[];
    /** BE assets with no ISIN, written as INNOTAVAILAB. */
    withoutIsin: string[];
    formPublished: boolean;
    totals: ItrTotals;
  };

export type ItrTotals = {
  /** Section 111A: listed equity and equity-oriented funds, short-term. */
  shortTerm111A: number;
  /** Section 112A: the total of Schedule 112A column 14. */
  longTerm112A: number;
  /** The yearly 112A exemption, shown beside the total, never deducted. */
  exemption112A: number;
  /** Debt-oriented and other non-equity funds, short-term at slab rate. */
  shortTermSlab: number;
  /** Section 112 at 12.5% without indexation. */
  longTerm112: number;
  /** Schedule VDA: gains and losses kept apart, since losses aren't set off. */
  vdaGains: number;
  vdaLosses: number;
};

const roundRupee = (value: FinancialDecimalInstance) => decimal(value.toFixed(0)).toNumber();
const four = (value: FinancialDecimalInstance) => decimal(value.toFixed(4)).toNumber();
const isEquity = (category: TaxCategory) => category === "listedEquity" || category === "equityFund";

/** Letters, digits and spaces only: the upload refuses other characters. */
export function itrName(text: string) {
  return text.replace(/[^A-Za-z0-9 ]+/gu, " ").replace(/\s+/gu, " ").trim();
}

function lotNeedsFix(lot: GainLot) {
  return lot.status !== "ok";
}

function blockersOf(report: Extract<CapitalGainsReport, { status: "ready" }>): ItrBlocker[] {
  const blockers: ItrBlocker[] = report.issues
    .filter((issue) => issue.reason === "unavailable")
    .map((issue) => ({ assetId: issue.assetId, reason: "unavailable" }));
  for (const sale of report.sales) {
    if (sale.lots.some(lotNeedsFix)) blockers.push({ assetId: sale.assetId, tradeId: sale.tradeId, reason: "lotNeedsFix" });
    else if (sale.categorySource !== "confirmed") {
      blockers.push({ assetId: sale.assetId, tradeId: sale.tradeId, reason: "categoryNotConfirmed" });
    }
  }
  return blockers;
}

type LongLot = { lot: GainLot; gross: FinancialDecimalInstance; fees: FinancialDecimalInstance };

function longTermLots(sale: GainSale, trade: SellTrade): LongLot[] {
  const saleQuantity = decimal(sale.quantity);
  const fees = tradeFees(trade);
  return sale.lots
    .filter((lot) => lot.term === "long")
    .map((lot) => {
      const share = decimal(lot.quantity).dividedBy(saleQuantity);
      return { fees: fees.times(share), gross: decimal(lot.quantity).times(trade.pricePerUnit), lot };
    });
}

function beRow(asset: Asset | undefined, assetId: string, trade: SellTrade, lots: LongLot[]): Schedule112ARow {
  const units = sumFinancialValues(lots.map(({ lot }) => lot.quantity));
  const price = decimal(trade.pricePerUnit);
  const fullValue = roundRupee(units.times(price));
  const cost = sumFinancialValues(lots.map(({ lot }) => lot.cost ?? 0));
  const fmvTotal = sumFinancialValues(lots.map(({ lot }) => lot.jan2018Value ?? 0));
  const fmvPerUnit = four(fmvTotal.dividedBy(units));
  const jan2018Total = roundRupee(units.times(fmvPerUnit));
  const jan2018Floor = Math.min(jan2018Total, fullValue);
  const costWithoutIndexation = roundRupee(decimal(Math.max(cost.toNumber(), jan2018Floor)));
  const transferExpenses = four(sumFinancialValues(lots.map(({ fees }) => fees)));
  const totalDeductions = roundRupee(decimal(costWithoutIndexation).plus(transferExpenses));
  const isin = asset?.isin?.trim().toUpperCase();
  return {
    acquired: "BE",
    balance: roundRupee(decimal(fullValue).minus(totalDeductions)),
    cost: four(cost),
    costWithoutIndexation,
    fullValue,
    isin: isin && /^IN[A-Z0-9]{10}$/u.test(isin) ? isin : "INNOTAVAILAB",
    jan2018Floor,
    jan2018PricePerUnit: fmvPerUnit,
    jan2018Total,
    name: itrName(asset?.name ?? "") || itrName(asset?.symbol ?? "") || itrName(assetId) || "UNNAMED",
    salePricePerUnit: four(price),
    totalDeductions,
    transferExpenses,
    units: four(units),
  };
}

function aeRow(lots: LongLot[]): Schedule112ARow {
  const fullValue = roundRupee(sumFinancialValues(lots.map(({ gross }) => gross)));
  const cost = sumFinancialValues(lots.map(({ lot }) => lot.cost ?? 0));
  const costWithoutIndexation = roundRupee(cost);
  const transferExpenses = four(sumFinancialValues(lots.map(({ fees }) => fees)));
  const totalDeductions = roundRupee(decimal(costWithoutIndexation).plus(transferExpenses));
  return {
    acquired: "AE",
    balance: roundRupee(decimal(fullValue).minus(totalDeductions)),
    cost: four(cost),
    costWithoutIndexation,
    fullValue,
    isin: "INNOTREQUIRD",
    jan2018Floor: null,
    jan2018PricePerUnit: null,
    jan2018Total: null,
    name: "CONSOLIDATED",
    salePricePerUnit: null,
    totalDeductions,
    transferExpenses,
    units: null,
  };
}

function termNet(report: Extract<CapitalGainsReport, { status: "ready" }>, pick: (category: TaxCategory) => boolean, term: "short" | "long") {
  return normalizeMoney(sumFinancialValues(report.totals.filter((item) => pick(item.category)).map((item) => item[term].net)));
}

export function buildItrExport(
  report: Extract<CapitalGainsReport, { status: "ready" }>,
  assets: readonly Asset[],
  trades: readonly Trade[],
): ItrExport {
  if (report.year.startYear < firstItrExportYear) return { reason: "yearNotSupported", status: "notOffered" };
  const blockers = blockersOf(report);
  if (blockers.length > 0) return { blockers, status: "blocked" };

  const assetsById = new Map(assets.map((asset) => [asset.id, asset]));
  const tradesById = new Map(trades.map((trade) => [trade.id, trade]));
  const beRows: { row: Schedule112ARow; isin: string; soldOn: string }[] = [];
  const aeLots: LongLot[] = [];
  const withoutIsin = new Set<string>();
  for (const sale of report.sales) {
    const trade = tradesById.get(sale.tradeId);
    // Transfers out never reach here: they block the export.
    if (!isEquity(sale.category) || trade?.type !== "sell") continue;
    const lots = longTermLots(sale, trade);
    const before = lots.filter(({ lot }) => lot.acquiredOn !== null && lot.acquiredOn < grandfatheringCutoff);
    aeLots.push(...lots.filter((item) => !before.includes(item)));
    if (before.length === 0) continue;
    const row = beRow(assetsById.get(sale.assetId), sale.assetId, trade, before);
    if (row.isin === "INNOTAVAILAB") withoutIsin.add(row.name);
    beRows.push({ isin: row.isin, row, soldOn: sale.soldOn });
  }
  // Grouped by ISIN (then name), each scrip's sales in date order.
  beRows.sort((a, b) => a.isin.localeCompare(b.isin) || a.row.name.localeCompare(b.row.name) || a.soldOn.localeCompare(b.soldOn));
  const rows = [...beRows.map(({ row }) => row), ...(aeLots.length > 0 ? [aeRow(aeLots)] : [])];

  const crypto = report.totals.find((item) => item.category === "crypto")?.noTerm;
  return {
    formPublished: report.year.startYear < firstUnpublishedFormYear,
    rows,
    status: "ready",
    totals: {
      exemption112A: report.equityLongTerm.exemption,
      longTerm112: termNet(report, (category) => !isEquity(category) && category !== "crypto", "long"),
      longTerm112A: normalizeMoney(sumFinancialValues(rows.map((row) => row.balance))),
      shortTerm111A: termNet(report, isEquity, "short"),
      shortTermSlab: termNet(report, (category) => !isEquity(category) && category !== "crypto", "short"),
      vdaGains: crypto?.gains ?? 0,
      vdaLosses: crypto?.losses ?? 0,
    },
    withoutIsin: [...withoutIsin].sort(),
  };
}

const blank = (value: number | null) => (value === null ? "" : String(value));

/** The upload file: the header and one line per row, nothing else. */
export function schedule112ACsv(rows: readonly Schedule112ARow[]) {
  const lines = [
    headers.map((heading) => `"${heading}"`).join(","),
    ...rows.map((row) => [
      row.acquired, row.isin, row.name, blank(row.units), blank(row.salePricePerUnit), String(row.fullValue),
      String(row.costWithoutIndexation), String(row.cost), blank(row.jan2018Floor), blank(row.jan2018PricePerUnit),
      blank(row.jan2018Total), String(row.transferExpenses), String(row.totalDeductions), String(row.balance),
    ].join(",")),
  ];
  return `${lines.join("\r\n")}\r\n`;
}

export const itrEstimateWording = "An estimate from your recorded sales, to check before filing. Not tax advice.";
export const itrUnpublishedWording = "The return form for this year isn't published yet. Check it before uploading.";
export const itrLeftOut =
  "Not included: loss set-off within or across categories, carry-forward of losses, using the exemption against other gains, "
  + "surcharge, cess, rebates, TDS, slab rates, STT checks, transfers in or out, and anything the capital gains report doesn't cover.";

/** The summary to read beside the upload file. */
export function itrSummaryCsv(report: Extract<CapitalGainsReport, { status: "ready" }>, result: Extract<ItrExport, { status: "ready" }>) {
  const { totals } = result;
  const lines: [string, string][] = [
    ["CogVest capital gains summary", report.year.label],
    ["Note", itrEstimateWording],
    ...(result.formPublished ? [] : [["Note", itrUnpublishedWording] as [string, string]]),
    ["Short-term gains under section 111A (listed equity and equity-oriented funds)", totals.shortTerm111A.toFixed(2)],
    ["Long-term gains under section 112A (total of Schedule 112A)", totals.longTerm112A.toFixed(2)],
    ["Yearly exemption under section 112A (not deducted above)", totals.exemption112A.toFixed(2)],
    ["Short-term gains at slab rate (debt-oriented and other funds)", totals.shortTermSlab.toFixed(2)],
    ["Long-term gains under section 112 at 12.5% without indexation", totals.longTerm112.toFixed(2)],
    ["Crypto gains for Schedule VDA", totals.vdaGains.toFixed(2)],
    ["Crypto losses (not set off against any gain)", totals.vdaLosses.toFixed(2)],
    ["Schedule 112A rows", String(result.rows.length)],
    ...result.withoutIsin.map((name): [string, string] => ["No ISIN recorded (written as INNOTAVAILAB)", name]),
    ["Left out", itrLeftOut],
    ["Format", itrFormatSource],
  ];
  return `${lines.map((line) => line.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

export function itrFileNames(report: Extract<CapitalGainsReport, { status: "ready" }>) {
  const year = `${report.year.startYear}-${String((report.year.startYear + 1) % 100).padStart(2, "0")}`;
  return { schedule112A: `cogvest-schedule-112a-${year}.csv`, summary: `cogvest-capital-gains-summary-${year}.csv` };
}
