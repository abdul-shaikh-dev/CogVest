import type { Currency } from "./asset";

/** nse and bse are the exchanges' own closing prices, the fallback for listings (#906). */
export type QuoteSource = "amfi" | "yahoo" | "nse" | "bse" | "coingecko" | "manual";

export type Quote = {
  assetId: string;
  /** When the price was set at the source: market time, or the NAV date for AMFI. */
  asOf: string;
  /** When CogVest fetched it. Absent on quotes saved before #658, whose asOf was the fetch time. */
  fetchedAt?: string;
  currency: Currency;
  dayChangeAbs?: number;
  dayChangePct?: number;
  price: number;
  source: QuoteSource;
};

export type HistoricalPriceBasis =
  | "historical-close"
  | "reconciled-historical-close"
  | "cached-historical-close"
  | "latest-local-fallback"
  | "manual-fallback"
  | "demerger-cost-basis"
  | "unavailable";

export type HistoricalQuote = {
  assetId: string;
  asOfMonth: string;
  basis: HistoricalPriceBasis;
  currency: Currency;
  fetchedAt: string;
  price: number;
  source: QuoteSource;
};

export function historicalQuoteCacheKey(assetId: string, asOfMonth: string) {
  return `${assetId}:${asOfMonth}`;
}

export type QuoteCache = Record<string, Quote>;
export type HistoricalQuoteCache = Record<string, HistoricalQuote>;
