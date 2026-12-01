import type { Asset, Quote, QuoteCache } from "@/src/types";
import { getV1AssetCurrencyIssue } from "@/src/domain/portfolioCurrency";

import type {
  QuoteProviderName,
  QuoteProviderOutcome,
  QuoteRefreshFailure,
  QuoteRefreshResult,
  QuoteRefreshTimeout,
  QuoteResult,
  RefreshQuotesInput,
  ResolveQuoteInput,
} from "./types";
import { fetchCoinGeckoQuote } from "./coinGecko";
import { fetchYahooQuote } from "./yahooFinance";
import {
  createExchangeCloseLoader,
  exchangeCloseSourceName,
  getExchangeCloseTarget,
  quoteFromExchangeClose,
  type ExchangeCloseLoader,
} from "./exchangeClose";
import { MARKET_TIME_FRESHNESS_THRESHOLD_MS } from "./freshness";
import { fetchAmfiQuote, isMutualFundAsset } from "../mutualFunds/amfiQuote";

export const QUOTE_REFRESH_TIMEOUT_MS = 10_000;
export const QUOTE_REFRESH_MAX_CONCURRENCY = 4;
/** How long a holding waits for an exchange's closing-price file (#906). */
export const EXCHANGE_CLOSE_TIMEOUT_MS = 20_000;

/** The provider asked first for an asset. */
export function primaryQuoteProvider(asset: Asset): QuoteProviderName | undefined {
  if (isMutualFundAsset(asset)) return "amfi";
  if (asset.assetClass === "debt" || asset.assetClass === "cash") return undefined;
  return asset.assetClass === "crypto" ? "coingecko" : "yahoo";
}

/**
 * Whether a just-fetched provider price is too old to be the latest close: its
 * market time is past the freshness window, as for a suspended listing or a
 * provider that stopped updating.
 */
export function isOldProviderPrice(quote: Quote, now: Date) {
  const marketTime = Date.parse(quote.asOf);
  return Number.isFinite(marketTime) && now.getTime() - marketTime > MARKET_TIME_FRESHNESS_THRESHOLD_MS;
}

const isNewer = (candidate: Quote, than: Quote | undefined) =>
  !than || Date.parse(candidate.asOf) > Date.parse(than.asOf);

function withTimeout<T>(promise: Promise<T>, ms: number, onTimeout: () => T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(onTimeout()), ms);
    void promise.then((value) => {
      clearTimeout(timer);
      resolve(value);
    });
  });
}

/**
 * The second source for NSE and BSE listings (#906): the exchange's own
 * closing price, used when Yahoo failed, timed out or returned an old price.
 * It is used only when it is newer than every price CogVest already has, so a
 * fallback never replaces a later Yahoo price with an earlier close.
 */
async function exchangeCloseFallback({
  asset,
  cachedQuote,
  loadFile,
  now,
  primaryQuote,
  record,
}: {
  asset: Asset;
  cachedQuote?: Quote;
  loadFile: ExchangeCloseLoader;
  now?: () => string;
  primaryQuote?: Quote;
  record: (outcome: QuoteProviderOutcome) => void;
}): Promise<QuoteResult | undefined> {
  const target = getExchangeCloseTarget(asset);
  if (!target) return undefined;
  const name = exchangeCloseSourceName(target.source);
  const loaded = await withTimeout(
    loadFile(target.source),
    EXCHANGE_CLOSE_TIMEOUT_MS,
    () => ({ error: `${name} closing prices did not arrive within ${EXCHANGE_CLOSE_TIMEOUT_MS / 1000} seconds.`, ok: false as const }),
  );
  record(loaded.ok ? { ok: true, source: target.source } : { error: loaded.error, ok: false, source: target.source });
  if (!loaded.ok) return { error: loaded.error, ok: false };
  const result = quoteFromExchangeClose(asset, loaded.file, now);
  if (!result.ok) return result;
  if (!isNewer(result.quote, primaryQuote) || !isNewer(result.quote, cachedQuote)) {
    return { error: `${name} closing price for ${loaded.file.date} is not newer than the price CogVest already has.`, ok: false };
  }
  return result;
}

export async function resolveQuote({
  asset,
  cachedQuote,
  fetcher,
  now,
  signal,
}: ResolveQuoteInput): Promise<QuoteResult> {
  const currencyIssue = getV1AssetCurrencyIssue(asset);

  if (currencyIssue) {
    return {
      error: currencyIssue,
      ok: false,
    };
  }

  let result: QuoteResult;
  if (isMutualFundAsset(asset)) {
    result = await fetchAmfiQuote({ asset, fetcher, now, signal });
  } else if (asset.assetClass === "debt") {
    if (cachedQuote) {
      return {
        ok: true,
        quote: cachedQuote,
      };
    }

    return {
      error: "Debt assets require a manual current price.",
      ok: false,
    };
  } else {
    result = asset.assetClass === "crypto"
      ? await fetchCoinGeckoQuote({ asset, fetcher, now, signal })
      : await fetchYahooQuote({ asset, fetcher, now, signal });
  }

  if (result.ok || !cachedQuote) {
    return result;
  }

  return {
    ...result,
    fallbackQuote: cachedQuote,
  };
}

type RefreshAttempt =
  | {
      kind: "completed";
      result: QuoteResult;
    }
  | {
      kind: "cancelled";
    }
  | {
      kind: "timedOut";
    };

function resolveQuoteWithDeadline(
  input: ResolveQuoteInput,
  signal?: AbortSignal,
): Promise<RefreshAttempt> {
  if (signal?.aborted) {
    return Promise.resolve({ kind: "cancelled" });
  }

  const controller = new AbortController();

  return new Promise((resolve) => {
    let settled = false;
    const finish = (attempt: RefreshAttempt) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timeoutId);
      signal?.removeEventListener("abort", handleCancellation);
      resolve(attempt);
    };
    const handleCancellation = () => {
      controller.abort();
      finish({ kind: "cancelled" });
    };
    const timeoutId = setTimeout(() => {
      controller.abort();
      finish({ kind: "timedOut" });
    }, QUOTE_REFRESH_TIMEOUT_MS);

    signal?.addEventListener("abort", handleCancellation, { once: true });
    void resolveQuote({
      ...input,
      signal: controller.signal,
    }).then((result) => {
      finish({ kind: "completed", result });
    });
  });
}

export async function refreshQuotes({
  assets,
  cachedQuotes = {},
  fetcher,
  loadExchangeClose,
  now,
  signal,
}: RefreshQuotesInput): Promise<QuoteRefreshResult> {
  const providerAssets = assets.filter(
    (asset) =>
      isMutualFundAsset(asset) ||
      (asset.assetClass !== "cash" && asset.assetClass !== "debt"),
  );
  const attempts: Array<RefreshAttempt | undefined> = new Array(
    providerAssets.length,
  );
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < providerAssets.length) {
      const index = nextIndex;
      nextIndex += 1;
      const asset = providerAssets[index];

      attempts[index] = await resolveQuoteWithDeadline(
        {
          asset,
          cachedQuote: cachedQuotes[asset.id],
          fetcher,
          now,
        },
        signal,
      );
    }
  }

  await Promise.all(
    Array.from(
      {
        length: Math.min(
          QUOTE_REFRESH_MAX_CONCURRENCY,
          providerAssets.length,
        ),
      },
      () => worker(),
    ),
  );

  // Second source for listings whose Yahoo price failed or is old (#906).
  const outcomes: QuoteProviderOutcome[] = [];
  const record = (outcome: QuoteProviderOutcome) => outcomes.push(outcome);
  const loadFile = loadExchangeClose ?? createExchangeCloseLoader({ fetcher, now });
  const nowDate = new Date(now ? now() : Date.now());
  await Promise.all(attempts.map(async (attempt, index) => {
    const asset = providerAssets[index];
    const provider = primaryQuoteProvider(asset);
    if (!attempt || attempt.kind === "cancelled" || !provider) return;
    if (attempt.kind === "timedOut") {
      record({ error: "Did not respond within 10 seconds.", ok: false, source: provider });
    } else if (attempt.result.ok) {
      record({ ok: true, source: provider });
    } else {
      record({ error: attempt.result.error, ok: false, source: provider });
    }
    if (provider !== "yahoo" || signal?.aborted) return;
    const primaryQuote = attempt.kind === "completed" && attempt.result.ok ? attempt.result.quote : undefined;
    if (primaryQuote && !isOldProviderPrice(primaryQuote, nowDate)) return;
    const fallback = await exchangeCloseFallback({
      asset,
      cachedQuote: cachedQuotes[asset.id],
      loadFile,
      now,
      primaryQuote,
      record,
    });
    if (signal?.aborted) return;
    if (fallback?.ok) {
      attempts[index] = { kind: "completed", result: fallback };
    } else if (fallback && attempt.kind === "completed" && !attempt.result.ok) {
      // Both sources failed: report both, so neither is hidden.
      attempts[index] = {
        kind: "completed",
        result: { ...attempt.result, error: `${attempt.result.error} ${fallback.error}` },
      };
    }
  }));

  const quoteCache: QuoteCache = {};
  const failed: QuoteRefreshFailure[] = [];
  const timedOut: QuoteRefreshTimeout[] = [];
  const updated: string[] = [];

  attempts.forEach((attempt, index) => {
    const asset = providerAssets[index];
    const cachedQuote = cachedQuotes[asset.id];

    if (!attempt || attempt.kind === "cancelled") {
      failed.push({
        assetId: asset.id,
        error: "Quote refresh was cancelled.",
      });
      if (cachedQuote) {
        quoteCache[asset.id] = cachedQuote;
      }
      return;
    }

    if (attempt.kind === "timedOut") {
      timedOut.push({
        assetId: asset.id,
        error: "Quote provider did not respond within 10 seconds.",
      });
      if (cachedQuote) {
        quoteCache[asset.id] = cachedQuote;
      }
      return;
    }

    if (attempt.result.ok) {
      quoteCache[asset.id] = attempt.result.quote;
      updated.push(asset.id);
      return;
    }

    failed.push({
      assetId: asset.id,
      error: attempt.result.error,
    });

    if (attempt.result.fallbackQuote) {
      quoteCache[asset.id] = attempt.result.fallbackQuote;
    }
  });

  return {
    failed,
    providers: summarizeProviderOutcomes(outcomes),
    quoteCache,
    timedOut,
    updated,
  };
}

/** One outcome per provider for a refresh: a success if any request succeeded, and the last error if any failed. */
export function summarizeProviderOutcomes(outcomes: QuoteProviderOutcome[]) {
  const summary: Partial<Record<QuoteProviderName, { error?: string; succeeded: boolean }>> = {};
  for (const outcome of outcomes) {
    const entry = summary[outcome.source] ?? { succeeded: false };
    if (outcome.ok) entry.succeeded = true;
    // Some network failures carry no message; the status still says it failed.
    else entry.error = outcome.error.trim() || "Failed without a message from the source.";
    summary[outcome.source] = entry;
  }
  return summary;
}
