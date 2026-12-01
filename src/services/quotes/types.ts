import type {
  Asset,
  HistoricalQuote,
  Quote,
  QuoteCache,
} from "@/src/types";

import type { ExchangeCloseLoader } from "./exchangeClose";

export type QuoteFetcher = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export type QuoteNow = () => string;

export type QuoteSuccess = {
  ok: true;
  quote: Quote;
};

export type QuoteFailure = {
  error: string;
  fallbackQuote?: Quote;
  ok: false;
};

export type QuoteResult = QuoteSuccess | QuoteFailure;

export type HistoricalPriceSuccess = {
  ok: true;
  quote: HistoricalQuote;
};

export type HistoricalPriceFailure = {
  error: string;
  ok: false;
};

export type HistoricalPriceResult =
  | HistoricalPriceSuccess
  | HistoricalPriceFailure;

export type QuoteProviderInput = {
  asset: Asset;
  fetcher?: QuoteFetcher;
  now?: QuoteNow;
  signal?: AbortSignal;
};

export type HistoricalPriceProviderInput = {
  asset: Asset;
  fetcher?: QuoteFetcher;
  now?: QuoteNow;
  targetMonth: string;
};

export type ResolveQuoteInput = QuoteProviderInput & {
  cachedQuote?: Quote;
};

export type RefreshQuotesInput = {
  assets: Asset[];
  cachedQuotes?: QuoteCache;
  fetcher?: QuoteFetcher;
  /** Loads an exchange's closing-price file; one download per refresh by default (#906). */
  loadExchangeClose?: ExchangeCloseLoader;
  now?: QuoteNow;
  signal?: AbortSignal;
};

export type QuoteRefreshFailure = {
  assetId: string;
  error: string;
};

export type QuoteRefreshTimeout = {
  assetId: string;
  error: string;
};

/** The price sources a refresh can ask (#906). */
export type QuoteProviderName = "yahoo" | "nse" | "bse" | "coingecko" | "amfi";

export type QuoteProviderOutcome =
  | { ok: true; source: QuoteProviderName }
  | { error: string; ok: false; source: QuoteProviderName };

export type QuoteRefreshResult = {
  failed: QuoteRefreshFailure[];
  /** Per provider: whether any request succeeded, and the last error. */
  providers?: Partial<Record<QuoteProviderName, { error?: string; succeeded: boolean }>>;
  quoteCache: QuoteCache;
  timedOut: QuoteRefreshTimeout[];
  updated: string[];
};
