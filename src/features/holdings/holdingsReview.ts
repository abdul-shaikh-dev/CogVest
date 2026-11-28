import type { ConsolidatedHoldingRow } from "@/src/domain/calculations";
import {
  decimal,
  normalizeMoney,
  normalizePercentage,
  sumFinancialValues,
} from "@/src/domain/precision";
import type { Asset, AssetClass, Holding, InstrumentType, OpeningPosition, Trade } from "@/src/types";
import { getCalendarDatePart } from "@/src/domain/dates";
import type { HoldingWithQuoteMetadata } from "@/src/hooks/useQuoteRefresh";

/** Earliest recorded purchase, not the acquisition date of remaining disposal lots. */
export function getFirstRecordedPurchase(
  positions: OpeningPosition[],
  trades: Trade[],
): string | null {
  const dates = [
    ...positions.map((position) => position.date),
    ...trades
      .filter((trade) => trade.type === "buy")
      .map((trade) => trade.date),
  ].map((date) => (date === null ? null : getCalendarDatePart(date)));
  if (!dates.length || dates.some((date) => date === null)) return null;
  return (dates as string[]).sort()[0];
}

export type { HoldingWithQuoteMetadata } from "@/src/hooks/useQuoteRefresh";

export type HoldingReviewItem = {
  allocationPct: number;
  holding: HoldingWithQuoteMetadata;
  initialAllocationPct: number;
};

/** One kind of holding, from the type menu (#860). "all" shows every type. */
export type HoldingTypeFilter = "all" | "stocks" | "mutual-funds" | "etfs" | "debt" | "crypto";

/** A result filter from the Filter sheet; combines with the type (#860). */
export type HoldingFilter = "all" | "winners" | "losers" | "high-allocation";

/** The market list's order (#860). Value order is the default. */
export type HoldingSort = "value" | "weight" | "pnl-pct" | "name";

const fundInstruments = new Set<InstrumentType>(["arbitrageFund", "liquidFund", "mutualFund"]);

/**
 * Stocks, Mutual funds and ETFs go by instrument, falling back to the asset
 * class when the instrument is missing or "other". Debt and Crypto go by asset
 * class, so a debt fund is under both Mutual funds and Debt.
 */
export function matchesHoldingType(asset: Asset, type: HoldingTypeFilter) {
  if (type === "all") return true;
  if (type === "debt" || type === "crypto") return asset.assetClass === type;
  const instrument = asset.instrumentType;
  const kind = instrument && fundInstruments.has(instrument) ? "mutual-funds"
    : instrument === "stock" ? "stocks"
      : instrument === "etf" ? "etfs"
        : instrument === undefined || instrument === "other"
          ? asset.assetClass === "stock" ? "stocks" : asset.assetClass === "etf" ? "etfs" : undefined
          : undefined;
  return kind === type;
}

export type ExposureSegment = {
  color: "blue" | "green" | "violet";
  count: number;
  key: "equity" | "debt" | "crypto";
  label: string;
  percentage: number;
  value: number;
};

export function createHoldingReviewItems(
  holdings: HoldingWithQuoteMetadata[],
  rows: ConsolidatedHoldingRow[],
): HoldingReviewItem[] {
  const rowsByAssetId = new Map(rows.map((row) => [row.asset.id, row]));

  return holdings
    .map((holding) => {
      const row = rowsByAssetId.get(holding.asset.id);

      return {
        allocationPct: row?.currentAllocationPct ?? 0,
        holding,
        initialAllocationPct: row?.initialAllocationPct ?? 0,
      };
    })
    .sort(
      (left, right) =>
        (right.holding.currentValue ?? -1) - (left.holding.currentValue ?? -1),
    );
}

export function getHoldingReviewSummary(items: HoldingReviewItem[]) {
  const valuedItems = items.filter(
    (item) => item.holding.valuation.status !== "pending",
  );
  const dominant = [...valuedItems].sort(
    (left, right) => right.allocationPct - left.allocationPct,
  )[0];
  const bestReturn = valuedItems
    .filter(
      (item) =>
        item.holding.unrealisedPnL !== null && item.holding.unrealisedPnL > 0,
    )
    .sort(
      (left, right) =>
        (right.holding.unrealisedPnLPct ?? 0) -
        (left.holding.unrealisedPnLPct ?? 0),
    )[0];
  const topThreeAllocationPct = [...valuedItems]
    .sort((left, right) => right.allocationPct - left.allocationPct)
    .slice(0, 3);

  return {
    bestReturn,
    dominant,
    topThreeAllocationPct: normalizePercentage(
      sumFinancialValues(
        topThreeAllocationPct.map((item) => item.allocationPct),
      ),
    ),
  };
}

export function getExposureSegments(
  items: HoldingReviewItem[],
): ExposureSegment[] {
  if (items.some((item) => item.holding.valuation.status === "pending")) {
    return [];
  }

  const groups: ExposureSegment[] = [
    {
      color: "green",
      count: 0,
      key: "equity",
      label: "Equity",
      percentage: 0,
      value: 0,
    },
    {
      color: "blue",
      count: 0,
      key: "debt",
      label: "Debt",
      percentage: 0,
      value: 0,
    },
    {
      color: "violet",
      count: 0,
      key: "crypto",
      label: "Crypto",
      percentage: 0,
      value: 0,
    },
  ];
  const totalValue = sumFinancialValues(
    items.map(
      (item) =>
        item.holding.calculationBasis?.currentValue ??
        item.holding.currentValue ??
        0,
    ),
  );
  const preciseValues = new Map(
    groups.map((group) => [group.key, decimal(0)] as const),
  );

  for (const item of items) {
    const key = getExposureKey(item.holding.asset.assetClass);
    const group = groups.find((candidate) => candidate.key === key);

    if (group) {
      group.count += 1;
      preciseValues.set(
        group.key,
        preciseValues
          .get(group.key)!
          .plus(
            item.holding.calculationBasis?.currentValue ??
              item.holding.currentValue ??
              0,
          ),
      );
    }
  }

  return groups
    .filter((group) => group.count > 0)
    .map((group) => {
      const preciseValue = preciseValues.get(group.key)!;

      return {
        ...group,
        percentage: totalValue.isZero()
          ? 0
          : normalizePercentage(preciseValue.dividedBy(totalValue).times(100)),
        value: normalizeMoney(preciseValue),
      };
    });
}

export function filterHoldingReviewItems(
  items: HoldingReviewItem[],
  filter: HoldingFilter,
  searchQuery: string,
  type: HoldingTypeFilter = "all",
) {
  return items.filter(
    (item) =>
      matchesHoldingType(item.holding.asset, type) &&
      matchesFilter(item, filter) &&
      matchesSearch(item.holding, searchQuery),
  );
}

function getExposureKey(assetClass: AssetClass) {
  if (assetClass === "stock" || assetClass === "etf") {
    return "equity";
  }

  return assetClass;
}

/**
 * The list in the chosen order (#860). Items arrive in value order, which also
 * breaks ties. Holdings without the sorted figure stay, after the others.
 */
export function sortHoldingReviewItems(items: HoldingReviewItem[], sort: HoldingSort): HoldingReviewItem[] {
  if (sort === "value") return items;
  if (sort === "name") {
    return items
      .map((item, index) => ({ index, item }))
      .sort((left, right) =>
        left.item.holding.asset.name.localeCompare(right.item.holding.asset.name, "en-IN", { sensitivity: "base" })
        || left.index - right.index)
      .map(({ item }) => item);
  }
  const figure = (item: HoldingReviewItem) => sort === "weight"
    ? item.holding.valuation.status === "pending" ? null : item.allocationPct
    : item.holding.unrealisedPnLPct ?? null;
  return items
    .map((item, index) => ({ figure: figure(item), index, item }))
    .sort((left, right) => {
      if (left.figure === null || right.figure === null) {
        return left.figure === right.figure ? left.index - right.index : left.figure === null ? 1 : -1;
      }
      return right.figure - left.figure || left.index - right.index;
    })
    .map(({ item }) => item);
}

export function matchesFilter(item: HoldingReviewItem, filter: HoldingFilter) {
  if (filter === "winners") {
    return (
      item.holding.unrealisedPnL !== null && item.holding.unrealisedPnL >= 0
    );
  }

  if (filter === "losers") {
    return (
      item.holding.unrealisedPnL !== null && item.holding.unrealisedPnL < 0
    );
  }

  if (filter === "high-allocation") {
    return item.allocationPct >= 10;
  }

  return true;
}

function matchesSearch(holding: Holding, query: string) {
  const normalizedQuery = query.trim().toLowerCase();

  if (!normalizedQuery) {
    return true;
  }

  return [
    holding.asset.name,
    holding.asset.symbol,
    holding.asset.ticker,
    holding.asset.assetClass,
    holding.asset.instrumentType,
    holding.asset.sectorType,
  ]
    .filter((value): value is string => Boolean(value))
    .some((value) => value.toLowerCase().includes(normalizedQuery));
}
