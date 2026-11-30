import { buildValueChartModel, monthEndDate, rangeStart } from "@/src/features/dashboard/valueChartModel";

// Synthetic values only.
const snapshot = (month: string, portfolioValue: number, investedValue = 800) => ({ month, portfolioValue, investedValue });
const daily = (date: string, value: number) => ({ date, value, invested: 800, cash: 50 });
const today = "2026-12-03";

describe("Dashboard value chart model (#902)", () => {
  it("knows month-ends and range starts", () => {
    expect(monthEndDate("2026-02")).toBe("2026-02-28");
    expect(monthEndDate("2028-02")).toBe("2028-02-29");
    expect(rangeStart("1M", "2026-03-31")).toBe("2026-02-28");
    expect(rangeStart("1Y", today)).toBe("2025-12-03");
    expect(rangeStart("ALL", today)).toBeNull();
  });

  it("merges month-ends, daily points and today's live total; a month-end wins on its date", () => {
    const model = buildValueChartModel({
      live: daily(today, 1100),
      log: [daily("2026-11-30", 999), daily("2026-12-01", 1050), daily(today, 1080)],
      range: "3M",
      snapshots: [snapshot("2026-09", 900), snapshot("2026-10", 950), snapshot("2026-11", 1000), snapshot("2026-12", 5000)],
      today,
    });
    expect(model.status).toBe("ready");
    if (model.status !== "ready") return;
    expect(model.points.map((point) => [point.date, point.value, point.source])).toEqual([
      ["2026-09-30", 900, "monthEnd"],
      ["2026-10-31", 950, "monthEnd"],
      ["2026-11-30", 1000, "monthEnd"],
      ["2026-12-01", 1050, "daily"],
      [today, 1100, "live"],
    ]);
    expect([model.change, model.changePct, model.from, model.dailyFrom]).toEqual([200, 22.22, "2026-09-30", "2026-12-01"]);
  });

  it("keeps only the range, and leaves missing days empty rather than filled", () => {
    const model = buildValueChartModel({
      live: null, log: [daily("2026-11-10", 1000), daily("2026-11-20", 1020)], range: "1M", snapshots: [snapshot("2026-10", 950)], today,
    });
    expect(model.status === "ready" && model.points.map((point) => point.date)).toEqual(["2026-11-10", "2026-11-20"]);
    expect(model.status === "ready" && model.dailyFrom).toBeNull();
  });

  it("breaks the line across months with no saved value, rather than drawing through them", () => {
    const model = buildValueChartModel({
      live: daily(today, 1100), log: [], range: "1Y",
      snapshots: [snapshot("2026-04", 900), snapshot("2026-05", 950)], today,
    });
    // 31 May to 3 Dec is six months: two runs, the second a lone point.
    expect(model.status === "ready" && model.segments).toEqual([[0, 1], [2, 2]]);
    const joined = buildValueChartModel({
      live: null, log: [], range: "1Y", snapshots: [snapshot("2026-09", 900), snapshot("2026-10", 950), snapshot("2026-11", 990)], today,
    });
    expect(joined.status === "ready" && joined.segments).toEqual([[0, 2]]);
  });

  it("needs two points to draw", () => {
    expect(buildValueChartModel({ live: daily(today, 1000), log: [], range: "1M", snapshots: [], today }))
      .toEqual({ status: "empty", range: "1M" });
  });
});
