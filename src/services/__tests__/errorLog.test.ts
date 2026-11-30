import { errorLogMaxEntries } from "@/src/domain/errorLog";
import {
  createErrorLogStore, errorLogStorageKey, installErrorCapture, recordBackgroundFailure, resetErrorCaptureForTests,
} from "@/src/services/errorLog";
import { createMemoryJsonStorage, type JsonStorage } from "@/src/services/storage";

// Synthetic records only.
const records = { assets: [{ id: "asset-1", name: "Northwind Traders", symbol: "NWT" }] };

function setup(overrides: Partial<Parameters<typeof createErrorLogStore>[0]> = {}) {
  const storage = createMemoryJsonStorage();
  let id = 0;
  const log = createErrorLogStore({
    appVersion: "1.0.45", currentScreen: () => "/holdings?asset=asset-1", newId: () => `e${(id += 1)}`,
    now: () => new Date("2026-12-01T10:00:00.000Z"), sensitiveSource: () => records, storage, ...overrides,
  });
  return { log, storage };
}

describe("error log store (#903)", () => {
  afterEach(() => resetErrorCaptureForTests());

  it("saves a redacted entry with the screen, and notifies", () => {
    const { log, storage } = setup();
    const listener = jest.fn();
    log.subscribe(listener);
    const saved = log.record({ error: new Error("Northwind Traders (NWT) worth 1,23,456 failed"), kind: "crash", fatal: true });
    expect(saved).toMatchObject({ id: "e1", kind: "crash", fatal: true, message: "[redacted] ([redacted]) worth # failed", screen: "/holdings" });
    expect(log.read()).toEqual([saved]);
    expect(JSON.stringify(storage.getItem(errorLogStorageKey))).not.toMatch(/Northwind|NWT|123|asset-1/u);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("withholds the message when the records can't be read for redaction", () => {
    const { log } = setup({ sensitiveSource: () => { throw new Error("store unavailable"); } });
    expect(log.record({ error: new Error("Northwind Traders failed"), kind: "screen" })?.message)
      .toBe("Message withheld: the records couldn't be read to remove personal data.");
  });

  it("never throws, even when storage fails", () => {
    const broken: JsonStorage = {
      ...createMemoryJsonStorage(),
      getItem: () => { throw new Error("read"); },
      setItem: () => { throw new Error("write"); },
      removeItem: () => { throw new Error("remove"); },
    };
    const { log } = setup({ storage: broken });
    expect(log.record({ error: new Error("boom"), kind: "crash" })).toBeNull();
    expect(log.read()).toEqual([]);
    expect(() => log.clear()).not.toThrow();
  });

  it("keeps the newest entries, and clears", () => {
    const { log } = setup();
    for (let index = 0; index < errorLogMaxEntries + 3; index += 1) log.record({ error: new Error("boom"), kind: "crash" });
    expect(log.read()).toHaveLength(errorLogMaxEntries);
    expect(log.read()[0].id).toBe("e4");
    log.clear();
    expect(log.read()).toEqual([]);
  });

  it("records a background job by name", () => {
    const { log } = setup();
    recordBackgroundFailure("Quote refresh", new TypeError("x is undefined"), log);
    expect(log.read()[0]).toMatchObject({ kind: "background", job: "Quote refresh", name: "TypeError" });
  });

  it("saves uncaught errors before React Native's handler, and unhandled rejections in release", () => {
    const { log } = setup();
    const previous = jest.fn();
    let handler: ((error: unknown, isFatal?: boolean) => void) | undefined;
    let tracker: { onUnhandled?: (id: number, rejection: unknown) => void } | undefined;
    installErrorCapture({
      errorUtils: { getGlobalHandler: () => previous, setGlobalHandler: (next) => { handler = next; } },
      hermes: { enablePromiseRejectionTracker: (options) => { tracker = options; } },
      isDev: false,
      log,
    });
    const error = new Error("render failed");
    handler?.(error, true);
    expect(previous).toHaveBeenCalledWith(error, true);
    tracker?.onUnhandled?.(1, new Error("fetch failed"));
    expect(log.read().map((entry) => [entry.kind, entry.message, entry.fatal])).toEqual([
      ["crash", "render failed", true],
      ["promise", "fetch failed", false],
    ]);
  });

  it("leaves rejection tracking to React Native in debug builds", () => {
    const enable = jest.fn();
    installErrorCapture({ errorUtils: {}, hermes: { enablePromiseRejectionTracker: enable }, isDev: true, log: setup().log });
    expect(enable).not.toHaveBeenCalled();
  });
});
