import { getCalendarDatePart } from "@/src/domain/dates";
import type { DemergerAdjustment } from "@/src/domain/demergerEvents";
import { getOpeningPositionAcquisitionDate } from "@/src/domain/openingPositions";
import { decimal, type FinancialDecimalInstance } from "@/src/domain/precision";
import { positionEvents, splitQuantity, StockSplitError } from "@/src/domain/stockSplits";
import type { OpeningPosition, StockSplitEvent, Trade } from "@/src/types";

import { grandfatheringCutoff } from "./taxRules";

/**
 * First-in, first-out tax lots for one asset (#900). Each purchase is a lot at
 * its own date and cost; disposals use the oldest lots first. Derived only,
 * never stored.
 */

export type LotSource = "buy" | "opening" | "bonus" | "demerger" | "transferIn";

export type Lot = {
  /** The record the lot came from: a trade, opening position, bonus event or demerger event. */
  recordId: string;
  source: LotSource;
  /** Calendar date it counts as bought, or null when unknown. */
  acquiredOn: string | null;
  quantity: FinancialDecimalInstance;
  /** Total cost of the remaining quantity, with buy fees; null when unknown (a transfer in without cost). */
  cost: FinancialDecimalInstance | null;
  /** Value on 31 January 2018 of the remaining quantity, for lots bought before 1 February 2018. */
  jan2018Value?: FinancialDecimalInstance | null;
};

export type LotMatch = {
  lot: Pick<Lot, "recordId" | "source" | "acquiredOn">;
  quantity: FinancialDecimalInstance;
  cost: FinancialDecimalInstance | null;
  jan2018Value?: FinancialDecimalInstance | null;
};

export type Disposal = {
  trade: Trade;
  soldOn: string;
  kind: "sale" | "transferOut";
  /** Net sale value: gross less recorded fees (imported taxes are left out, decision 2). */
  saleValue: FinancialDecimalInstance;
  matches: LotMatch[];
  /** More units disposed of than the lots held. */
  oversold: boolean;
};

export type AssetLotResult =
  | { status: "ok"; disposals: Disposal[]; lots: Lot[]; demergerSnapshots: Map<string, Lot[]> }
  | { status: "unavailable"; reason: string };

/** Recorded fees only. Imported "taxes" combine STT with deductible charges, so they are left out (#900 decision 2). */
export function tradeFees(trade: Trade) {
  if (trade.type !== "buy" && trade.type !== "sell") return decimal(0);
  return decimal(trade.fees ?? 0).plus(trade.importProvenance?.fees ?? 0);
}

function scaleLot(lot: Lot, factor: FinancialDecimalInstance): Lot {
  return {
    ...lot,
    quantity: lot.quantity.times(factor),
    cost: lot.cost?.times(factor) ?? null,
    ...(lot.jan2018Value === undefined ? {} : { jan2018Value: lot.jan2018Value?.times(factor) ?? null }),
  };
}

/** Takes `quantity` from the oldest lots; returns the matches and the quantity no lot covered. */
function consume(lots: Lot[], quantity: FinancialDecimalInstance) {
  const matches: LotMatch[] = [];
  let remaining = quantity;
  while (remaining.greaterThan(0) && lots.length) {
    const lot = lots[0];
    const take = lot.quantity.lessThanOrEqualTo(remaining) ? lot.quantity : remaining;
    const share = take.dividedBy(lot.quantity);
    matches.push({
      lot: { recordId: lot.recordId, source: lot.source, acquiredOn: lot.acquiredOn },
      quantity: take,
      cost: lot.cost?.times(share) ?? null,
      ...(lot.jan2018Value === undefined ? {} : { jan2018Value: lot.jan2018Value?.times(share) ?? null }),
    });
    remaining = remaining.minus(take);
    if (take.equals(lot.quantity)) lots.shift();
    else lots[0] = scaleLot(lot, decimal(1).minus(share));
  }
  return { matches, uncovered: remaining };
}

export type AssetLotInput = {
  trades: Trade[];
  openingPositions: OpeningPosition[];
  stockSplits?: readonly StockSplitEvent[];
  demergerAdjustments?: readonly DemergerAdjustment[];
  through: string;
  /** Price per unit as traded on 31 January 2018 (not adjusted for later splits); undefined when unknown. */
  jan2018Price?: number;
  /** Equity categories use the 31 January 2018 rule; others ignore it. */
  grandfathered: boolean;
  /** Lots of the parent at each demerger, keyed by event id, for a demerged child. */
  parentSnapshots?: ReadonlyMap<string, Lot[]>;
};

/** Replays one asset's records into FIFO lots and the disposals made from them. */
export function buildAssetLots(input: AssetLotInput): AssetLotResult {
  let events;
  try {
    events = positionEvents({
      openingPositions: input.openingPositions, trades: input.trades, stockSplits: input.stockSplits,
      demergerAdjustments: input.demergerAdjustments, through: input.through,
    });
  } catch (error) {
    if (error instanceof StockSplitError) return { status: "unavailable", reason: error.message };
    throw error;
  }
  let lots: Lot[] = [];
  const disposals: Disposal[] = [];
  const demergerSnapshots = new Map<string, Lot[]>();
  let stamped = false;
  // Lots held at the end of 31 January 2018 take that day's value, before any later split or bonus.
  const stampJan2018 = () => {
    if (stamped || !input.grandfathered) return;
    stamped = true;
    lots = lots.map((lot) => (lot.acquiredOn !== null && lot.acquiredOn < grandfatheringCutoff
      ? { ...lot, jan2018Value: input.jan2018Price === undefined ? null : lot.quantity.times(input.jan2018Price) }
      : lot));
  };

  for (const event of events) {
    const day = getCalendarDatePart(event.date) ?? event.date;
    if (day >= grandfatheringCutoff) stampJan2018();
    if (event.type === "opening") {
      const position = event.position;
      lots.push({
        recordId: position.id, source: "opening", acquiredOn: getOpeningPositionAcquisitionDate(position),
        quantity: decimal(position.quantity), cost: decimal(position.quantity).times(position.averageCostPrice),
      });
    } else if (event.type === "split") {
      const total = lots.reduce((sum, lot) => sum.plus(lot.quantity), decimal(0));
      const next = splitQuantity(total, event.split);
      if (event.split.kind === "split") {
        const factor = decimal(event.split.newShares).dividedBy(event.split.oldShares);
        // Each lot keeps its date and cost; only the number of units changes.
        lots = lots.map((lot) => ({ ...lot, quantity: lot.quantity.times(factor) }));
      } else if (next.greaterThan(total)) {
        // Bonus shares: a new lot at nil cost, acquired when allotted.
        lots.push({
          recordId: event.split.id, source: "bonus",
          acquiredOn: event.split.creditedDate ?? event.split.availableFrom ?? event.split.effectiveDate,
          quantity: next.minus(total), cost: decimal(0),
        });
      }
    } else if (event.type === "demerger") {
      const adjustment = event.adjustment;
      if (adjustment.kind === "retainedCost") {
        demergerSnapshots.set(adjustment.eventId, lots.map((lot) => ({ ...lot })));
        const fraction = decimal(adjustment.retainedFraction);
        lots = lots.map((lot) => ({
          ...lot,
          cost: lot.cost?.times(fraction) ?? null,
          ...(lot.jan2018Value === undefined ? {} : { jan2018Value: lot.jan2018Value?.times(fraction) ?? null }),
        }));
      } else {
        lots.push(...childLots(adjustment, input.parentSnapshots?.get(adjustment.eventId)));
      }
    } else {
      const trade = event.trade;
      const soldOn = getCalendarDatePart(trade.date);
      if (trade.type === "buy") {
        lots.push({
          recordId: trade.id, source: "buy", acquiredOn: soldOn,
          quantity: decimal(trade.quantity), cost: decimal(trade.totalValue).plus(tradeFees(trade)),
        });
      } else if (trade.type === "transferIn") {
        // Its original purchase date isn't recorded, so any sale from it needs a date.
        lots.push({
          recordId: trade.id, source: "transferIn", acquiredOn: null, quantity: decimal(trade.quantity),
          cost: trade.acquisitionCostPerUnit === undefined ? null : decimal(trade.acquisitionCostPerUnit).times(trade.quantity),
        });
      } else {
        const { matches, uncovered } = consume(lots, decimal(trade.quantity));
        disposals.push({
          trade, soldOn: soldOn ?? trade.date, kind: trade.type === "sell" ? "sale" : "transferOut",
          saleValue: trade.type === "sell" ? decimal(trade.totalValue).minus(tradeFees(trade)) : decimal(0),
          matches, oversold: uncovered.greaterThan(0),
        });
      }
    }
  }
  stampJan2018();
  return { status: "ok", disposals, lots, demergerSnapshots };
}

/**
 * A demerged company's lots mirror the parent's lots on the demerger date:
 * same purchase dates, the units received, and the catalogue's share of cost.
 */
function childLots(adjustment: Extract<DemergerAdjustment, { kind: "entitlement" }>, parentLots: Lot[] | undefined): Lot[] {
  const quantity = decimal(adjustment.quantity);
  const cost = decimal(adjustment.cost);
  const parentQuantity = parentLots?.reduce((sum, lot) => sum.plus(lot.quantity), decimal(0)) ?? decimal(0);
  const parentCost = parentLots?.reduce((sum, lot) => (lot.cost === null ? sum : sum.plus(lot.cost)), decimal(0)) ?? decimal(0);
  if (!parentLots?.length || parentQuantity.isZero() || parentCost.isZero() || parentLots.some((lot) => lot.cost === null)) {
    return [{ recordId: adjustment.eventId, source: "demerger", acquiredOn: adjustment.firstAcquisitionDate, quantity, cost }];
  }
  return parentLots.map((lot) => ({
    recordId: lot.recordId,
    source: "demerger" as const,
    acquiredOn: lot.acquiredOn,
    quantity: quantity.times(lot.quantity).dividedBy(parentQuantity),
    cost: cost.times(lot.cost!).dividedBy(parentCost),
    ...(lot.jan2018Value === undefined ? {} : {
      jan2018Value: lot.jan2018Value === null || lot.cost!.isZero() ? null
        : lot.jan2018Value.times(cost.times(lot.cost!).dividedBy(parentCost)).dividedBy(lot.cost!),
    }),
  }));
}
