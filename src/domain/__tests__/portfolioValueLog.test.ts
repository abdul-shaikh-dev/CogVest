import {
  emptyPortfolioValueLog, parsePortfolioValueLog, recordPortfolioValue, type PortfolioValuePoint,
} from "@/src/domain/portfolioValueLog";

// Synthetic values only.
const point = (date: string, value: number, overrides: Partial<PortfolioValuePoint> = {}): PortfolioValuePoint => ({
  date, value, invested: 800, cash: 50, ...overrides,
});

describe("portfolio value log (#902)", () => {
  it("keeps one point per day, the latest write winning, in date order", () => {
    let log = recordPortfolioValue(emptyPortfolioValueLog(), point("2026-12-02", 1000));
    log = recordPortfolioValue(log, point("2026-12-01", 990));
    log = recordPortfolioValue(log, point("2026-12-02", 1010.004));
    expect(log.points).toEqual([point("2026-12-01", 990), point("2026-12-02", 1010)]);
  });

  it("returns the same log when nothing changes, so no write is needed", () => {
    const log = recordPortfolioValue(emptyPortfolioValueLog(), point("2026-12-01", 1000));
    expect(recordPortfolioValue(log, point("2026-12-01", 1000))).toBe(log);
  });

  it("drops the oldest points past the cap", () => {
    let log = emptyPortfolioValueLog();
    for (const day of ["01", "02", "03", "04"]) log = recordPortfolioValue(log, point(`2026-12-${day}`, 1000), 3);
    expect(log.points.map((item) => item.date)).toEqual(["2026-12-02", "2026-12-03", "2026-12-04"]);
  });

  it("ignores invalid points", () => {
    const log = emptyPortfolioValueLog();
    expect(recordPortfolioValue(log, point("2026-02-30", 1000))).toBe(log);
    expect(recordPortfolioValue(log, point("2026-12-01", Number.NaN))).toBe(log);
    expect(recordPortfolioValue(log, point("2026-12-01", -1))).toBe(log);
  });

  it("reads a stored log, and rejects a damaged one", () => {
    const stored = { version: 1, points: [point("2026-12-02", 2), point("2026-12-01", 1, { invested: null })] };
    expect(parsePortfolioValueLog(stored)?.points.map((item) => item.date)).toEqual(["2026-12-01", "2026-12-02"]);
    expect(parsePortfolioValueLog({ version: 2, points: [] })).toBeNull();
    expect(parsePortfolioValueLog({ version: 1, points: [point("2026-12-01", 1), point("2026-12-01", 2)] })).toBeNull();
    expect(parsePortfolioValueLog({ version: 1, points: [{ ...point("2026-12-01", 1), holdings: [] }] })).toBeNull();
    expect(parsePortfolioValueLog("nonsense")).toBeNull();
  });
});
