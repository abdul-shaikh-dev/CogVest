import type { Asset } from "@/src/types";

import type { QuoteFetcher, QuoteNow, QuoteResult } from "./types";
import {
  defaultNow,
  getDefaultFetcher,
  isUsableProviderPrice,
  roundQuoteNumber,
} from "./utils";

/**
 * The exchanges' own end-of-day closing prices (#906): NSE's full bhavcopy and
 * BSE's UDiFF bhavcopy. Both are plain CSV files published each trading
 * evening, so they need no account, key or extra library. CogVest reads them
 * only when Yahoo fails or returns an old price; see the quote contract in
 * docs/cogvest-master-spec.md.
 */

export type ExchangeCloseSource = "nse" | "bse";

export type ExchangeCloseRow = {
  /** The trading day, YYYY-MM-DD. */
  date: string;
  close: number;
  previousClose?: number;
};

export type ExchangeCloseFile = {
  date: string;
  source: ExchangeCloseSource;
  /** NSE: by symbol. BSE: by ticker symbol, scrip code and ISIN. */
  rows: Map<string, ExchangeCloseRow>;
};

export type ExchangeCloseFileResult =
  | { ok: true; file: ExchangeCloseFile }
  | { ok: false; error: string };

/** The exchanges refuse requests without a user agent; CogVest names itself. */
export const exchangeRequestHeaders = { "User-Agent": "CogVest/1.0 (Android)" } as const;

/** Calendar days to look back for the latest published file (weekends and holidays). */
export const exchangeCloseLookbackDays = 7;

/** NSE's equity series, in order of preference when a symbol trades in more than one. */
const nseSeriesPreference = ["EQ", "BE", "BZ", "SM", "ST"];

const sourceName: Record<ExchangeCloseSource, string> = { bse: "BSE", nse: "NSE" };

export function exchangeCloseSourceName(source: ExchangeCloseSource) {
  return sourceName[source];
}

/** Which exchange file prices an asset, from its Yahoo ticker suffix or exchange. */
export function getExchangeCloseTarget(asset: Asset): { source: ExchangeCloseSource; keys: string[] } | undefined {
  if (asset.assetClass !== "stock" && asset.assetClass !== "etf") return undefined;
  if (asset.currency !== "INR") return undefined;
  const ticker = (asset.quoteSourceId ?? asset.ticker).trim().toUpperCase();
  const suffix = /\.(NS|BO)$/u.exec(ticker)?.[1];
  const source: ExchangeCloseSource | undefined = suffix === "NS"
    ? "nse"
    : suffix === "BO"
      ? "bse"
      : asset.exchange === "NSE"
        ? "nse"
        : asset.exchange === "BSE"
          ? "bse"
          : undefined;
  if (!source) return undefined;
  const symbol = suffix ? ticker.slice(0, -3) : ticker;
  const keys = [symbol];
  if (source === "bse" && asset.isin) keys.push(asset.isin.trim().toUpperCase());
  return { keys: keys.filter(Boolean), source };
}

/** Splits one CSV line, honouring double quotes. */
export function splitCsvLine(line: string) {
  const fields: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quoted) {
      if (char === "\"" && line[index + 1] === "\"") {
        field += "\"";
        index += 1;
      } else if (char === "\"") {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === "\"") {
      quoted = true;
    } else if (char === ",") {
      fields.push(field.trim());
      field = "";
    } else {
      field += char;
    }
  }
  fields.push(field.trim());
  return fields;
}

const months: Record<string, string> = {
  APR: "04", AUG: "08", DEC: "12", FEB: "02", JAN: "01", JUL: "07",
  JUN: "06", MAR: "03", MAY: "05", NOV: "11", OCT: "10", SEP: "09",
};

/** "27-Nov-2026" → "2026-11-27". */
function parseNseDate(value: string) {
  const match = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/u.exec(value);
  const month = match ? months[match[2].toUpperCase()] : undefined;
  return match && month ? `${match[3]}-${month}-${match[1].padStart(2, "0")}` : undefined;
}

function parsePrice(value: string | undefined) {
  if (value === undefined || value === "" || value === "-") return undefined;
  const number = Number(value);
  return isUsableProviderPrice(number) ? number : undefined;
}

function lines(text: string) {
  return text.replace(/^﻿/u, "").split(/\r?\n/u).filter((line) => line.trim() !== "");
}

/**
 * Reads NSE's sec_bhavdata_full file. Returns undefined when the text is not
 * that file (a missing day answers with a web page) or has no usable rows.
 */
export function parseNseBhavcopy(text: string, expectedDate: string): ExchangeCloseFile | undefined {
  const [header, ...body] = lines(text);
  const columns = header ? splitCsvLine(header).map((column) => column.toUpperCase()) : [];
  const at = (name: string) => columns.indexOf(name);
  const symbolAt = at("SYMBOL");
  const seriesAt = at("SERIES");
  const dateAt = at("DATE1");
  const closeAt = at("CLOSE_PRICE");
  const previousAt = at("PREV_CLOSE");
  if ([symbolAt, seriesAt, dateAt, closeAt].some((index) => index < 0)) return undefined;

  const best = new Map<string, { rank: number; row: ExchangeCloseRow }>();
  for (const line of body) {
    const fields = splitCsvLine(line);
    const symbol = fields[symbolAt]?.toUpperCase();
    const rank = nseSeriesPreference.indexOf(fields[seriesAt]?.toUpperCase() ?? "");
    const date = parseNseDate(fields[dateAt] ?? "");
    const close = parsePrice(fields[closeAt]);
    // Only equity series, and only rows for the day the file is named for.
    if (!symbol || rank < 0 || date !== expectedDate || close === undefined) continue;
    const current = best.get(symbol);
    if (current && current.rank <= rank) continue;
    best.set(symbol, { rank, row: { close, date, previousClose: previousAt < 0 ? undefined : parsePrice(fields[previousAt]) } });
  }
  if (best.size === 0) return undefined;
  return { date: expectedDate, rows: new Map([...best].map(([key, value]) => [key, value.row])), source: "nse" };
}

/** Reads BSE's UDiFF bhavcopy, keyed by ticker symbol, scrip code and ISIN. */
export function parseBseBhavcopy(text: string, expectedDate: string): ExchangeCloseFile | undefined {
  const [header, ...body] = lines(text);
  const columns = header ? splitCsvLine(header) : [];
  const at = (name: string) => columns.indexOf(name);
  const dateAt = at("TradDt");
  const typeAt = at("FinInstrmTp");
  const codeAt = at("FinInstrmId");
  const isinAt = at("ISIN");
  const symbolAt = at("TckrSymb");
  const closeAt = at("ClsPric");
  const previousAt = at("PrvsClsgPric");
  if ([dateAt, symbolAt, closeAt].some((index) => index < 0)) return undefined;

  const rows = new Map<string, ExchangeCloseRow>();
  const ambiguous = new Set<string>();
  const add = (key: string | undefined, row: ExchangeCloseRow) => {
    const normalized = key?.trim().toUpperCase();
    if (!normalized) return;
    if (rows.has(normalized)) ambiguous.add(normalized);
    else rows.set(normalized, row);
  };
  for (const line of body) {
    const fields = splitCsvLine(line);
    const date = fields[dateAt];
    const close = parsePrice(fields[closeAt]);
    if (date !== expectedDate || close === undefined) continue;
    if (typeAt >= 0 && fields[typeAt] && fields[typeAt].toUpperCase() !== "STK") continue;
    const row = { close, date, previousClose: previousAt < 0 ? undefined : parsePrice(fields[previousAt]) };
    add(fields[symbolAt], row);
    if (codeAt >= 0) add(fields[codeAt], row);
    if (isinAt >= 0) add(fields[isinAt], row);
  }
  // A key shared by two instruments cannot say which price is meant.
  for (const key of ambiguous) rows.delete(key);
  if (rows.size === 0) return undefined;
  return { date: expectedDate, rows, source: "bse" };
}

/** The calendar date in India (UTC+5:30), YYYY-MM-DD. */
export function indiaCalendarDate(instant: Date) {
  return new Date(instant.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

/** Weekdays from `today` back over the lookback window, newest first. */
export function candidateTradingDates(today: string, lookbackDays = exchangeCloseLookbackDays) {
  const dates: string[] = [];
  for (let offset = 0; offset < lookbackDays; offset += 1) {
    const date = new Date(Date.parse(`${today}T00:00:00Z`) - offset * 86_400_000);
    const day = date.getUTCDay();
    if (day !== 0 && day !== 6) dates.push(date.toISOString().slice(0, 10));
  }
  return dates;
}

export function buildExchangeCloseUrl(source: ExchangeCloseSource, date: string) {
  const [year, month, day] = date.split("-");
  return source === "nse"
    ? `https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_${day}${month}${year}.csv`
    : `https://www.bseindia.com/download/BhavCopy/Equity/BhavCopy_BSE_CM_0_0_0_${year}${month}${day}_F_0000.CSV`;
}

/**
 * Downloads the newest published file for an exchange: today's in India, or
 * the last trading day's. A day with no file (a 404, or BSE's web page) moves
 * to the day before; any other failure stops, so a broken network does not
 * turn into a week of requests.
 */
export async function fetchLatestExchangeCloseFile({
  fetcher = getDefaultFetcher(),
  now = defaultNow,
  signal,
  source,
}: {
  fetcher?: QuoteFetcher;
  now?: QuoteNow;
  signal?: AbortSignal;
  source: ExchangeCloseSource;
}): Promise<ExchangeCloseFileResult> {
  const name = sourceName[source];
  const today = indiaCalendarDate(new Date(now()));
  try {
    for (const date of candidateTradingDates(today)) {
      const response = await fetcher(buildExchangeCloseUrl(source, date), {
        headers: exchangeRequestHeaders,
        ...(signal ? { signal } : {}),
      });
      if (response.status === 404) continue;
      if (!response.ok) {
        return { error: `${name} closing prices request failed with status ${response.status}.`, ok: false };
      }
      const text = await response.text();
      const file = source === "nse" ? parseNseBhavcopy(text, date) : parseBseBhavcopy(text, date);
      if (file) return { file, ok: true };
    }
    return { error: `${name} has published no closing prices in the last ${exchangeCloseLookbackDays} days.`, ok: false };
  } catch (error) {
    return {
      error: error instanceof Error && error.message ? error.message : `${name} closing prices request failed.`,
      ok: false,
    };
  }
}

/** NSE and BSE close at 15:30 India time; a closing price is dated then. */
export function exchangeCloseTime(date: string) {
  return `${date}T10:00:00.000Z`;
}

/** Prices an asset from a downloaded exchange file. */
export function quoteFromExchangeClose(asset: Asset, file: ExchangeCloseFile, now: QuoteNow = defaultNow): QuoteResult {
  const target = getExchangeCloseTarget(asset);
  const name = sourceName[file.source];
  const row = target?.keys.map((key) => file.rows.get(key)).find(Boolean);
  if (!target || target.source !== file.source || !row) {
    return { error: `${name} closing prices for ${file.date} did not include this holding.`, ok: false };
  }
  const fetchedAt = now();
  const asOf = exchangeCloseTime(row.date);
  // A device clock running behind could put the close after the fetch.
  if (Date.parse(asOf) > Date.parse(fetchedAt)) {
    return { error: `${name} closing price is dated after this phone's clock.`, ok: false };
  }
  const dayChangeAbs = row.previousClose === undefined ? undefined : row.close - row.previousClose;
  return {
    ok: true,
    quote: {
      asOf,
      assetId: asset.id,
      currency: "INR",
      dayChangeAbs: dayChangeAbs === undefined ? undefined : roundQuoteNumber(dayChangeAbs),
      dayChangePct: dayChangeAbs === undefined || row.previousClose === undefined
        ? undefined
        : roundQuoteNumber((dayChangeAbs / row.previousClose) * 100, 2),
      fetchedAt,
      price: roundQuoteNumber(row.close),
      source: file.source,
    },
  };
}

/**
 * Downloads each exchange's file at most once per refresh, however many
 * holdings need it. Holdings priced concurrently share the same request.
 */
export function createExchangeCloseLoader({
  fetcher,
  now,
}: {
  fetcher?: QuoteFetcher;
  now?: QuoteNow;
} = {}) {
  const pending = new Map<ExchangeCloseSource, Promise<ExchangeCloseFileResult>>();
  return (source: ExchangeCloseSource) => {
    let request = pending.get(source);
    if (!request) {
      // No per-holding signal: one holding timing out must not cancel the
      // download the others are waiting for.
      request = fetchLatestExchangeCloseFile({ fetcher, now, source });
      pending.set(source, request);
    }
    return request;
  };
}

export type ExchangeCloseLoader = ReturnType<typeof createExchangeCloseLoader>;
