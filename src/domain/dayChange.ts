import { decimal, normalizeMoney, normalizePercentage, normalizeUnitPrice, sumFinancialValues } from "@/src/domain/precision";
import { formatLocalCalendarDate, getCalendarDatePart } from "@/src/domain/dates";
import type { DailyPricePoint, Holding, Quote } from "@/src/types";

/**
 * Today's change (#901). A holding's day change belongs to the trading day of
 * its price; the portfolio's covers only holdings priced on the same day, so
 * different days are never mixed and an earlier day never reads as today.
 */

/** The trading day a quote's price belongs to: the NAV date for AMFI, the local market date otherwise. */
export function quoteSessionDate(quote: Pick<Quote, "asOf" | "source">) {
  if (quote.source === "amfi") return getCalendarDatePart(quote.asOf);
  const instant = new Date(quote.asOf);
  return Number.isNaN(instant.getTime()) ? getCalendarDatePart(quote.asOf) : formatLocalCalendarDate(instant);
}

const weekday = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
const addDays = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** True when no weekday falls strictly between the two dates, so `previous` is the trading day before `next`. */
export function isPreviousBusinessDay(previous: string, next: string) {
  if (previous >= next) return false;
  for (let day = addDays(previous, 1); day < next; day = addDays(day, 1)) {
    const dow = weekday(day);
    if (dow !== 0 && dow !== 6) return false;
  }
  return true;
}

/**
 * Adds a day change to a fresh AMFI quote from the previous published NAV
 * (owner decision on #901). The previous NAV comes from the cached chart
 * history when it runs up to this NAV's date, so its last earlier point is the
 * one published before; otherwise from the NAV CogVest last saw, or the
 * history's latest earlier point, accepted only from the trading day before.
 * Without a confirmed previous NAV the quote keeps no day change.
 */
export function withFundDayChange({ cached, history = [], next }: {
  cached?: Quote;
  history?: readonly DailyPricePoint[];
  next: Quote;
}): Quote {
  const { dayChangeAbs: _abs, dayChangePct: _pct, ...base } = next;
  if (next.source !== "amfi") return next;
  const navDate = quoteSessionDate(next);
  if (!navDate) return base;
  // A re-fetch of the same NAV keeps the change already worked out for it.
  if (cached?.source === "amfi" && quoteSessionDate(cached) === navDate && cached.price === next.price) {
    return cached.dayChangePct === undefined ? base
      : { ...base, dayChangeAbs: cached.dayChangeAbs, dayChangePct: cached.dayChangePct };
  }
  const sorted = [...history].filter((point) => point.close > 0).sort((a, b) => a.date.localeCompare(b.date));
  const earlier = sorted.filter((point) => point.date < navDate);
  let previous: { date: string; price: number } | undefined;
  if (sorted.some((point) => point.date === navDate) && earlier.length > 0) {
    const point = earlier[earlier.length - 1];
    previous = { date: point.date, price: point.close };
  } else {
    const candidates = [
      ...(cached?.source === "amfi" && cached.price > 0 ? [{ date: quoteSessionDate(cached), price: cached.price }] : []),
      ...(earlier.length > 0 ? [{ date: earlier[earlier.length - 1].date, price: earlier[earlier.length - 1].close }] : []),
    ].filter((candidate): candidate is { date: string; price: number } => candidate.date !== null
      && isPreviousBusinessDay(candidate.date, navDate));
    previous = candidates[0];
  }
  if (!previous) return base;
  const change = decimal(next.price).minus(previous.price);
  return {
    ...base,
    dayChangeAbs: normalizeUnitPrice(change),
    dayChangePct: normalizePercentage(change.dividedBy(previous.price).times(100)),
  };
}

/** A holding's day change in rupees, from its value and percentage. Null when the move can't be undone (−100% or worse). */
export function holdingDayChangeAmount(holding: Pick<Holding, "calculationBasis" | "currentValue" | "dayChangePct">) {
  if (holding.dayChangePct === undefined) return null;
  const value = decimal(holding.calculationBasis?.currentValue ?? holding.currentValue ?? 0);
  const multiplier = decimal(1).plus(decimal(holding.dayChangePct).dividedBy(100));
  if (multiplier.lessThanOrEqualTo(0)) return null;
  return value.minus(value.dividedBy(multiplier));
}

export type DayChangeHolding = Pick<Holding, "calculationBasis" | "currentValue" | "dayChangePct" | "valuation"> & {
  asset: Pick<Holding["asset"], "id" | "instrumentType">;
  /** The trading day of the price used, when it came from a quote. */
  dayChangeDate?: string;
};

export type PortfolioDayChangeSummary =
  | { status: "none"; total: number }
  | {
    status: "available";
    /** The trading day covered: today, or the last day any holding traded. */
    date: string;
    isToday: boolean;
    absolute: number;
    percentage: number;
    /** Holdings priced on that day, out of every priced holding. */
    covered: number;
    total: number;
    /** Funds whose NAV for `date` isn't out yet; only while `isToday`. */
    fundsPending: number;
  };

const fundTypes = new Set(["mutualFund", "liquidFund", "arbitrageFund"]);

/** Whether a holding's day change belongs to `date`. */
export function hasDayChangeOn(holding: DayChangeHolding, date: string) {
  return holding.dayChangeDate === date && holding.dayChangePct !== undefined && holdingDayChangeAmount(holding) !== null;
}

/**
 * The portfolio's change for today, or for the last trading day when nothing
 * is priced today. Only holdings priced on that day count, and the percentage
 * is of their value, so partial coverage is stated rather than diluted.
 */
export function calculateDayChangeSummary(holdings: readonly DayChangeHolding[], today: string): PortfolioDayChangeSummary {
  const priced = holdings.filter((holding) => holding.valuation.status !== "pending");
  const dated = priced.filter((holding) => holding.dayChangeDate && holding.dayChangePct !== undefined
    && holding.dayChangeDate <= today && holdingDayChangeAmount(holding) !== null);
  if (dated.length === 0) return { status: "none", total: priced.length };
  const date = dated.some((holding) => holding.dayChangeDate === today)
    ? today
    : dated.map((holding) => holding.dayChangeDate!).sort().at(-1)!;
  const included = dated.filter((holding) => holding.dayChangeDate === date);
  const absolute = sumFinancialValues(included.map((holding) => holdingDayChangeAmount(holding)!));
  const value = sumFinancialValues(included.map((holding) => holding.calculationBasis?.currentValue ?? holding.currentValue ?? 0));
  const previous = value.minus(absolute);
  const isToday = date === today;
  const fundsPending = isToday
    ? priced.filter((holding) => !included.includes(holding) && fundTypes.has(holding.asset.instrumentType ?? "")
      && holding.valuation.status === "fetched").length
    : 0;
  return {
    status: "available",
    date,
    isToday,
    absolute: normalizeMoney(absolute),
    percentage: previous.greaterThan(0) ? normalizePercentage(absolute.dividedBy(previous).times(100)) : 0,
    covered: included.length,
    total: priced.length,
    fundsPending,
  };
}
