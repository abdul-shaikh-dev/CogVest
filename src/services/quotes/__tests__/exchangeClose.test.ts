import {
  buildExchangeCloseUrl,
  candidateTradingDates,
  createExchangeCloseLoader,
  exchangeRequestHeaders,
  fetchLatestExchangeCloseFile,
  getExchangeCloseTarget,
  indiaCalendarDate,
  parseBseBhavcopy,
  parseNseBhavcopy,
  quoteFromExchangeClose,
  splitCsvLine,
} from "@/src/services/quotes/exchangeClose";
import type { Asset } from "@/src/types";

// Synthetic rows in the exchanges' published layouts (#906).
const nseText = [
  "SYMBOL, SERIES, DATE1, PREV_CLOSE, OPEN_PRICE, HIGH_PRICE, LOW_PRICE, LAST_PRICE, CLOSE_PRICE, AVG_PRICE, TTL_TRD_QNTY, TURNOVER_LACS, NO_OF_TRADES, DELIV_QTY, DELIV_PER",
  "ALPHA, BE, 27-Nov-2026, 99.00, 100.00, 101.00, 98.00, 100.50, 100.40, 100.10, 10, 1.00, 5, -, -",
  "ALPHA, EQ, 27-Nov-2026, 100.00, 100.00, 102.00, 99.00, 101.00, 101.50, 101.20, 1000, 10.00, 50, 500, 50.00",
  "M&M, EQ, 27-Nov-2026, 3487.50, 3475.00, 3509.00, 3438.10, 3450.00, 3450.00, 3471.94, 22, 7.82, 76, 13, 61.71",
  "BONDX, GS, 27-Nov-2026, 100.00, 100.00, 100.00, 100.00, 100.00, 100.00, 100.00, 1, 0.01, 1, -, -",
  "OLDDAY, EQ, 26-Nov-2026, 50.00, 50.00, 50.00, 50.00, 50.00, 50.00, 50.00, 1, 0.01, 1, -, -",
  "ZERO, EQ, 27-Nov-2026, 10.00, -, -, -, -, 0.00, -, 0, 0, 0, -, -",
  "NOPREV, EQ, 27-Nov-2026, -, 20.00, 20.00, 20.00, 20.00, 20.00, 20.00, 1, 0.01, 1, -, -",
].join("\r\n");

const bseText = [
  "TradDt,BizDt,Sgmt,Src,FinInstrmTp,FinInstrmId,ISIN,TckrSymb,SctySrs,XpryDt,FininstrmActlXpryDt,StrkPric,OptnTp,FinInstrmNm,OpnPric,HghPric,LwPric,ClsPric,LastPric,PrvsClsgPric",
  "2026-11-27,2026-11-27,CM,BSE,STK,500001,INE000A01011,ALPHA,A,,,,,\"ALPHA, LTD.\",100,102,99,101.25,101.25,100.00",
  "2026-11-27,2026-11-27,CM,BSE,STK,500002,INE000A01029,TWIN,A,,,,,TWIN ONE,10,10,10,10.00,10.00,9.00",
  "2026-11-27,2026-11-27,CM,BSE,STK,500003,INE000A01037,TWIN,B,,,,,TWIN TWO,20,20,20,20.00,20.00,19.00",
  "2026-11-27,2026-11-27,CM,BSE,MF,500004,INF000A01011,FUNDX,B,,,,,FUND,10,10,10,10.00,10.00,9.00",
].join("\n");

const asset = (overrides: Partial<Asset>): Asset => ({
  assetClass: "stock",
  currency: "INR",
  exchange: "NSE",
  id: "asset-alpha",
  name: "Alpha",
  symbol: "ALPHA",
  ticker: "ALPHA.NS",
  ...overrides,
});

function textResponse(body: string, status = 200): Response {
  return { ok: status >= 200 && status < 300, status, text: jest.fn().mockResolvedValue(body) } as unknown as Response;
}

describe("exchange closing prices (#906)", () => {
  it("splits CSV lines with quoted commas", () => {
    expect(splitCsvLine("a, \"b, c\", \"d \"\"e\"\"\" ,f")).toEqual(["a", "b, c", "d \"e\"", "f"]);
  });

  it("reads NSE's file: equity series only, EQ first, only the named day", () => {
    const file = parseNseBhavcopy(nseText, "2026-11-27");
    expect(file?.source).toBe("nse");
    expect(file?.rows.get("ALPHA")).toEqual({ close: 101.5, date: "2026-11-27", previousClose: 100 });
    expect(file?.rows.get("M&M")?.close).toBe(3450);
    expect(file?.rows.get("NOPREV")).toEqual({ close: 20, date: "2026-11-27", previousClose: undefined });
    // A bond series, another day's row and a zero close are left out.
    expect(file?.rows.has("BONDX")).toBe(false);
    expect(file?.rows.has("OLDDAY")).toBe(false);
    expect(file?.rows.has("ZERO")).toBe(false);
  });

  it("rejects a web page or a file for another day", () => {
    expect(parseNseBhavcopy("<!DOCTYPE html><html></html>", "2026-11-27")).toBeUndefined();
    expect(parseNseBhavcopy(nseText, "2026-11-28")).toBeUndefined();
    expect(parseBseBhavcopy("<!DOCTYPE html><html lang=\"en\"></html>", "2026-11-28")).toBeUndefined();
  });

  it("reads BSE's file by symbol, scrip code and ISIN, and drops shared symbols", () => {
    const file = parseBseBhavcopy(bseText, "2026-11-27");
    const alpha = { close: 101.25, date: "2026-11-27", previousClose: 100 };
    expect(file?.rows.get("ALPHA")).toEqual(alpha);
    expect(file?.rows.get("500001")).toEqual(alpha);
    expect(file?.rows.get("INE000A01011")).toEqual(alpha);
    // Two instruments share TWIN, so the symbol cannot say which is meant; codes still can.
    expect(file?.rows.has("TWIN")).toBe(false);
    expect(file?.rows.get("500003")?.close).toBe(20);
    expect(file?.rows.has("FUNDX")).toBe(false);
  });

  it("picks the exchange from the Yahoo ticker, and never prices funds, crypto or foreign listings", () => {
    expect(getExchangeCloseTarget(asset({}))).toEqual({ keys: ["ALPHA"], source: "nse" });
    expect(getExchangeCloseTarget(asset({ isin: "ine000a01011", ticker: "500001.BO" })))
      .toEqual({ keys: ["500001", "INE000A01011"], source: "bse" });
    expect(getExchangeCloseTarget(asset({ assetClass: "etf", quoteSourceId: "beta.ns", ticker: "x" })))
      .toEqual({ keys: ["BETA"], source: "nse" });
    expect(getExchangeCloseTarget(asset({ exchange: "BSE", ticker: "ALPHA" }))).toEqual({ keys: ["ALPHA"], source: "bse" });
    expect(getExchangeCloseTarget(asset({ assetClass: "crypto", exchange: "CRYPTO", ticker: "bitcoin" }))).toBeUndefined();
    expect(getExchangeCloseTarget(asset({ assetClass: "debt" }))).toBeUndefined();
    expect(getExchangeCloseTarget(asset({ currency: "USD", exchange: undefined, ticker: "AAPL" }))).toBeUndefined();
  });

  it("looks back over weekdays from India's date", () => {
    expect(indiaCalendarDate(new Date("2026-11-30T19:00:00.000Z"))).toBe("2026-12-01");
    expect(candidateTradingDates("2026-11-30")).toEqual(["2026-11-30", "2026-11-27", "2026-11-26", "2026-11-25", "2026-11-24"]);
    expect(buildExchangeCloseUrl("nse", "2026-11-27"))
      .toBe("https://nsearchives.nseindia.com/products/content/sec_bhavdata_full_27112026.csv");
    expect(buildExchangeCloseUrl("bse", "2026-11-27"))
      .toBe("https://www.bseindia.com/download/BhavCopy/Equity/BhavCopy_BSE_CM_0_0_0_20261127_F_0000.CSV");
  });

  it("skips days with no file and names itself to the exchange", async () => {
    // Monday 30 Nov in India: no file yet (404), then Friday's.
    const fetcher = jest.fn()
      .mockResolvedValueOnce(textResponse("not found", 404))
      .mockResolvedValueOnce(textResponse(nseText));
    const result = await fetchLatestExchangeCloseFile({ fetcher, now: () => "2026-11-30T08:00:00.000Z", source: "nse" });
    expect(result.ok && result.file.date).toBe("2026-11-27");
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[1][0]).toContain("sec_bhavdata_full_27112026.csv");
    expect(fetcher.mock.calls[0][1]).toEqual({ headers: exchangeRequestHeaders });
  });

  it("treats BSE's web page for a missing day as no file", async () => {
    const fetcher = jest.fn()
      .mockResolvedValueOnce(textResponse("<!DOCTYPE html><html></html>"))
      .mockResolvedValueOnce(textResponse(bseText));
    const result = await fetchLatestExchangeCloseFile({ fetcher, now: () => "2026-11-30T08:00:00.000Z", source: "bse" });
    expect(result.ok && result.file.date).toBe("2026-11-27");
  });

  it("stops at the first network or server failure instead of trying every day", async () => {
    const offline = jest.fn().mockRejectedValue(new Error("Network request failed"));
    expect(await fetchLatestExchangeCloseFile({ fetcher: offline, now: () => "2026-11-30T08:00:00.000Z", source: "nse" }))
      .toEqual({ error: "Network request failed", ok: false });
    expect(offline).toHaveBeenCalledTimes(1);

    const refused = jest.fn().mockResolvedValue(textResponse("", 403));
    expect(await fetchLatestExchangeCloseFile({ fetcher: refused, now: () => "2026-11-30T08:00:00.000Z", source: "bse" }))
      .toEqual({ error: "BSE closing prices request failed with status 403.", ok: false });
    expect(refused).toHaveBeenCalledTimes(1);
  });

  it("gives up after a week with no file", async () => {
    const fetcher = jest.fn().mockResolvedValue(textResponse("", 404));
    expect(await fetchLatestExchangeCloseFile({ fetcher, now: () => "2026-11-30T08:00:00.000Z", source: "nse" }))
      .toEqual({ error: "NSE has published no closing prices in the last 7 days.", ok: false });
    expect(fetcher).toHaveBeenCalledTimes(5);
  });

  it("dates a closing price at 15:30 India time and keeps the fetch time", () => {
    const file = parseNseBhavcopy(nseText, "2026-11-27")!;
    expect(quoteFromExchangeClose(asset({}), file, () => "2026-11-30T08:00:00.000Z")).toEqual({
      ok: true,
      quote: {
        asOf: "2026-11-27T10:00:00.000Z",
        assetId: "asset-alpha",
        currency: "INR",
        dayChangeAbs: 1.5,
        dayChangePct: 1.5,
        fetchedAt: "2026-11-30T08:00:00.000Z",
        price: 101.5,
        source: "nse",
      },
    });
  });

  it("fails honestly when the holding is not in the file or the phone's clock is behind", () => {
    const file = parseNseBhavcopy(nseText, "2026-11-27")!;
    expect(quoteFromExchangeClose(asset({ ticker: "GAMMA.NS" }), file, () => "2026-11-30T08:00:00.000Z"))
      .toEqual({ error: "NSE closing prices for 2026-11-27 did not include this holding.", ok: false });
    expect(quoteFromExchangeClose(asset({ ticker: "ALPHA.BO" }), file, () => "2026-11-30T08:00:00.000Z").ok).toBe(false);
    expect(quoteFromExchangeClose(asset({}), file, () => "2026-11-27T09:00:00.000Z"))
      .toEqual({ error: "NSE closing price is dated after this phone's clock.", ok: false });
  });

  it("downloads each exchange's file once per refresh", async () => {
    const fetcher = jest.fn().mockResolvedValue(textResponse(nseText));
    const load = createExchangeCloseLoader({ fetcher, now: () => "2026-11-27T13:00:00.000Z" });
    const [first, second] = await Promise.all([load("nse"), load("nse")]);
    expect(first).toBe(second);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
