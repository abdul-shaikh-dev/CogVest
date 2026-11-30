import {
  financialYearOf, firstSupportedSaleDate, taxCategoryLabels, type CapitalGainsReport, type GainLot, type GainSale, type TaxCategory,
} from "@/src/domain/capitalGains";
import { historicalQuoteCacheKey, type Asset, type HistoricalPriceBasis, type HistoricalQuoteCache } from "@/src/types";

/** Pure view logic for the capital gains report screen (#900). */

export type ReadyReport = Extract<CapitalGainsReport, { status: "ready" }>;

/** The month whose closing price stands in for the 31 January 2018 value (decision 3). */
export const jan2018Month = "2018-01";

const usableBases = new Set<HistoricalPriceBasis>([
  "historical-close", "reconciled-historical-close", "cached-historical-close", "manual-fallback",
]);

/** Financial years the report covers, newest first: FY 2024-25 to the year `today` falls in. */
export function capitalGainsYears(today: string) {
  const first = financialYearOf(firstSupportedSaleDate);
  const last = Math.max(first, financialYearOf(today));
  return Array.from({ length: last - first + 1 }, (_, index) => last - index);
}

/** 31 January 2018 closing prices already cached, by asset. */
export function jan2018Prices(assets: readonly Asset[], cache: HistoricalQuoteCache) {
  const prices: Record<string, number> = {};
  for (const asset of assets) {
    const quote = cache[historicalQuoteCacheKey(asset.id, jan2018Month)];
    if (quote && quote.currency === "INR" && usableBases.has(quote.basis) && Number.isFinite(quote.price) && quote.price > 0) {
      prices[asset.id] = quote.price;
    }
  }
  return prices;
}

/** Assets with a sale in the year that needs the 31 January 2018 value. */
export function assetsNeedingJan2018Value(report: CapitalGainsReport) {
  if (report.status !== "ready") return [];
  return [...new Set(report.sales.filter((sale) => sale.lots.some((lot) => lot.status === "needsJan2018Value"))
    .map((sale) => sale.assetId))];
}

export type FixItem = { key: string; assetId: string; title: string; detail: string };

function lotFix(lot: GainLot): { key: string; detail: string } | null {
  if (lot.status === "needsDate") {
    return lot.source === "transferIn"
      ? { key: "transferIn", detail: "Units moved in have no purchase date, so sales from them are left out of the totals." }
      : { key: "needsDate", detail: "Add the purchase date to its opening position. Until then, sales from it are left out of the totals." };
  }
  if (lot.status === "needsJan2018Value") {
    return { key: "jan2018", detail: "The 31 Jan 2018 price couldn't be fetched, so units bought before February 2018 are left out. It's tried again when you open this report online." };
  }
  if (lot.status === "needsReview") {
    return { key: "otherFundWindow", detail: "Units bought between 1 Apr 2023 and 31 Mar 2025 have unsettled rules, so they're left out. Check them before filing." };
  }
  return null;
}

/** Everything that keeps a sale out of the totals, with what to do about it. */
export function fixItems(report: ReadyReport, assets: readonly Asset[]): FixItem[] {
  const names = new Map(assets.map((asset) => [asset.id, asset.name]));
  const name = (assetId: string) => names.get(assetId) ?? "Unknown holding";
  const items = new Map<string, FixItem>();
  const add = (key: string, assetId: string, detail: string) => {
    if (!items.has(key)) items.set(key, { key, assetId, title: name(assetId), detail });
  };
  for (const issue of report.issues) {
    const detail = issue.reason === "foreignCurrency" ? "Sales in other currencies aren't covered by this report."
      : issue.reason === "notCovered" ? "Its sales aren't capital gains in this report."
        : `Its sales couldn't be matched to purchases. ${issue.message}`;
    add(`${issue.assetId}:${issue.reason}`, issue.assetId, detail);
  }
  for (const sale of report.sales) {
    if (sale.categorySource === "suggested") {
      add(`${sale.assetId}:suggested`, sale.assetId,
        `Category suggested as ${taxCategoryLabels[sale.category]}. Confirm it on the holding's edit screen.`);
    }
    if (sale.status === "oversold") {
      add(`${sale.tradeId}:oversold`, sale.assetId, `More units sold on ${sale.soldOn} than recorded. Check the earlier purchases.`);
      continue;
    }
    if (sale.status === "transferOut") {
      add(`${sale.tradeId}:transferOut`, sale.assetId, `The transfer out on ${sale.soldOn} isn't a sale, so it has no gain. Check it.`);
      continue;
    }
    for (const lot of sale.lots) {
      const fix = lotFix(lot);
      if (fix) add(`${sale.assetId}:${fix.key}`, sale.assetId, fix.detail);
    }
  }
  return [...items.values()];
}

export const termLabels = { short: "Short-term", long: "Long-term", noTerm: "No term" } as const;

export type TotalsRow = { key: string; label: string; gains: number; losses: number; net: number };

/** Category totals as rows, skipping a term with nothing in it. */
export function totalsRows(report: ReadyReport): { category: TaxCategory; title: string; rows: TotalsRow[] }[] {
  const order: TaxCategory[] = ["listedEquity", "equityFund", "debtFund", "otherFund", "crypto"];
  return [...report.totals]
    .sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category))
    .map((totals) => ({
      category: totals.category,
      title: taxCategoryLabels[totals.category],
      rows: (["short", "long", "noTerm"] as const)
        .filter((term) => totals[term].gains !== 0 || totals[term].losses !== 0)
        .map((term) => ({ key: `${totals.category}-${term}`, label: termLabels[term], ...totals[term] })),
    }));
}

export function lotSummary(lot: GainLot) {
  if (lot.status !== "ok") {
    return lot.status === "needsDate" ? "Needs a purchase date"
      : lot.status === "needsJan2018Value" ? "Needs the 31 Jan 2018 value" : "Needs review";
  }
  const term = lot.term ? termLabels[lot.term] : "No term";
  return lot.holdingDays === null ? term : `${term} · held ${lot.holdingDays} days`;
}

export function saleTitle(sale: GainSale, assets: readonly Asset[]) {
  return assets.find((asset) => asset.id === sale.assetId)?.name ?? "Unknown holding";
}
