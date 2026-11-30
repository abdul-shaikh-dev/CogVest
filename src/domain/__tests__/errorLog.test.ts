import {
  appendErrorLogEntry, collectSensitiveStrings, createErrorLogEntry, emptyErrorLog, errorLogMaxEntries,
  errorLogMaxMessageLength, formatErrorLogText, parseErrorLog, redactStackFrames,
} from "@/src/domain/errorLog";
import { createRealShapedFixture } from "@/src/testing/realShapedFixture";

// Synthetic records only.
const records = {
  assets: [{ id: "asset-acme", name: "Acme Widgets Ltd", symbol: "ACMEW", ticker: "ACMEW.NS", quoteSourceId: "acme-coin" }],
  trades: [{ id: "trade-1", assetId: "asset-acme", quantity: 12.5, price: 2345.67, notes: "Bought after the Diwali bonus" }],
  goals: [{ id: "goal-1", name: "Lake house" }],
};
const sensitive = collectSensitiveStrings(records);
const entry = (error: unknown, extra: Partial<Parameters<typeof createErrorLogEntry>[0]> = {}) => createErrorLogEntry({
  appVersion: "1.0.45", at: "2026-12-01T10:00:00.000Z", error, id: "e1", kind: "crash", screen: "/asset?id=asset-acme",
  sensitive, ...extra,
});

describe("error log (#903)", () => {
  it("collects every string in the records, longest first, and skips keys and short codes", () => {
    expect(sensitive[0]).toBe("Bought after the Diwali bonus");
    expect(sensitive).toEqual(expect.arrayContaining(["Acme Widgets Ltd", "ACMEW", "ACMEW.NS", "acme-coin", "Lake house"]));
    expect(sensitive).not.toContain("notes");
  });

  it("removes names, symbols, notes and amounts from the message, and the query from the screen", () => {
    const logged = entry(new Error("Acme Widgets Ltd (ACMEW) at ₹2,345.67 x 12.5: Bought after the Diwali bonus"));
    expect(logged.message).toBe("[redacted] ([redacted]) at ₹# x # [redacted]");
    expect(logged.screen).toBe("/asset");
    expect(JSON.stringify(logged)).not.toMatch(/Acme|ACMEW|Diwali|2,345|2345|12\.5|asset-acme/u);
  });

  it("keeps only redacted stack frames, without the message line", () => {
    const error = new Error("Lake house failed");
    error.stack = [
      "Error: Lake house failed",
      "    at render (address at index.android.bundle:1:23456)",
      "    at Lake house (index.android.bundle:1:999)",
      "    at callAsyncLake houseFn (index.android.bundle:1:5)",
      "anonymous@index.android.bundle:2:77",
    ].join("\n");
    expect(entry(error).stack).toEqual([
      "at render (address at index.android.bundle:1:23456)",
      "at [redacted] (index.android.bundle:1:999)",
      "at callAsyncLake houseFn (index.android.bundle:1:5)",
      "anonymous@index.android.bundle:2:77",
    ]);
    expect(redactStackFrames(undefined, sensitive)).toEqual([]);
  });

  it("records a thrown value that isn't an Error by its type only", () => {
    expect(entry({ value: 98765, name: "Acme Widgets Ltd" })).toMatchObject({ name: "Thrown value", message: "A Object value was thrown." });
    expect(entry("ACMEW is #") .message).toBe("[redacted] is #");
  });

  it("never logs the seeded real-shaped portfolio's data", () => {
    const state = createRealShapedFixture().payload;
    const all = collectSensitiveStrings(state);
    const asset = state.portfolio.assets[0];
    const trade = state.portfolio.trades[0];
    const logged = createErrorLogEntry({
      appVersion: "1.0.45", at: "2026-12-01T10:00:00.000Z", id: "e2", kind: "promise", sensitive: all, screen: `/asset?id=${asset.id}`,
      error: new Error(`${asset.name} ${asset.symbol} ${trade.quantity} worth ${"totalValue" in trade ? trade.totalValue : 0} ${trade.id}`),
    });
    const text = JSON.stringify(logged);
    for (const value of [asset.name, asset.symbol, String(trade.quantity), "totalValue" in trade ? String(trade.totalValue) : "", trade.id, asset.id].filter(Boolean)) {
      expect(text).not.toContain(value);
    }
  });

  it("stays bounded: long messages are cut and the oldest entries go first", () => {
    expect(entry(new Error("x".repeat(1000))).message).toHaveLength(errorLogMaxMessageLength);
    let log = emptyErrorLog();
    for (let index = 0; index < errorLogMaxEntries + 5; index += 1) {
      log = appendErrorLogEntry(log, { ...entry(new Error("boom")), id: `e${index}` });
    }
    expect(log.entries).toHaveLength(errorLogMaxEntries);
    expect(log.entries[0].id).toBe("e5");
    expect(log.entries.at(-1)?.id).toBe(`e${errorLogMaxEntries + 4}`);
  });

  it("reads a damaged log safely", () => {
    const good = entry(new Error("boom"));
    expect(parseErrorLog(null)).toBeNull();
    expect(parseErrorLog({ version: 2, entries: [] })).toBeNull();
    expect(parseErrorLog({ version: 1, entries: [good, { id: 1 }, { ...good, message: "y".repeat(5000) }] })?.entries).toEqual([good]);
  });

  it("formats the log for sharing, newest first", () => {
    const text = formatErrorLogText([
      { ...entry(new Error("first")), id: "a", at: "2026-12-01T09:00:00.000Z" },
      { ...entry(new Error("second")), id: "b", job: "Quote refresh", kind: "background" },
    ]);
    expect(text.indexOf("Quote refresh failed")).toBeLessThan(text.indexOf("App error"));
    expect(text).toMatch(/^CogVest error log\. Amounts, names, symbols and notes are removed\./u);
    expect(formatErrorLogText([])).toMatch(/No errors recorded\.$/u);
  });
});

describe("error log edge cases (#903)", () => {
  it("removes a two-letter symbol as a whole word only", () => {
    const short = collectSensitiveStrings({ assets: [{ symbol: "LT" }] });
    const logged = createErrorLogEntry({
      appVersion: "1.0.45", at: "2026-12-01T10:00:00.000Z", id: "e4", kind: "crash", sensitive: short,
      error: new Error("LT failed to load ALTERNATE data"),
    });
    expect(logged.message).toBe("[redacted] failed to load ALTERNATE data");
  });

  it("refuses to redact against records it couldn't walk completely", () => {
    expect(() => collectSensitiveStrings({ a: ["x".repeat(5), "y".repeat(5), "z".repeat(5)] }, 3)).toThrow(/too large/u);
  });

  it("removes addresses, which can name a backup folder or a ticker", () => {
    const logged = createErrorLogEntry({
      appVersion: "1.0.45", at: "2026-12-01T10:00:00.000Z", id: "e3", kind: "background", job: "Automatic backup", sensitive: [],
      error: new Error("Write failed: content://com.android.externalstorage.documents/tree/primary%3APriya%2FMoney and https://query1.finance.yahoo.com/v8/finance/chart/XYZ.NS"),
    });
    expect(logged.message).toBe("Write failed: [address] and [address]");
  });
});
