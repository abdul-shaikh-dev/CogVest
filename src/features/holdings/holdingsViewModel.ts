import { assetClassLabel } from "@/src/components/common";
import { instrumentTypeLabel, sectorTypeLabel } from "@/src/domain/assets";
import { hasDayChangeOn, holdingDayChangeAmount, type DayChangeHolding } from "@/src/domain/dayChange";
import { formatCompactINR, formatINR, formatPercentage } from "@/src/domain/formatters";
import { normalizeMoney } from "@/src/domain/precision";
import type { QuoteFreshnessSummary } from "@/src/services/quotes";
import type { Asset } from "@/src/types";

import {
  matchesFilter,
  matchesHoldingType,
  type HoldingFilter,
  type HoldingReviewItem,
  type HoldingSort,
  type HoldingTypeFilter,
} from "./holdingsReview";

// Pure view logic for the Holdings screen and its sections.

export const typeOrder: HoldingTypeFilter[] = ["all", "stocks", "mutual-funds", "etfs", "debt", "crypto"];

export const filterOrder: HoldingFilter[] = [
  "all",
  "winners",
  "losers",
  "high-allocation",
];

export const sortOrder: HoldingSort[] = ["value", "weight", "pnl-pct", "name"];

const filterLabels: Record<HoldingFilter, string> = {
  all: "All",
  "high-allocation": "High allocation",
  losers: "Losers",
  winners: "Winners",
};

const typeLabels: Record<HoldingTypeFilter, string> = {
  all: "All",
  crypto: "Crypto",
  debt: "Debt",
  etfs: "ETFs",
  "mutual-funds": "Mutual funds",
  stocks: "Stocks",
};

/** Each sort's short mark, label and the list heading it gives. */
const sortLabels: Record<HoldingSort, { mark: string; option: string; order: string }> = {
  name: { mark: "A–Z", option: "Name", order: "Name order" },
  "pnl-pct": { mark: "%", option: "Holding P&L %", order: "P&L % order" },
  value: { mark: "₹", option: "Value", order: "Value order" },
  weight: { mark: "Wt", option: "Weight", order: "Weight order" },
};

export function getSortLabel(sort: HoldingSort) {
  return sortLabels[sort].option;
}

export function getSortMark(sort: HoldingSort) {
  return sortLabels[sort].mark;
}

export function getTypeLabel(type: HoldingTypeFilter) {
  return typeLabels[type];
}

/** The type menu: All, then the types the list holds, keeping the current one. */
export function getAvailableTypes(items: HoldingReviewItem[], selected: HoldingTypeFilter) {
  return typeOrder.filter((type) => type === "all" || type === selected
    || items.some((item) => matchesHoldingType(item.holding.asset, type)));
}

/** Whether the sheet holds anything but the defaults, which Clear resets. */
export function hasFilterChanges(filter: HoldingFilter, sort: HoldingSort) {
  return filter !== "all" || sort !== "value";
}

/** The list heading's first part, naming the order. */
export function getListOrderText(sort: HoldingSort) {
  return sortLabels[sort].order;
}

/** The Filter button names the active result filter, so a filtered list never looks complete. */
export function getFilterButtonText(filter: HoldingFilter) {
  return filter === "all" ? "Filter" : `Filter · ${getFilterLabel(filter)}`;
}

/** Header subtitle: market positions, then PPF, EPF and FD records when present. */
export function getHoldingsSubtitle({
  epfAccounts,
  fixedDeposits = 0,
  marketPositions,
  ppfRecords,
}: {
  epfAccounts: number;
  fixedDeposits?: number;
  marketPositions: number;
  ppfRecords: number;
}) {
  return `${marketPositions} market ${marketPositions === 1 ? "position" : "positions"}${ppfRecords > 0 ? ` · PPF ${ppfRecords}` : ""}${epfAccounts > 0 ? ` · EPF ${epfAccounts}` : ""}${fixedDeposits > 0 ? ` · FD ${fixedDeposits}` : ""}`;
}

export function getQuoteStatus({
  failed,
  isRefreshing,
  quoteFreshness,
  refreshError,
  timedOut,
}: {
  failed: number;
  isRefreshing: boolean;
  quoteFreshness: QuoteFreshnessSummary;
  refreshError?: string;
  timedOut: number;
}) {
  const counts = `Current ${quoteFreshness.current} · Stale ${quoteFreshness.stale} · Manual ${quoteFreshness.manual} · Missing ${quoteFreshness.missing}`;

  if (isRefreshing) {
    return {
      detail: counts,
      prominent: false,
      title: "Refreshing quotes...",
    };
  }

  if (refreshError) {
    return { detail: `${counts}. ${refreshError}`, prominent: true, title: "Prices not saved" };
  }

  if (failed > 0 || timedOut > 0) {
    const outcomes = [
      failed > 0 ? `${failed} failed` : "",
      timedOut > 0 ? `${timedOut} timed out` : "",
    ].filter(Boolean);
    const usablePriceCount = quoteFreshness.total - quoteFreshness.missing;

    return {
      detail: `${counts}. ${outcomes.join(" · ")}. ${
        usablePriceCount > 0
          ? "Existing prices remain available."
          : "No usable prices are available."
      }`,
      prominent: usablePriceCount === 0 || quoteFreshness.missing > 0,
      title:
        usablePriceCount > 0
          ? "Refresh partially completed"
          : "Quote refresh failed",
    };
  }

  if (quoteFreshness.status === "empty") {
    return {
      detail: "Quote coverage appears after your first holding.",
      prominent: false,
      title: "No holdings to price",
    };
  }

  const prominent = quoteFreshness.missing > 0;
  const title = prominent
    ? "Price coverage needs attention"
    : quoteFreshness.status === "current"
      ? "Prices up to date"
      : "Using saved prices";

  return {
    detail: counts,
    prominent,
    title,
  };
}

export function getFilterCounts(
  items: HoldingReviewItem[],
  allocationAvailable: boolean,
): Record<HoldingFilter, number> {
  return Object.fromEntries(filterOrder.map((filter) => [
    filter,
    filter === "high-allocation" && !allocationAvailable
      ? 0
      : items.filter((item) => matchesFilter(item, filter)).length,
  ])) as Record<HoldingFilter, number>;
}

export function getFilterLabel(filter: HoldingFilter) {
  return filterLabels[filter];
}

export function formatClassification(item: HoldingReviewItem) {
  return [
    assetClassLabel(item.holding.asset.assetClass),
    instrumentTypeLabel(item.holding.asset.instrumentType ?? "other"),
    sectorTypeLabel(item.holding.asset.sectorType ?? "other"),
  ].join(" · ");
}

export function formatQuantity(value: number) {
  return Number.isInteger(value)
    ? value.toString()
    : value.toFixed(4).replace(/0+$/, "");
}

export function formatSignedCompactINR(value: number) {
  const amount = formatCompactINR(value);

  return value > 0 ? `+${amount}` : amount;
}

/** Exact INR with a plus sign for gains; losses keep formatINR's minus. */
export function formatSignedINR(value: number) {
  const amount = formatINR(value);

  return value > 0 ? `+${amount}` : amount;
}

export function formatHoldingWeight(value: number) {
  if (value > 0 && value < 0.05) return "<0.1%";
  return `${value.toFixed(1)}%`;
}

export function isRawIsin(value: string) {
  return /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/u.test(value.trim().toUpperCase());
}

export function getHoldingRowIdentity(asset: Asset) {
  const instrumentType =
    asset.instrumentType ??
    (asset.assetClass === "stock" ? "stock" : "other");
  const parts = [
    isRawIsin(asset.symbol) ? undefined : asset.symbol,
    instrumentTypeLabel(instrumentType),
    instrumentType === "mutualFund"
      ? assetClassLabel(asset.assetClass)
      : undefined,
  ];

  return parts.filter(Boolean).join(" · ");
}

export function getHoldingRowAccessibilityLabel({
  changeDay,
  identity,
  item,
  masked,
  minimal,
  weightAvailable,
}: {
  /** Set when the list shows Today (#901); see HoldingRow. */
  changeDay?: { date: string; isToday: boolean } | null;
  identity: string;
  item: HoldingReviewItem;
  masked: boolean;
  minimal: boolean;
  weightAvailable: boolean;
}) {
  const { holding } = item;
  const currentValue =
    holding.currentValue === null
      ? "Current value unavailable"
      : masked
        ? "Current value hidden"
        : `Current value ${formatINR(holding.currentValue)}`;
  const invested = masked
    ? "Invested value hidden"
    : `Invested ${formatINR(holding.totalInvested)}`;
  const pnl =
    holding.unrealisedPnL === null
      ? "Unrealised P and L unavailable"
      : masked
        ? `Unrealised P and L hidden, ${formatPercentage(holding.unrealisedPnLPct ?? 0)}`
        : `Unrealised P and L ${formatINR(holding.unrealisedPnL)}, ${formatPercentage(holding.unrealisedPnLPct ?? 0)}`;
  const today = changeDay === undefined ? null : getHoldingTodayChange(holding, changeDay);
  const todayLabel = !today ? null
    : today.kind === "note" ? `Today's change: ${today.text === "—" ? "unavailable" : today.text}`
      : masked ? `Today's change hidden, ${formatPercentage(today.percentage)}`
        : `Today's change ${formatINR(today.amount)}, ${formatPercentage(today.percentage)}`;
  const weight = weightAvailable
    ? `Weight ${formatHoldingWeight(item.allocationPct)}`
    : "Weight unavailable";

  return [
    `Open ${holding.asset.name} details`,
    identity,
    currentValue,
    ...(minimal ? [] : [invested, todayLabel ?? pnl]),
    weight,
  ].join(". ");
}

const navFundTypes = new Set(["mutualFund", "liquidFund", "arbitrageFund"]);

export type HoldingTodayChange =
  | { kind: "value"; amount: number; percentage: number }
  | { kind: "note"; text: string };

/**
 * A row's Today column (#901): its change on the day the Dashboard line
 * covers, or a short reason there is none. A fund whose NAV for today isn't
 * out yet says so instead of reading as unchanged.
 */
export function getHoldingTodayChange(
  holding: DayChangeHolding,
  day: { date: string; isToday: boolean } | null,
): HoldingTodayChange {
  if (day && hasDayChangeOn(holding, day.date)) {
    return {
      kind: "value",
      amount: normalizeMoney(holdingDayChangeAmount(holding)!),
      percentage: holding.dayChangePct!,
    };
  }
  if (!day?.isToday || holding.valuation.status === "pending") return { kind: "note", text: "—" };
  return navFundTypes.has(holding.asset.instrumentType ?? "") ? { kind: "note", text: "NAV after 9 pm" } : { kind: "note", text: "Not priced today" };
}

const shortMonths = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const shortWeekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** The note under the market list: what the P&L column means right now (#901). */
export function getHoldingsListFootnote(basis: "overall" | "today", day: { date: string; isToday: boolean } | null) {
  if (basis === "overall") return "Returns are since investment, not today. Weight excludes cash and PPF.";
  if (!day) return "No day change yet. Refresh prices to see today's change. Weight excludes cash and PPF.";
  if (day.isToday) return "Change on today's prices. Weight excludes cash and PPF.";
  const [year, month, date] = day.date.split("-").map(Number);
  const weekday = shortWeekdays[new Date(Date.UTC(year, month - 1, date)).getUTCDay()];
  return `No prices yet today. Showing ${weekday} ${date} ${shortMonths[month - 1]}, the last trading day. Weight excludes cash and PPF.`;
}
