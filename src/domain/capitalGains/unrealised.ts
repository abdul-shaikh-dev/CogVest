import { decimal, normalizeMoney, sumFinancialValues } from "@/src/domain/precision";

import type { OpeningPosition, Trade } from "@/src/types";

import type { LotSource } from "./lots";
import { addToTerm, buildCapitalGainsReport, emptyTerm, replayAssets, type CapitalGainsInput, type CategoryTotals, type ReportIssue } from "./report";
import {
  addMonths, daysBetween, equityLongTermExemption, financialYearOf, firstSupportedSaleDate, grandfatheringCutoff, holdingRule,
  isLongTerm, type TaxCategory, type Term,
} from "./taxRules";

/**
 * Unrealised gains on the lots still held (#925): what each FIFO lot would
 * gain if sold today at the latest price. Same categories, holding periods
 * and 31 January 2018 rule as the realised report; nothing computes tax.
 */

export type UnrealisedLotStatus = "ok" | "needsDate" | "needsJan2018Value" | "needsPrice";

export type UnrealisedLot = {
  recordId: string;
  source: LotSource;
  acquiredOn: string | null;
  quantity: number;
  cost: number | null;
  jan2018Value?: number;
  costUsed: number | null;
  value: number | null;
  gain: number | null;
  term: Term | null;
  holdingDays: number | null;
  /** For a short-term lot that turns long-term with time: the first day it counts as long-term. */
  longTermFrom: string | null;
  status: UnrealisedLotStatus;
};

export type UnrealisedHolding = {
  assetId: string;
  category: TaxCategory;
  categorySource: "confirmed" | "suggested";
  price: number | null;
  lots: UnrealisedLot[];
};

export type UnrealisedReport = {
  asOf: string;
  holdings: UnrealisedHolding[];
  totals: CategoryTotals[];
  /** The yearly long-term equity exemption less this year's realised long-term equity net gain. */
  equity: { unrealisedLongTermNet: number; realisedLongTermNet: number | null; exemption: number; exemptionLeft: number | null };
  issues: ReportIssue[];
};

export type UnrealisedInput = Omit<CapitalGainsInput, "financialYearStart" | "through"> & {
  /** Today, as a calendar date. */
  asOf: string;
  /** Latest INR price per unit, by asset. */
  prices: Readonly<Record<string, number>>;
};

const nextDay = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

export function buildUnrealisedGains(input: UnrealisedInput): UnrealisedReport {
  // Still held: more units in than out. Splits and bonuses don't change the sign.
  const holds = (_assetId: string, trades: readonly Trade[], openings: readonly OpeningPosition[]) =>
    sumFinancialValues([
      ...openings.map((opening) => opening.quantity),
      ...trades.map((trade) => (trade.type === "sell" || trade.type === "transferOut" ? -trade.quantity : trade.quantity)),
    ]).greaterThan(0);
  const replay = replayAssets({ ...input, through: input.asOf }, holds, {
    foreignCurrency: "Holdings in other currencies aren't covered.",
    notCovered: "",
  });
  const { entries } = replay;
  // Accounts such as PPF or deposits aren't capital gains; listing each would be noise.
  const issues = replay.issues.filter((issue) => issue.reason !== "notCovered");

  const holdings: UnrealisedHolding[] = [];
  for (const { asset, category, categorySource, listed, grandfathered, result } of entries) {
    const remaining = result.lots.filter((lot) => lot.quantity.greaterThan(0));
    if (remaining.length === 0) continue;
    const rawPrice = input.prices[asset.id];
    const price = Number.isFinite(rawPrice) && rawPrice > 0 ? rawPrice : null;
    const lots = remaining.map((lot): UnrealisedLot => {
      const value = price === null ? null : lot.quantity.times(price);
      const base = {
        recordId: lot.recordId, source: lot.source, acquiredOn: lot.acquiredOn, quantity: lot.quantity.toNumber(),
        cost: lot.cost === null ? null : normalizeMoney(lot.cost), value: value === null ? null : normalizeMoney(value),
      };
      const unavailable = (status: UnrealisedLotStatus): UnrealisedLot => ({
        ...base, costUsed: null, gain: null, term: null, holdingDays: null, longTermFrom: null, status,
      });
      const acquiredOn = lot.acquiredOn;
      if (acquiredOn === null || lot.cost === null) return unavailable("needsDate");
      if (value === null) return unavailable("needsPrice");
      const rule = holdingRule(category, listed, acquiredOn, input.asOf);
      const term: Term | null = rule.kind === "noTerm" ? null
        : rule.kind === "alwaysShort" ? "short" : isLongTerm(acquiredOn, input.asOf, rule.months) ? "long" : "short";
      const longTermFrom = rule.kind === "term" && term === "short" ? nextDay(addMonths(acquiredOn, rule.months)) : null;
      let costUsed = lot.cost;
      let jan2018Value: number | undefined;
      if (grandfathered && acquiredOn < grandfatheringCutoff) {
        if (lot.jan2018Value === null || lot.jan2018Value === undefined) return unavailable("needsJan2018Value");
        // As for a sale, with today's value in place of the sale value.
        const floor = lot.jan2018Value.lessThan(value) ? lot.jan2018Value : value;
        costUsed = lot.cost.greaterThan(floor) ? lot.cost : floor;
        jan2018Value = normalizeMoney(lot.jan2018Value);
      }
      return {
        ...base, ...(jan2018Value === undefined ? {} : { jan2018Value }),
        costUsed: normalizeMoney(costUsed), gain: normalizeMoney(value.minus(costUsed)), term,
        holdingDays: daysBetween(acquiredOn, input.asOf), longTermFrom, status: "ok",
      };
    });
    holdings.push({ assetId: asset.id, category, categorySource, price, lots });
  }

  const totals = new Map<TaxCategory, CategoryTotals>();
  for (const holding of holdings) {
    for (const lot of holding.lots) {
      if (lot.status !== "ok" || lot.gain === null) continue;
      const current = totals.get(holding.category) ?? { category: holding.category, short: emptyTerm(), long: emptyTerm(), noTerm: emptyTerm() };
      const key = lot.term ?? "noTerm";
      totals.set(holding.category, { ...current, [key]: addToTerm(current[key], lot.gain) });
    }
  }
  const isEquity = (category: TaxCategory) => category === "listedEquity" || category === "equityFund";
  const unrealisedLongTermNet = normalizeMoney(sumFinancialValues([...totals.values()].filter((item) => isEquity(item.category))
    .map((item) => item.long.net)));

  const yearStart = financialYearOf(input.asOf);
  const exemption = equityLongTermExemption(yearStart);
  const realised = input.asOf >= firstSupportedSaleDate
    ? buildCapitalGainsReport({ ...input, financialYearStart: yearStart, through: input.asOf })
    : null;
  const realisedLongTermNet = realised?.status === "ready" ? realised.equityLongTerm.net : null;
  const exemptionLeft = realisedLongTermNet === null ? null
    : Math.max(0, normalizeMoney(decimal(exemption).minus(Math.max(0, realisedLongTermNet))));

  return {
    asOf: input.asOf,
    holdings,
    totals: [...totals.values()],
    equity: { unrealisedLongTermNet, realisedLongTermNet, exemption, exemptionLeft },
    issues,
  };
}
