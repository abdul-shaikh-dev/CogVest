import { taxCategoryLabels, type HoldingTerms } from "@/src/domain/capitalGains";
import { formatDate } from "@/src/domain/formatters";

/** Holding duration wording (#972), kept apart from the screen so it can be tested. */

export const HOLDING_DURATION_SOURCE = {
  jurisdiction: "India",
  rulesAsOf: "2026-12-06",
  sourceUrl: "https://www.incometaxindia.gov.in/en/sale-of-shares",
} as const;

export const unitText = (quantity: number) =>
  `${quantity.toLocaleString("en-IN", { maximumFractionDigits: 4 })} unit${quantity === 1 ? "" : "s"}`;

const amount = (quantity: number) => quantity.toLocaleString("en-IN", { maximumFractionDigits: 4 });

export type HoldingDurationRow = {
  assetId: string;
  name: string;
  headline: string;
  details: string[];
  caption: string;
  fullyLongTerm: boolean;
  nextOn: string | null;
};

export function headline(terms: HoldingTerms) {
  const { alwaysShortUnits, longUnits, noTermUnits, shortUnits, totalUnits, undatedUnits } = terms;
  if (longUnits === totalUnits) return "All long-term";
  if (shortUnits === totalUnits) return "All short-term";
  if (alwaysShortUnits === totalUnits) return "Always short-term";
  if (noTermUnits === totalUnits) return "No long-term rate";
  if (undatedUnits === totalUnits) return "Purchase date missing";
  return [
    longUnits ? `${amount(longUnits)} long-term` : null,
    shortUnits + alwaysShortUnits ? `${amount(shortUnits + alwaysShortUnits)} short-term` : null,
    noTermUnits ? `${amount(noTermUnits)} with no term` : null,
    undatedUnits ? `${amount(undatedUnits)} undated` : null,
  ].filter(Boolean).join(" · ");
}

export function details(terms: HoldingTerms) {
  const lines: string[] = [];
  const { nextLongTerm } = terms;
  if (nextLongTerm) {
    lines.push(nextLongTerm.units === terms.shortUnits && terms.allLongTermOn === nextLongTerm.on
      ? `All long-term on ${formatDate(nextLongTerm.on)}`
      : `${unitText(nextLongTerm.units)} turn long-term on ${formatDate(nextLongTerm.on)}`);
  }
  if (terms.alwaysShortUnits) {
    lines.push("Debt fund units bought on or after 1 Apr 2023 are always short-term.");
  }
  if (terms.noTermUnits && terms.noTermUnits !== terms.totalUnits) lines.push("Crypto has no long-term rate.");
  if (terms.undatedUnits) {
    lines.push(`${unitText(terms.undatedUnits)} have no purchase date, so their term isn't known. Add the date to the record.`);
  }
  return lines;
}

export function caption(terms: HoldingTerms) {
  const category = taxCategoryLabels[terms.category];
  const suggested = terms.categorySource === "suggested" ? " (suggested)" : "";
  const rule = terms.rule.kind === "term" ? ` · long-term after ${terms.rule.months} months` : "";
  return `${amount(terms.totalUnits)} held · ${category}${suggested}${rule}`;
}

/** Soonest to turn long-term first, then fully long-term, then the rest; by name within each. */
export function durationRows(terms: readonly HoldingTerms[], names: ReadonlyMap<string, string>): HoldingDurationRow[] {
  const rows = terms.map((item) => ({
    assetId: item.assetId,
    caption: caption(item),
    details: details(item),
    fullyLongTerm: item.longUnits === item.totalUnits,
    headline: headline(item),
    name: names.get(item.assetId) ?? "Holding",
    nextOn: item.nextLongTerm?.on ?? null,
  }));
  const rank = (row: HoldingDurationRow) => (row.nextOn ? 0 : row.fullyLongTerm ? 1 : 2);
  return rows.sort((a, b) =>
    rank(a) - rank(b) || (a.nextOn ?? "").localeCompare(b.nextOn ?? "") || a.name.localeCompare(b.name));
}

export function summaryText(rows: readonly HoldingDurationRow[], asOf: string) {
  const fully = rows.filter((row) => row.fullyLongTerm).length;
  return `As of ${formatDate(asOf)}: ${fully} of ${rows.length} holding${rows.length === 1 ? "" : "s"} fully long-term`;
}
