import { normalizeMoney } from "@/src/domain/precision";

/**
 * The daily portfolio value log (#902). One point per local calendar day,
 * saved while the Dashboard shows a fully priced total, so short chart ranges
 * have observed daily values. Later writes on the same day replace earlier
 * ones, so after the close a day holds its closing value. Nothing here is
 * estimated: a day the app wasn't opened has no point.
 */

export type PortfolioValuePoint = {
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  /** Total value in INR: holdings, cash and recorded PPF/EPF, as the Dashboard hero shows it. */
  value: number;
  /** Invested capital in INR, when it is known. */
  invested: number | null;
  /** Cash in INR, included in `value`. */
  cash: number;
};

export type PortfolioValueLog = { version: 1; points: PortfolioValuePoint[] };

/** About three years of daily points; the oldest go first. */
export const portfolioValueLogCap = 1_100;

export const emptyPortfolioValueLog = (): PortfolioValueLog => ({ version: 1, points: [] });

const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

function validDate(date: unknown): date is string {
  if (typeof date !== "string" || !datePattern.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

export function isValidPortfolioValuePoint(point: unknown): point is PortfolioValuePoint {
  if (!point || typeof point !== "object") return false;
  const candidate = point as Record<string, unknown>;
  return validDate(candidate.date)
    && finite(candidate.value) && candidate.value >= 0
    && (candidate.invested === null || (finite(candidate.invested) && candidate.invested >= 0))
    && finite(candidate.cash)
    && Object.keys(candidate).every((key) => ["cash", "date", "invested", "value"].includes(key));
}

/**
 * Reads a stored log. Anything malformed yields null, so the caller can start
 * afresh rather than chart a damaged series.
 */
export function parsePortfolioValueLog(raw: unknown): PortfolioValueLog | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Record<string, unknown>;
  if (candidate.version !== 1 || !Array.isArray(candidate.points)) return null;
  if (!candidate.points.every(isValidPortfolioValuePoint)) return null;
  const points = [...candidate.points].sort((a, b) => a.date.localeCompare(b.date));
  if (points.some((point, index) => index > 0 && point.date === points[index - 1].date)) return null;
  return { version: 1, points };
}

/**
 * Adds or replaces the point for its day, keeping dates in order and the log
 * within the cap. Returns the same log when nothing would change, so callers
 * can skip a write.
 */
export function recordPortfolioValue(
  log: PortfolioValueLog,
  point: PortfolioValuePoint,
  cap = portfolioValueLogCap,
): PortfolioValueLog {
  if (!isValidPortfolioValuePoint(point)) return log;
  const clean: PortfolioValuePoint = {
    date: point.date,
    value: normalizeMoney(point.value),
    invested: point.invested === null ? null : normalizeMoney(point.invested),
    cash: normalizeMoney(point.cash),
  };
  const existing = log.points.find((candidate) => candidate.date === clean.date);
  if (existing && existing.value === clean.value && existing.invested === clean.invested && existing.cash === clean.cash) {
    return log;
  }
  // A point for a day older than the cap would drop at once; ignore it.
  const points = [...log.points.filter((candidate) => candidate.date !== clean.date), clean]
    .sort((a, b) => a.date.localeCompare(b.date));
  return { version: 1, points: points.slice(Math.max(0, points.length - cap)) };
}
