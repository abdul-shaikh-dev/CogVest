import {
  emptyPortfolioValueLog, parsePortfolioValueLog, recordPortfolioValue, type PortfolioValueLog, type PortfolioValuePoint,
} from "@/src/domain/portfolioValueLog";
import { createMmkvJsonStorage, type JsonStorage } from "@/src/services/storage";

/**
 * Where the daily portfolio value log lives (#902): its own key, apart from
 * the portfolio records and outside backups. A damaged or unreadable log
 * reads as empty and is replaced on the next write; it never blocks the app.
 */
export const portfolioValueLogStorageKey = "cogvest:v3:portfolio-value-log";

export type PortfolioValueLogStorage = {
  read: () => PortfolioValueLog;
  /** Saves a day's point; returns the log as stored afterwards. */
  record: (point: PortfolioValuePoint) => PortfolioValueLog;
};

export function createPortfolioValueLogStorage(storage?: JsonStorage): PortfolioValueLogStorage {
  let active = storage;
  if (!active) {
    try { active = createMmkvJsonStorage(); } catch { active = undefined; }
  }
  const read = () => {
    if (!active) return emptyPortfolioValueLog();
    try {
      return parsePortfolioValueLog(active.getItem(portfolioValueLogStorageKey)) ?? emptyPortfolioValueLog();
    } catch {
      return emptyPortfolioValueLog();
    }
  };
  return {
    read,
    record: (point) => {
      const current = read();
      const next = recordPortfolioValue(current, point);
      if (next !== current && active) {
        try {
          active.setItem(portfolioValueLogStorageKey, next);
        } catch {
          // Storage full or unavailable: the chart keeps what it had.
          return current;
        }
      }
      return next;
    },
  };
}
