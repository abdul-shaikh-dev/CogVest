import {
  applyQuoteProviderOutcomes,
  parseQuoteProviderStatus,
  quoteProviderErrorMaxLength,
  quoteProviderStatusRows,
} from "@/src/domain/quoteProviderStatus";
import { createQuoteProviderStatusStore, quoteProviderStatusStorageKey } from "@/src/services/quotes/providerStatus";
import { createMemoryJsonStorage } from "@/src/services/storage";

describe("price source status (#906)", () => {
  it("keeps the last success and last error per source", () => {
    const first = applyQuoteProviderOutcomes({}, {
      nse: { succeeded: true },
      yahoo: { error: "Network request failed", succeeded: false },
    }, "2026-11-30T08:00:00.000Z");
    const second = applyQuoteProviderOutcomes(first, { yahoo: { succeeded: true } }, "2026-11-30T09:00:00.000Z");

    expect(second).toEqual({
      nse: { lastSuccessAt: "2026-11-30T08:00:00.000Z" },
      yahoo: {
        lastError: "Network request failed",
        lastErrorAt: "2026-11-30T08:00:00.000Z",
        lastSuccessAt: "2026-11-30T09:00:00.000Z",
      },
    });
    const rows = quoteProviderStatusRows(second);
    expect(rows.map((row) => [row.label, row.failingNow])).toEqual([
      ["Yahoo Finance", false],
      ["NSE closing prices", false],
    ]);
    expect(quoteProviderStatusRows(first)[0]).toMatchObject({ failingNow: true, label: "Yahoo Finance" });
  });

  it("reads damaged status as empty and trims long errors", () => {
    expect(parseQuoteProviderStatus(null)).toEqual({});
    expect(parseQuoteProviderStatus([])).toEqual({});
    expect(parseQuoteProviderStatus({ other: { lastSuccessAt: "2026-11-30T08:00:00.000Z" }, yahoo: { lastSuccessAt: "soon" } })).toEqual({});
    expect(parseQuoteProviderStatus({ nse: { lastError: "x".repeat(500), lastErrorAt: "2026-11-30T08:00:00.000Z" } }).nse?.lastError)
      .toHaveLength(quoteProviderErrorMaxLength);
  });

  it("saves to its own key and never throws", () => {
    const storage = createMemoryJsonStorage();
    const store = createQuoteProviderStatusStore(storage);
    const listener = jest.fn();
    store.subscribe(listener);
    store.record({ nse: { succeeded: true } }, "2026-11-30T08:00:00.000Z");
    expect(storage.getItem(quoteProviderStatusStorageKey)).toEqual({ nse: { lastSuccessAt: "2026-11-30T08:00:00.000Z" } });
    expect(listener).toHaveBeenCalledTimes(1);
    store.record(undefined, "2026-11-30T09:00:00.000Z");
    expect(listener).toHaveBeenCalledTimes(1);

    const failing = createQuoteProviderStatusStore({
      ...storage,
      setItem: () => { throw new Error("full"); },
    });
    expect(() => failing.record({ yahoo: { succeeded: true } }, "2026-11-30T08:00:00.000Z")).not.toThrow();
  });
});
