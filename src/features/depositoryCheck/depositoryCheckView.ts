import type { CdslParseResult } from "@/src/domain/depositoryStatement/cdslCas";
import type { StatementCheck, StatementCheckRow } from "@/src/domain/depositoryStatement/compare";
import { formatDate } from "@/src/domain/formatters";

/** Statement-check wording (#952), kept apart from the screen so it can be tested. */

export const unitsText = (quantity: number) =>
  `${quantity.toLocaleString("en-IN", { maximumFractionDigits: 4 })} unit${quantity === 1 ? "" : "s"}`;

export const unsupportedText: Record<Extract<CdslParseResult, { status: "unsupported" }>["reason"], string> = {
  datesDisagree: "This statement's holdings tables have different dates, so it can't be compared. Nothing was changed.",
  noHoldings: "No holdings were found in this statement. Nothing was changed.",
  notCdsl: "This isn't a CDSL statement, or its layout isn't supported yet. Nothing was changed.",
  unreadable: "Some holdings in this statement couldn't be read reliably, so it can't be compared. Nothing was changed.",
};

export function summaryText(check: StatementCheck) {
  const { counts } = check;
  const parts = [
    `${counts.matches} match`,
    counts.different ? `${counts.different} different` : null,
    counts.likelySame ? `${counts.likelySame} likely the same` : null,
    counts.onlyStatement ? `${counts.onlyStatement} only on the statement` : null,
    counts.onlyCogVest ? `${counts.onlyCogVest} only in CogVest` : null,
  ].filter(Boolean);
  return `As on ${formatDate(check.asOf)}: ${parts.join(" · ")}`;
}

export function allMatch(check: StatementCheck) {
  return check.counts.different + check.counts.likelySame + check.counts.onlyStatement + check.counts.onlyCogVest === 0;
}

export function rowMeta(row: StatementCheckRow) {
  switch (row.kind) {
    case "matches":
      return `${unitsText(row.quantity)} · ${row.isin}`;
    case "different":
      return `Statement ${unitsText(row.statementQuantity)} · CogVest ${unitsText(row.cogvestQuantity)}`;
    case "onlyStatement":
      return `Statement ${unitsText(row.statementQuantity)} · ${row.isin}`;
    case "onlyCogVest":
      return `CogVest ${unitsText(row.cogvestQuantity)} · ${row.isin ?? "no ISIN saved"}`;
    case "likelySame":
      return `${unitsText(row.quantity)} on both · ${row.isin}`;
  }
}

export const differentHelp =
  "Usually a bonus, split, merger, transfer, or an import not done yet. Open the holding to check its records.";
export const onlyCogVestHelp =
  "Not on the statement: often a sale or transfer that wasn't recorded, or a holding with no ISIN saved.";
export const likelySameHelp =
  "The units agree, but the CogVest holding has no ISIN saved. Save the statement's ISIN on it to match them.";
export const onlyStatementHelp =
  "Add it with what you paid, or link it to a holding you already have that has no ISIN saved.";

export function rowKey(row: StatementCheckRow) {
  return row.kind === "onlyCogVest" ? `cogvest-${row.assetId}` : `${row.kind}-${row.isin}`;
}

/** The statement predates every record in CogVest: differences may just be history not entered. */
export function olderThanRecordsText(asOf: string, earliestRecord: string | null) {
  return earliestRecord && asOf < earliestRecord
    ? `This statement is older than your first record in CogVest (${formatDate(earliestRecord)}), so holdings may not match yet.`
    : null;
}
