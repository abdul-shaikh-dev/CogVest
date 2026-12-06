import { decimal, sumFinancialValues } from "@/src/domain/precision";

import type { OpeningPosition, Trade } from "@/src/types";

import { replayAssets, type CapitalGainsInput, type ReportIssue } from "./report";
import { addMonths, holdingRule, isLongTerm, type TaxCategory } from "./taxRules";

/**
 * How long each holding's units have been held (#972): the FIFO lots still
 * held, split into long-term and short-term as if sold today. Units and
 * dates only: no price, cost or gain, so it works before quotes arrive.
 * Same lots, categories and holding periods as the capital gains report.
 */

export type HoldingTermRule =
  | { kind: "term"; months: number }
  | { kind: "alwaysShort" }
  | { kind: "noTerm" };

export type HoldingTerms = {
  assetId: string;
  category: TaxCategory;
  categorySource: "confirmed" | "suggested";
  /** The rule for a lot bought today; older lots of some funds follow older rules. */
  rule: HoldingTermRule;
  totalUnits: number;
  longUnits: number;
  shortUnits: number;
  /** Units with no purchase date: their term can't be worked out. */
  undatedUnits: number;
  /** Units with no long-term rate (crypto) or always short-term (specified funds). */
  noTermUnits: number;
  alwaysShortUnits: number;
  /** The next date some short-term units turn long-term, and how many. */
  nextLongTerm: { on: string; units: number } | null;
  /** The date every dated unit is long-term; null when some never will be. */
  allLongTermOn: string | null;
};

export type HoldingTermsReport = { asOf: string; holdings: HoldingTerms[]; issues: ReportIssue[] };

export type HoldingTermsInput = Pick<CapitalGainsInput, "assets" | "trades" | "openingPositions" | "confirmedCategories"> & {
  /** Today, as a calendar date. */
  asOf: string;
};

const nextDay = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const units = (values: ReturnType<typeof decimal>[]) => sumFinancialValues(values).toNumber();

export function buildHoldingTerms(input: HoldingTermsInput): HoldingTermsReport {
  const holds = (_assetId: string, trades: readonly Trade[], openings: readonly OpeningPosition[]) =>
    sumFinancialValues([
      ...openings.map((opening) => opening.quantity),
      ...trades.map((trade) => (trade.type === "sell" || trade.type === "transferOut" ? -trade.quantity : trade.quantity)),
    ]).greaterThan(0);
  const replay = replayAssets({ ...input, through: input.asOf }, holds, {
    foreignCurrency: "Holdings in other currencies aren't covered.",
    notCovered: "",
  });
  // Accounts such as PPF or deposits have no holding period to show.
  const issues = replay.issues.filter((issue) => issue.reason !== "notCovered");

  const holdings: HoldingTerms[] = [];
  for (const { asset, category, categorySource, listed, result } of replay.entries) {
    const remaining = result.lots.filter((lot) => lot.quantity.greaterThan(0));
    if (remaining.length === 0) continue;
    const long: ReturnType<typeof decimal>[] = [];
    const short: ReturnType<typeof decimal>[] = [];
    const undated: ReturnType<typeof decimal>[] = [];
    const noTerm: ReturnType<typeof decimal>[] = [];
    const alwaysShort: ReturnType<typeof decimal>[] = [];
    const turning = new Map<string, ReturnType<typeof decimal>[]>();
    let neverAllLong = false;
    for (const lot of remaining) {
      if (lot.acquiredOn === null) {
        undated.push(lot.quantity);
        continue;
      }
      const rule = holdingRule(category, listed, lot.acquiredOn, input.asOf);
      if (rule.kind === "noTerm") {
        noTerm.push(lot.quantity);
        neverAllLong = true;
      } else if (rule.kind === "alwaysShort") {
        alwaysShort.push(lot.quantity);
        neverAllLong = true;
      } else if (isLongTerm(lot.acquiredOn, input.asOf, rule.months)) {
        long.push(lot.quantity);
      } else {
        short.push(lot.quantity);
        const on = nextDay(addMonths(lot.acquiredOn, rule.months));
        turning.set(on, [...(turning.get(on) ?? []), lot.quantity]);
      }
    }
    const dates = [...turning.keys()].sort();
    const next = dates[0];
    const rule = holdingRule(category, listed, input.asOf, input.asOf);
    holdings.push({
      assetId: asset.id,
      category,
      categorySource,
      rule: rule.kind === "term" ? { kind: "term", months: rule.months } : { kind: rule.kind },
      totalUnits: units(remaining.map((lot) => lot.quantity)),
      longUnits: units(long),
      shortUnits: units(short),
      undatedUnits: units(undated),
      noTermUnits: units(noTerm),
      alwaysShortUnits: units(alwaysShort),
      nextLongTerm: next ? { on: next, units: units(turning.get(next) ?? []) } : null,
      allLongTermOn: neverAllLong || undated.length > 0 ? null : dates.at(-1) ?? null,
    });
  }
  return { asOf: input.asOf, holdings, issues };
}
