import {
  financialYearOf, firstSupportedSaleDate, taxCategoryLabels, type CapitalGainsReport, type CategoryTotals, type EstimateLine,
  type EstimateLineKind, type GainLot, type GainSale, type TaxCategory,
} from "@/src/domain/capitalGains";
import { formatINR } from "@/src/domain/formatters";
import { normalizeMoney, sumFinancialValues } from "@/src/domain/precision";
import {
  historicalQuoteCacheKey, type Asset, type HistoricalPriceBasis, type HistoricalQuoteCache, type SlabRate,
} from "@/src/types";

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

export type FixItem = {
  key: string;
  assetId: string;
  title: string;
  detail: string;
  /** For a suggested category: the category, which can be confirmed from here (#932). */
  category?: TaxCategory;
  /** For a grouped entry: one line per holding, shown when it is opened. */
  children?: FixChild[];
};

export type FixChild = { key: string; assetId: string; title: string; detail: string; category?: TaxCategory };

/**
 * Problems that keep amounts out of the totals first, then every suggested
 * category as one entry (#929) that can be confirmed in one go or one by one
 * (#932): a suggestion counts in the totals, so it shouldn't push the real
 * problems down.
 */
export function withGroupedSuggestions(items: readonly FixItem[]): FixItem[] {
  const isSuggestion = (item: FixItem) => item.key.endsWith(":suggested");
  const blocking = items.filter((item) => !isSuggestion(item));
  const suggested = items.filter(isSuggestion);
  if (suggested.length === 0) return blocking;
  const count = suggested.length;
  return [...blocking, {
    key: "suggested",
    assetId: "",
    title: count === 1 ? "Category suggested for 1 holding" : `Categories suggested for ${count} holdings`,
    detail: "Guessed from each holding's name. They count in the totals until you confirm or change them.",
    // By category, then name, so an odd one out stands out when reviewing.
    children: suggested
      .map((item) => ({ key: item.key, assetId: item.assetId, title: item.title, detail: item.detail, category: item.category }))
      .sort((a, b) => categoryRank(a.category) - categoryRank(b.category) || a.title.localeCompare(b.title)),
  }];
}

const categoryOrder: TaxCategory[] = ["listedEquity", "equityFund", "debtFund", "otherFund", "crypto"];
const categoryRank = (category: TaxCategory | undefined) => (category ? categoryOrder.indexOf(category) : categoryOrder.length);

/** How many of each category a grouped entry suggests, largest first: what Confirm all would save (#932). */
export function suggestionBreakdown(item: FixItem) {
  const counts = new Map<TaxCategory, number>();
  for (const child of item.children ?? []) {
    if (child.category) counts.set(child.category, (counts.get(child.category) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || categoryRank(a[0]) - categoryRank(b[0]))
    .map(([category, count]) => `${count} ${taxCategoryLabels[category]}`)
    .join(" · ");
}

/** The changes that confirm every suggestion in a grouped entry (#932). */
export function confirmAllChanges(item: FixItem) {
  return (item.children ?? []).flatMap((child) => (child.category ? [{ assetId: child.assetId, taxCategory: child.category }] : []));
}

/** A suggested-category item for one holding (#929). */
export function suggestionItem(assetId: string, title: string, category: TaxCategory): FixItem {
  return { key: `${assetId}:suggested`, assetId, title, detail: `Suggested: ${taxCategoryLabels[category]}`, category };
}

function lotFix(lot: GainLot): { key: string; detail: string } | null {
  if (lot.status === "needsDate") {
    return lot.source === "transferIn"
      ? { key: "transferIn", detail: "Units moved in have no purchase date, so sales from them are left out of the totals." }
      : { key: "needsDate", detail: "Add the purchase date to its opening position. Until then, sales from it are left out of the totals." };
  }
  if (lot.status === "needsJan2018Value") {
    return { key: "jan2018", detail: "The 31 Jan 2018 price couldn't be fetched, so units bought before February 2018 are left out. It's tried again when you open this report online." };
  }
  // A needsReview lot belongs to an oversold sale or a transfer out, listed per sale.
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
      const key = `${sale.assetId}:suggested`;
      if (!items.has(key)) items.set(key, suggestionItem(sale.assetId, name(sale.assetId), sale.category));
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
  return withGroupedSuggestions([...items.values()]);
}

export const termLabels = { short: "Short-term", long: "Long-term", noTerm: "No term" } as const;

export type TotalsRow = { key: string; label: string; gains: number; losses: number; net: number };

/** Category totals as rows, skipping a term with nothing in it. */
export function totalsRows(report: Pick<ReadyReport, "totals">): { category: TaxCategory; title: string; rows: TotalsRow[] }[] {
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

/** A signed amount, so a gain doesn't rely on colour alone. */
export function signedINR(value: number) {
  const amount = formatINR(value);
  return value > 0 ? `+${amount}` : amount;
}

/** Net of every category and term: the hero figure. */
export function netOfTotals(totals: readonly CategoryTotals[]) {
  return normalizeMoney(sumFinancialValues(totals.flatMap((item) => [item.short.net, item.long.net, item.noTerm.net])));
}

/** New-regime slab rates with the income band each covers (FY 2025-26 onwards, unchanged for 2026-27). */
export const slabBands: { rate: SlabRate; band: string }[] = [
  { rate: 0, band: "Income up to ₹4L" },
  { rate: 5, band: "₹4L to ₹8L" },
  { rate: 10, band: "₹8L to ₹12L" },
  { rate: 15, band: "₹12L to ₹16L" },
  { rate: 20, band: "₹16L to ₹20L" },
  { rate: 25, band: "₹20L to ₹24L" },
  { rate: 30, band: "Income above ₹24L" },
];

const estimateLabels: Record<EstimateLineKind, string> = {
  equityShort: "Short-term equity",
  equityLong: "Long-term equity above the exemption",
  otherLong: "Long-term, other funds",
  otherLongIndexed: "Long-term, other funds sold before 23 Jul 2024",
  crypto: "Crypto, losses not set off",
  slab: "Taxed at your slab rate",
};

export function estimateLineLabel(line: EstimateLine) {
  return estimateLabels[line.kind];
}

export function estimateLineDetail(line: EstimateLine) {
  if (line.rate !== null) return `${formatINR(line.taxable)} at ${line.rate}%`;
  return line.kind === "slab" ? `${formatINR(line.taxable)} · choose your slab rate` : `${formatINR(line.taxable)} · needs indexation, not estimated`;
}
