import {
  taxCategoryLabels, type UnrealisedHolding, type UnrealisedLot, type UnrealisedReport,
} from "@/src/domain/capitalGains";
import { formatDate } from "@/src/domain/formatters";
import { normalizeMoney, sumFinancialValues } from "@/src/domain/precision";
import type { Asset, Holding } from "@/src/types";

import { termLabels, type FixItem } from "./capitalGainsView";

/** Pure view logic for unrealised gains (#925). */

/** Today's INR price per unit, as the Holdings screen values each holding. */
export function unrealisedPrices(holdings: readonly Holding[]) {
  const prices: Record<string, number> = {};
  for (const holding of holdings) {
    const currency = holding.valuation.status === "pending" ? holding.asset.currency : holding.valuation.currency;
    if (holding.asset.currency !== "INR" || currency !== "INR") continue;
    if (holding.currentPrice !== null && Number.isFinite(holding.currentPrice) && holding.currentPrice > 0) {
      prices[holding.asset.id] = holding.currentPrice;
    }
  }
  return prices;
}

/** Assets with a lot still held that needs the 31 January 2018 value. */
export function unrealisedAssetsNeedingJan2018Value(report: UnrealisedReport) {
  return report.holdings.filter((holding) => holding.lots.some((lot) => lot.status === "needsJan2018Value"))
    .map((holding) => holding.assetId);
}

const lotDetails: Record<Exclude<UnrealisedLot["status"], "ok">, { key: string; detail: string }> = {
  needsPrice: { key: "needsPrice", detail: "No current price, so its units are left out. Refresh quotes or add a price on the holding." },
  needsDate: { key: "needsDate", detail: "Some units have no purchase date, so they're left out. Add the date to its opening position." },
  needsJan2018Value: {
    key: "jan2018",
    detail: "The 31 Jan 2018 price couldn't be fetched, so units bought before February 2018 are left out. It's tried again when you open this view online.",
  },
};

/** Everything that keeps held units out of the totals, with what to do about it. */
export function unrealisedFixItems(report: UnrealisedReport, assets: readonly Asset[]): FixItem[] {
  const names = new Map(assets.map((asset) => [asset.id, asset.name]));
  const name = (assetId: string) => names.get(assetId) ?? "Unknown holding";
  const items = new Map<string, FixItem>();
  const add = (key: string, assetId: string, detail: string) => {
    if (!items.has(key)) items.set(key, { key, assetId, title: name(assetId), detail });
  };
  for (const issue of report.issues) {
    add(`${issue.assetId}:${issue.reason}`, issue.assetId, issue.reason === "foreignCurrency"
      ? "Holdings in other currencies aren't covered."
      : `Its units couldn't be matched to purchases. ${issue.message}`);
  }
  for (const holding of report.holdings) {
    if (holding.categorySource === "suggested") {
      add(`${holding.assetId}:suggested`, holding.assetId,
        `Category suggested as ${taxCategoryLabels[holding.category]}. Confirm it on the holding's edit screen.`);
    }
    for (const lot of holding.lots) {
      if (lot.status === "ok") continue;
      const fix = lotDetails[lot.status];
      add(`${holding.assetId}:${fix.key}`, holding.assetId, fix.detail);
    }
  }
  return [...items.values()];
}

export function unrealisedLotSummary(lot: UnrealisedLot) {
  if (lot.status !== "ok") {
    return lot.status === "needsPrice" ? "Needs a current price"
      : lot.status === "needsDate" ? "Needs a purchase date" : "Needs the 31 Jan 2018 value";
  }
  const term = lot.term ? termLabels[lot.term] : "No term";
  if (lot.longTermFrom) return `${term} · long-term from ${formatDate(lot.longTermFrom)}`;
  return lot.holdingDays === null ? term : `${term} · held ${lot.holdingDays} days`;
}

export type UnrealisedHoldingRow = {
  assetId: string;
  title: string;
  category: string;
  /** Totals over the lots that could be valued. */
  value: number;
  gain: number;
  lots: UnrealisedLot[];
};

/** One row per holding, largest value first; a holding with nothing valued sorts last. */
export function unrealisedHoldingRows(report: UnrealisedReport, assets: readonly Asset[]): UnrealisedHoldingRow[] {
  const names = new Map(assets.map((asset) => [asset.id, asset.name]));
  const row = (holding: UnrealisedHolding): UnrealisedHoldingRow => {
    const valued = holding.lots.filter((lot) => lot.status === "ok");
    return {
      assetId: holding.assetId,
      title: names.get(holding.assetId) ?? "Unknown holding",
      category: taxCategoryLabels[holding.category],
      value: normalizeMoney(sumFinancialValues(valued.map((lot) => lot.value ?? 0))),
      gain: normalizeMoney(sumFinancialValues(valued.map((lot) => lot.gain ?? 0))),
      lots: holding.lots,
    };
  };
  return report.holdings.map(row).sort((a, b) => b.value - a.value || a.title.localeCompare(b.title));
}
