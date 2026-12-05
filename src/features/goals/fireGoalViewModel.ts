import type { FireGoalProjection } from "@/src/domain/fireGoals";
import { formatDate } from "@/src/domain/formatters";

/**
 * FIRE goal wording (#916). Every amount says which rupees it is in: today's,
 * or a named year's. Every figure is an estimate from the user's own
 * assumptions.
 */

/** "Sept 2036" from "2036-09". */
export function monthYearText(month: string) {
  return formatDate(`${month}-01`).slice(3);
}

/** "40% of your FI number reached". */
export function fireReachedText(projection: FireGoalProjection) {
  return projection.reachedPct === null
    ? "Progress unavailable while prices are pending"
    : `${projection.reachedPct}% of your FI number reached`;
}
