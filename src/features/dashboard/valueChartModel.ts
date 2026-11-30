import { normalizeMoney, normalizePercentage } from "@/src/domain/precision";
import type { PortfolioValuePoint } from "@/src/domain/portfolioValueLog";
import type { MonthlySnapshot } from "@/src/types";

/**
 * The Dashboard value chart (#902): observed values only. Month-end
 * snapshots, the daily value log and today's live total, merged by date.
 * A stored month-end wins over a daily point on the same date, so the chart
 * agrees with Progress. Days without a value stay empty.
 */

export const valueChartRanges = ["1M", "3M", "1Y", "ALL"] as const;
export type ValueChartRange = (typeof valueChartRanges)[number];

export type ValueChartPoint = {
  date: string;
  value: number;
  invested: number | null;
  source: "monthEnd" | "daily" | "live";
};

export type ValueChartModel =
  | { status: "empty"; range: ValueChartRange }
  | {
    status: "ready";
    range: ValueChartRange;
    points: ValueChartPoint[];
    /** Change in value from the first point to the last. Money added counts too; it isn't a return. */
    change: number;
    changePct: number | null;
    from: string;
    /** The first daily or live point, when the range also has earlier month-ends: the caption says where daily values begin. */
    dailyFrom: string | null;
    /**
     * Runs of points to join, as [first, last] indexes. Points further apart
     * than a month-end gap aren't joined, so missing months show as a break
     * rather than a straight line through them.
     */
    segments: [number, number][];
  };

/** Month-ends are at most 31 days apart; anything wider is missing data. */
export const valueChartMaxGapDays = 45;

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

function joinedSegments(points: readonly ValueChartPoint[]): [number, number][] {
  const segments: [number, number][] = [];
  let start = 0;
  for (let index = 1; index <= points.length; index += 1) {
    if (index === points.length || daysBetween(points[index - 1].date, points[index].date) > valueChartMaxGapDays) {
      segments.push([start, index - 1]);
      start = index;
    }
  }
  return segments;
}

const shiftMonths = (date: string, months: number) => {
  const [year, month, day] = date.split("-").map(Number);
  const index = year * 12 + (month - 1) + months;
  const nextYear = Math.floor(index / 12);
  const nextMonth = (index % 12) + 1;
  const lastDay = new Date(Date.UTC(nextYear, nextMonth, 0)).getUTCDate();
  return `${nextYear}-${String(nextMonth).padStart(2, "0")}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
};

/** The last calendar day of a YYYY-MM month. */
export function monthEndDate(month: string) {
  const [year, value] = month.split("-").map(Number);
  return `${month}-${String(new Date(Date.UTC(year, value, 0)).getUTCDate()).padStart(2, "0")}`;
}

/** The first date a range covers, or null for All. */
export function rangeStart(range: ValueChartRange, today: string) {
  if (range === "ALL") return null;
  return shiftMonths(today, range === "1M" ? -1 : range === "3M" ? -3 : -12);
}

export function buildValueChartModel({ live, log, range, snapshots, today }: {
  live: PortfolioValuePoint | null;
  log: readonly PortfolioValuePoint[];
  range: ValueChartRange;
  snapshots: readonly Pick<MonthlySnapshot, "investedValue" | "month" | "portfolioValue">[];
  today: string;
}): ValueChartModel {
  const byDate = new Map<string, ValueChartPoint>();
  for (const point of log) {
    if (point.date <= today) byDate.set(point.date, { date: point.date, value: point.value, invested: point.invested, source: "daily" });
  }
  if (live && live.date === today) {
    byDate.set(today, { date: today, value: live.value, invested: live.invested, source: "live" });
  }
  for (const snapshot of snapshots) {
    const date = monthEndDate(snapshot.month);
    // A month still in progress has no month-end yet.
    if (date > today || !Number.isFinite(snapshot.portfolioValue)) continue;
    byDate.set(date, {
      date,
      value: snapshot.portfolioValue,
      invested: Number.isFinite(snapshot.investedValue) ? snapshot.investedValue : null,
      source: "monthEnd",
    });
  }
  const start = rangeStart(range, today);
  const points = [...byDate.values()]
    .filter((point) => start === null || point.date >= start)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (points.length < 2) return { status: "empty", range };
  const first = points[0];
  const last = points[points.length - 1];
  const change = normalizeMoney(last.value - first.value);
  const firstDaily = points.find((point) => point.source !== "monthEnd");
  const hasEarlierMonthEnd = firstDaily ? points.some((point) => point.source === "monthEnd" && point.date < firstDaily.date) : false;
  return {
    status: "ready",
    range,
    points,
    change,
    changePct: first.value > 0 ? normalizePercentage((change / first.value) * 100) : null,
    from: first.date,
    dailyFrom: firstDaily && hasEarlierMonthEnd ? firstDaily.date : null,
    segments: joinedSegments(points),
  };
}
