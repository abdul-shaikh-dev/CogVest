import {
  taxCategoryLabels, type UnrealisedHolding, type UnrealisedLot, type UnrealisedReport,
} from "@/src/domain/capitalGains";
import { formatDate } from "@/src/domain/formatters";
import { normalizeMoney, sumFinancialValues } from "@/src/domain/precision";
import type { Asset, Holding } from "@/src/types";

import { suggestionItem, termLabels, withGroupedSuggestions, type FixItem } from "./capitalGainsView";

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
      const key = `${holding.assetId}:suggested`;
      if (!items.has(key)) items.set(key, suggestionItem(holding.assetId, name(holding.assetId), holding.category));
    }
    for (const lot of holding.lots) {
      if (lot.status === "ok") continue;
      const fix = lotDetails[lot.status];
      add(`${holding.assetId}:${fix.key}`, holding.assetId, fix.detail);
    }
  }
  return withGroupedSuggestions([...items.values()]);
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
  /** Gain on long-term and short-term lots, or null when no lot has that term. */
  longGain: number | null;
  shortGain: number | null;
  /** The first day a short-term lot turns long-term. */
  nextLongTermOn: string | null;
  lots: UnrealisedLot[];
};

const lotSources: Partial<Record<UnrealisedLot["source"], string>> = {
  bonus: "bonus", demerger: "demerger", opening: "opening position", transferIn: "moved in",
};

/** One lot as a single line: when it was bought, how many units, and its source. */
export function unrealisedLotTitle(lot: UnrealisedLot) {
  const units = `${lot.quantity} unit${lot.quantity === 1 ? "" : "s"}`;
  const source = lotSources[lot.source];
  return [lot.acquiredOn ? formatDate(lot.acquiredOn) : "No purchase date", units, source].filter(Boolean).join(" · ");
}

/** Lots as their count, so a monthly SIP's history reads as a number, not a list. */
export const lotCountLabel = (count: number) => `${count} lot${count === 1 ? "" : "s"}`;

/** One row per holding, largest value first; a holding with nothing valued sorts last. */
export function unrealisedHoldingRows(report: UnrealisedReport, assets: readonly Asset[]): UnrealisedHoldingRow[] {
  const names = new Map(assets.map((asset) => [asset.id, asset.name]));
  const row = (holding: UnrealisedHolding): UnrealisedHoldingRow => {
    const valued = holding.lots.filter((lot) => lot.status === "ok");
    const termGain = (term: "long" | "short") => {
      const lots = valued.filter((lot) => lot.term === term);
      return lots.length === 0 ? null : normalizeMoney(sumFinancialValues(lots.map((lot) => lot.gain ?? 0)));
    };
    const turning = valued.flatMap((lot) => (lot.longTermFrom ? [lot.longTermFrom] : [])).sort();
    return {
      longGain: termGain("long"),
      shortGain: termGain("short"),
      nextLongTermOn: turning[0] ?? null,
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
