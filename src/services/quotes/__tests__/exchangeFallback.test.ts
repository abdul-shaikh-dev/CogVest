import { refreshQuotes } from "@/src/services/quotes";
import {
  parseBseBhavcopy,
  parseNseBhavcopy,
  type ExchangeCloseFileResult,
  type ExchangeCloseSource,
} from "@/src/services/quotes/exchangeClose";
import { blockYahooFetcher, isYahooBlockedForQa, qaRefreshFetcher, setYahooBlockedForQa } from "@/src/services/quotes/qaProviderSwitch";
import type { Asset, Quote } from "@/src/types";

// The NSE and BSE fallback in a price refresh (#906). Synthetic holdings only.
const alpha: Asset = {
  assetClass: "stock", currency: "INR", exchange: "NSE", id: "asset-alpha", name: "Alpha", symbol: "ALPHA", ticker: "ALPHA.NS",
};
const beta: Asset = {
  assetClass: "etf", currency: "INR", exchange: "NSE", id: "asset-beta", name: "Beta ETF", symbol: "BETA", ticker: "BETA.NS",
};
const gammaBse: Asset = {
  assetClass: "stock", currency: "INR", exchange: "BSE", id: "asset-gamma", name: "Gamma", symbol: "GAMMA", ticker: "500009.BO",
};
const coin: Asset = {
  assetClass: "crypto", currency: "INR", exchange: "CRYPTO", id: "asset-coin", name: "Coin", symbol: "COIN", ticker: "coin",
};

const nseFile = parseNseBhavcopy([
  "SYMBOL, SERIES, DATE1, PREV_CLOSE, OPEN_PRICE, HIGH_PRICE, LOW_PRICE, LAST_PRICE, CLOSE_PRICE",
  "ALPHA, EQ, 27-Nov-2026, 100.00, 100.00, 102.00, 99.00, 101.00, 101.50",
  "BETA, EQ, 27-Nov-2026, 50.00, 50.00, 50.00, 50.00, 50.00, 49.00",
].join("\n"), "2026-11-27")!;
const bseFile = parseBseBhavcopy([
  "TradDt,FinInstrmTp,FinInstrmId,ISIN,TckrSymb,ClsPric,PrvsClsgPric",
  "2026-11-27,STK,500009,INE000A01099,GAMMA,77.70,70.00",
].join("\n"), "2026-11-27")!;

// Monday 30 Nov 2026, 13:30 India time.
const now = () => "2026-11-30T08:00:00.000Z";

function exchangeLoader(files: Partial<Record<ExchangeCloseSource, ExchangeCloseFileResult>>) {
  return jest.fn(async (source: ExchangeCloseSource) => files[source] ?? { error: `No ${source} file.`, ok: false as const });
}

function yahoo(price: number, marketTime: string): Response {
  return {
    json: jest.fn().mockResolvedValue({
      chart: { result: [{ meta: { currency: "INR", regularMarketPrice: price, regularMarketTime: Date.parse(marketTime) / 1000 } }] },
    }),
    ok: true,
    status: 200,
  } as unknown as Response;
}

const yahooDown = () => jest.fn().mockRejectedValue(new Error("Network request failed"));

describe("exchange closing-price fallback (#906)", () => {
  it("uses the NSE close when Yahoo fails, and labels it NSE", async () => {
    const loadExchangeClose = exchangeLoader({ nse: { file: nseFile, ok: true } });
    const result = await refreshQuotes({ assets: [alpha, beta], fetcher: yahooDown(), loadExchangeClose, now });

    expect(result.updated).toEqual([alpha.id, beta.id]);
    expect(result.quoteCache[alpha.id]).toEqual({
      asOf: "2026-11-27T10:00:00.000Z", assetId: alpha.id, currency: "INR", dayChangeAbs: 1.5, dayChangePct: 1.5,
      fetchedAt: now(), price: 101.5, source: "nse",
    });
    expect(result.quoteCache[beta.id]).toMatchObject({ price: 49, source: "nse" });
    expect(result.failed).toEqual([]);
    // One file serves every holding.
    expect(loadExchangeClose).toHaveBeenCalledWith("nse");
    expect(result.providers).toEqual({
      nse: { succeeded: true },
      yahoo: { error: "Network request failed", succeeded: false },
    });
  });

  it("uses BSE's file for a BSE listing", async () => {
    const result = await refreshQuotes({
      assets: [gammaBse], fetcher: yahooDown(), loadExchangeClose: exchangeLoader({ bse: { file: bseFile, ok: true } }), now,
    });
    expect(result.quoteCache[gammaBse.id]).toMatchObject({ dayChangeAbs: 7.7, dayChangePct: 11, price: 77.7, source: "bse" });
  });

  it("does not ask the exchanges when Yahoo's price is current", async () => {
    const loadExchangeClose = exchangeLoader({ nse: { file: nseFile, ok: true } });
    const fetcher = jest.fn().mockResolvedValue(yahoo(102, "2026-11-30T07:55:00.000Z"));
    const result = await refreshQuotes({ assets: [alpha], fetcher, loadExchangeClose, now });
    expect(result.quoteCache[alpha.id]).toMatchObject({ price: 102, source: "yahoo" });
    expect(loadExchangeClose).not.toHaveBeenCalled();
  });

  it("replaces an old Yahoo price with a newer exchange close", async () => {
    // Yahoo answers with a price from 10 days ago: past the four-day window.
    const fetcher = jest.fn().mockResolvedValue(yahoo(90, "2026-11-20T10:00:00.000Z"));
    const result = await refreshQuotes({
      assets: [alpha], fetcher, loadExchangeClose: exchangeLoader({ nse: { file: nseFile, ok: true } }), now,
    });
    expect(result.quoteCache[alpha.id]).toMatchObject({ asOf: "2026-11-27T10:00:00.000Z", price: 101.5, source: "nse" });
  });

  it("keeps an old Yahoo price when the exchange has nothing newer", async () => {
    // A suspended listing: Yahoo's last price and the exchange's file disagree on nothing newer.
    const oldNse = parseNseBhavcopy([
      "SYMBOL, SERIES, DATE1, PREV_CLOSE, CLOSE_PRICE",
      "ALPHA, EQ, 19-Nov-2026, 88.00, 89.00",
    ].join("\n"), "2026-11-19")!;
    const fetcher = jest.fn().mockResolvedValue(yahoo(90, "2026-11-20T10:00:00.000Z"));
    const result = await refreshQuotes({
      assets: [alpha], fetcher, loadExchangeClose: exchangeLoader({ nse: { file: oldNse, ok: true } }), now,
    });
    expect(result.quoteCache[alpha.id]).toMatchObject({ price: 90, source: "yahoo" });
    expect(result.updated).toEqual([alpha.id]);
  });

  it("never replaces a later saved Yahoo price with an earlier close", async () => {
    // Yahoo fails at 13:30; the saved price is from 11:00 today, newer than Friday's close.
    const cached: Quote = {
      asOf: "2026-11-30T05:30:00.000Z", assetId: alpha.id, currency: "INR", fetchedAt: "2026-11-30T05:31:00.000Z", price: 104, source: "yahoo",
    };
    const result = await refreshQuotes({
      assets: [alpha], cachedQuotes: { [alpha.id]: cached }, fetcher: yahooDown(),
      loadExchangeClose: exchangeLoader({ nse: { file: nseFile, ok: true } }), now,
    });
    expect(result.quoteCache[alpha.id]).toBe(cached);
    expect(result.updated).toEqual([]);
    expect(result.failed).toEqual([{
      assetId: alpha.id,
      error: "Network request failed NSE closing price for 2026-11-27 is not newer than the price CogVest already has.",
    }]);
  });

  it("reports both errors and keeps the saved price when both sources fail", async () => {
    const cached: Quote = { asOf: "2026-11-25T10:00:00.000Z", assetId: alpha.id, currency: "INR", price: 99, source: "yahoo" };
    const result = await refreshQuotes({
      assets: [alpha], cachedQuotes: { [alpha.id]: cached }, fetcher: yahooDown(),
      loadExchangeClose: exchangeLoader({ nse: { error: "NSE closing prices request failed with status 403.", ok: false } }), now,
    });
    expect(result.quoteCache[alpha.id]).toBe(cached);
    expect(result.failed[0].error).toBe("Network request failed NSE closing prices request failed with status 403.");
    expect(result.providers?.nse).toEqual({ error: "NSE closing prices request failed with status 403.", succeeded: false });
  });

  it("names a holding missing from the exchange file", async () => {
    const delta: Asset = { ...alpha, id: "asset-delta", symbol: "DELTA", ticker: "DELTA.NS" };
    const result = await refreshQuotes({
      assets: [delta], fetcher: yahooDown(), loadExchangeClose: exchangeLoader({ nse: { file: nseFile, ok: true } }), now,
    });
    expect(result.failed[0].error).toBe("Network request failed NSE closing prices for 2026-11-27 did not include this holding.");
  });

  it("says a source failed even when the network error has no message", async () => {
    const result = await refreshQuotes({
      assets: [coin], fetcher: jest.fn().mockRejectedValue(new TypeError("")), loadExchangeClose: exchangeLoader({}), now,
    });
    expect(result.failed[0].error).toBe("CoinGecko quote request failed.");
    expect(result.providers?.coingecko?.error).toBe("CoinGecko quote request failed.");
  });

  it("never uses an exchange price for crypto", async () => {
    const loadExchangeClose = exchangeLoader({ nse: { file: nseFile, ok: true } });
    const result = await refreshQuotes({ assets: [coin], fetcher: yahooDown(), loadExchangeClose, now });
    expect(loadExchangeClose).not.toHaveBeenCalled();
    expect(result.providers).toEqual({ coingecko: { error: "Network request failed", succeeded: false } });
  });

  it("waits at most 20 seconds for an exchange file", async () => {
    jest.useFakeTimers();
    try {
      const promise = refreshQuotes({
        assets: [alpha], fetcher: yahooDown(), loadExchangeClose: jest.fn(() => new Promise<never>(() => {})), now,
      });
      await jest.advanceTimersByTimeAsync(20_000);
      const result = await promise;
      expect(result.failed[0].error).toBe("Network request failed NSE closing prices did not arrive within 20 seconds.");
    } finally {
      jest.useRealTimers();
    }
  });
});

describe("QA switch that blocks Yahoo (#906)", () => {
  afterEach(() => setYahooBlockedForQa(false));

  it("blocks only Yahoo's chart requests", async () => {
    const fetcher = jest.fn().mockResolvedValue("passed");
    const blocked = blockYahooFetcher(fetcher);
    await expect(blocked("https://query1.finance.yahoo.com/v8/finance/chart/ALPHA.NS")).rejects.toThrow("Yahoo blocked by the QA switch.");
    await expect(blocked("https://nsearchives.nseindia.com/products/content/x.csv")).resolves.toBe("passed");
  });

  it("does nothing outside QA builds, even when set", () => {
    setYahooBlockedForQa(true);
    expect(isYahooBlockedForQa(false)).toBe(false);
    expect(qaRefreshFetcher(false)).toBeUndefined();
    expect(isYahooBlockedForQa(true)).toBe(true);
    expect(qaRefreshFetcher(true)).toEqual(expect.any(Function));
  });
});
