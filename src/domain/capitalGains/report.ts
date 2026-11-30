import { getCalendarDatePart } from "@/src/domain/dates";
import type { DemergerAdjustment } from "@/src/domain/demergerEvents";
import { projectDemergers } from "@/src/domain/demergers";
import { decimal, type FinancialDecimalInstance, normalizeMoney, sumFinancialValues } from "@/src/domain/precision";
import { StockSplitError } from "@/src/domain/stockSplits";
import type { Asset, OpeningPosition, Trade } from "@/src/types";

import { buildAssetLots, type Lot, type LotSource } from "./lots";
import {
  daysBetween, equityLongTermExemption, financialYearRange, firstSupportedSaleDate, grandfatheringCutoff, holdingRule,
  isListedUnit, isLongTerm, rateLabel, suggestTaxCategory, type TaxCategory, type Term,
} from "./taxRules";

/**
 * The capital-gains report for one financial year (#900): each sale in the
 * year matched to its purchase lots first-in, first-out, with its term and
 * gain, and totals by category. Contract: docs/design/capital-gains-contract.md.
 */

export type LotStatus =
  | "ok"
  /** The lot's purchase date isn't recorded (an undated opening position or a transfer in). */
  | "needsDate"
  /** Bought before 1 February 2018 and no 31 January 2018 value is available. */
  | "needsJan2018Value"
  /** Part of an oversold sale or a transfer out: no trustworthy gain. */
  | "needsReview";

export type GainLot = {
  recordId: string;
  source: LotSource;
  acquiredOn: string | null;
  quantity: number;
  cost: number | null;
  /** The 31 January 2018 value when the rule applied, and the cost the report used. */
  jan2018Value?: number;
  costUsed: number | null;
  saleValue: number;
  gain: number | null;
  term: Term | null;
  holdingDays: number | null;
  rate: string | null;
  status: LotStatus;
};

export type SaleStatus = "ok" | "partial" | "oversold" | "transferOut";

export type GainSale = {
  assetId: string;
  tradeId: string;
  soldOn: string;
  quantity: number;
  saleValue: number;
  category: TaxCategory;
  categorySource: "confirmed" | "suggested";
  lots: GainLot[];
  status: SaleStatus;
};

export type TermTotals = { gains: number; losses: number; net: number };
export type CategoryTotals = { category: TaxCategory; short: TermTotals; long: TermTotals; noTerm: TermTotals };

export type ReportIssue = { assetId: string; reason: "unavailable" | "notCovered" | "foreignCurrency"; message: string };

export type CapitalGainsReport =
  | { status: "unsupported"; year: ReturnType<typeof financialYearRange> }
  | {
    status: "ready";
    year: ReturnType<typeof financialYearRange>;
    sales: GainSale[];
    totals: CategoryTotals[];
    equityLongTerm: { net: number; exemption: number; aboveExemption: number };
    issues: ReportIssue[];
  };

export type CapitalGainsInput = {
  assets: readonly Asset[];
  trades: readonly Trade[];
  openingPositions: readonly OpeningPosition[];
  /** The financial year by its starting calendar year: 2025 for FY 2025-26. */
  financialYearStart: number;
  /** Categories the user confirmed, over each asset's saved `taxCategory`; the rest are suggested. */
  confirmedCategories?: Readonly<Record<string, TaxCategory>>;
  /** Price per unit as traded on 31 January 2018, by asset (decision 3: the fetched close). */
  jan2018Prices?: Readonly<Record<string, number>>;
  /** Records after this date are ignored. */
  through: string;
};

const money = (value: FinancialDecimalInstance) => normalizeMoney(value);

export function emptyTerm(): TermTotals {
  return { gains: 0, losses: 0, net: 0 };
}

export function addToTerm(totals: TermTotals, gain: number): TermTotals {
  const gains = gain > 0 ? normalizeMoney(decimal(totals.gains).plus(gain)) : totals.gains;
  const losses = gain < 0 ? normalizeMoney(decimal(totals.losses).plus(gain)) : totals.losses;
  return { gains, losses, net: normalizeMoney(decimal(gains).plus(losses)) };
}

function groupByAsset<T extends { assetId: string }>(items: readonly T[]) {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(item.assetId, [...(groups.get(item.assetId) ?? []), item]);
  return groups;
}

export type ReplayInput = Pick<CapitalGainsInput, "assets" | "trades" | "openingPositions" | "confirmedCategories" | "jan2018Prices" | "through">;

export type AssetReplay = {
  asset: Asset;
  category: TaxCategory;
  categorySource: "confirmed" | "suggested";
  listed: boolean;
  grandfathered: boolean;
  result: Extract<ReturnType<typeof buildAssetLots>, { status: "ok" }>;
};

/**
 * Replays every covered asset's records into FIFO lots (#900, #925). Issues
 * are listed only for assets `relevant` says matter to the caller.
 */
export function replayAssets(
  input: ReplayInput,
  relevant: (assetId: string, trades: readonly Trade[], openings: readonly OpeningPosition[]) => boolean,
  messages: { foreignCurrency: string; notCovered: string },
) {
  const trades = input.trades.filter((trade) => (getCalendarDatePart(trade.date) ?? "") <= input.through);
  const tradesByAsset = groupByAsset(trades);
  const openingsByAsset = groupByAsset(input.openingPositions);
  const issues: ReportIssue[] = [];
  const matters = (assetId: string) => relevant(assetId, tradesByAsset.get(assetId) ?? [], openingsByAsset.get(assetId) ?? []);

  let demergers = new Map<string, DemergerAdjustment[]>();
  let demergerFailure: string | null = null;
  try {
    demergers = groupByAsset(projectDemergers({ assets: input.assets, openingPositions: input.openingPositions, trades }, input.through));
  } catch (error) {
    if (!(error instanceof StockSplitError)) throw error;
    demergerFailure = error.message;
  }
  const linkedToDemerger = new Set(input.assets.flatMap((asset) => (asset.demerger ? [asset.id, asset.demerger.childAssetId] : [])));

  // Parents first, so a demerged child can mirror the parent's lots.
  const ordered = [...input.assets].sort((a, b) => Number(Boolean(b.demerger)) - Number(Boolean(a.demerger)));
  const snapshots = new Map<string, Lot[]>();
  const entries: AssetReplay[] = [];
  for (const asset of ordered) {
    if (asset.currency !== "INR") {
      if (matters(asset.id)) issues.push({ assetId: asset.id, reason: "foreignCurrency", message: messages.foreignCurrency });
      continue;
    }
    const confirmed = input.confirmedCategories?.[asset.id] ?? asset.taxCategory;
    const category = confirmed ?? suggestTaxCategory(asset);
    if (!category) {
      if (matters(asset.id)) issues.push({ assetId: asset.id, reason: "notCovered", message: messages.notCovered });
      continue;
    }
    if (demergerFailure && linkedToDemerger.has(asset.id)) {
      issues.push({ assetId: asset.id, reason: "unavailable", message: demergerFailure });
      continue;
    }
    const grandfathered = category === "listedEquity" || category === "equityFund";
    const result = buildAssetLots({
      trades: tradesByAsset.get(asset.id) ?? [],
      openingPositions: openingsByAsset.get(asset.id) ?? [],
      stockSplits: asset.stockSplits,
      demergerAdjustments: demergers.get(asset.id) ?? [],
      through: input.through,
      jan2018Price: input.jan2018Prices?.[asset.id],
      grandfathered,
      parentSnapshots: snapshots,
    });
    if (result.status === "unavailable") {
      if (matters(asset.id)) issues.push({ assetId: asset.id, reason: "unavailable", message: result.reason });
      continue;
    }
    for (const [eventId, lots] of result.demergerSnapshots) snapshots.set(eventId, lots);
    entries.push({ asset, category, categorySource: confirmed ? "confirmed" : "suggested", listed: isListedUnit(asset), grandfathered, result });
  }
  return { entries, issues };
}

export function buildCapitalGainsReport(input: CapitalGainsInput): CapitalGainsReport {
  const year = financialYearRange(input.financialYearStart);
  if (year.from < firstSupportedSaleDate) return { status: "unsupported", year };
  const soldInYear = (_assetId: string, trades: readonly Trade[]) => trades.some((trade) => {
    const day = getCalendarDatePart(trade.date);
    return (trade.type === "sell" || trade.type === "transferOut") && day !== null && day >= year.from && day <= year.to;
  });
  const { entries, issues } = replayAssets(input, soldInYear, {
    foreignCurrency: "Sales in other currencies aren't covered.",
    notCovered: "This holding's sales aren't capital gains in this report.",
  });
  const sales: GainSale[] = [];
  for (const { asset, category, categorySource, listed, grandfathered, result } of entries) {
    for (const disposal of result.disposals) {
      if (disposal.soldOn < year.from || disposal.soldOn > year.to) continue;
      const quantity = decimal(disposal.trade.quantity);
      const lots = disposal.matches.map((match): GainLot => {
        const share = match.quantity.dividedBy(quantity);
        const saleValue = disposal.saleValue.times(share);
        const base = {
          recordId: match.lot.recordId, source: match.lot.source, acquiredOn: match.lot.acquiredOn,
          quantity: match.quantity.toNumber(), cost: match.cost === null ? null : money(match.cost), saleValue: money(saleValue),
        };
        const unavailable = (status: LotStatus): GainLot => ({
          ...base, costUsed: null, gain: null, term: null, holdingDays: null, rate: null, status,
        });
        const acquiredOn = match.lot.acquiredOn;
        if (acquiredOn === null || match.cost === null) return unavailable("needsDate");
        const rule = holdingRule(category, listed, acquiredOn, disposal.soldOn);
        const term: Term | null = rule.kind === "noTerm" ? null
          : rule.kind === "alwaysShort" ? "short" : isLongTerm(acquiredOn, disposal.soldOn, rule.months) ? "long" : "short";
        let costUsed = match.cost;
        let jan2018Value: number | undefined;
        if (grandfathered && acquiredOn < grandfatheringCutoff) {
          if (match.jan2018Value === null || match.jan2018Value === undefined) return unavailable("needsJan2018Value");
          // The higher of the cost and the lower of the 31 January 2018 value and the sale value.
          const floor = match.jan2018Value.lessThan(saleValue) ? match.jan2018Value : saleValue;
          costUsed = match.cost.greaterThan(floor) ? match.cost : floor;
          jan2018Value = money(match.jan2018Value);
        }
        return {
          ...base, ...(jan2018Value === undefined ? {} : { jan2018Value }),
          costUsed: money(costUsed), gain: money(saleValue.minus(costUsed)), term,
          holdingDays: daysBetween(acquiredOn, disposal.soldOn), rate: rateLabel(category, term, disposal.soldOn), status: "ok",
        };
      });
      const status: SaleStatus = disposal.kind === "transferOut" ? "transferOut"
        : disposal.oversold ? "oversold" : lots.every((lot) => lot.status === "ok") ? "ok" : "partial";
      sales.push({
        assetId: asset.id, tradeId: disposal.trade.id, soldOn: disposal.soldOn, quantity: quantity.toNumber(),
        saleValue: money(disposal.saleValue), category, categorySource,
        // A transfer out or an oversold sale has no trustworthy gain, so none of its lots count.
        lots: status === "transferOut" || status === "oversold"
          ? lots.map((lot) => ({ ...lot, costUsed: null, gain: null, term: null, rate: null, status: "needsReview" as const }))
          : lots,
        status,
      });
    }
  }
  sales.sort((a, b) => (a.soldOn === b.soldOn ? a.tradeId.localeCompare(b.tradeId) : a.soldOn < b.soldOn ? -1 : 1));

  const totals = new Map<TaxCategory, CategoryTotals>();
  for (const sale of sales) {
    for (const lot of sale.lots) {
      if (lot.status !== "ok" || lot.gain === null) continue;
      const current = totals.get(sale.category) ?? { category: sale.category, short: emptyTerm(), long: emptyTerm(), noTerm: emptyTerm() };
      const key = lot.term ?? "noTerm";
      totals.set(sale.category, { ...current, [key]: addToTerm(current[key], lot.gain) });
    }
  }
  const equityNet = normalizeMoney(sumFinancialValues(
    [...totals.values()].filter((item) => item.category === "listedEquity" || item.category === "equityFund").map((item) => item.long.net),
  ));
  const exemption = equityLongTermExemption(input.financialYearStart);
  return {
    status: "ready",
    year,
    sales,
    totals: [...totals.values()],
    equityLongTerm: { net: equityNet, exemption, aboveExemption: Math.max(0, normalizeMoney(decimal(equityNet).minus(exemption))) },
    issues,
  };
}
