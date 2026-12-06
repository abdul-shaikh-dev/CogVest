import { calculateHoldings } from "@/src/domain/calculations/holdings";
import { decimal, isWithinQuantum, quantityQuantum } from "@/src/domain/precision";
import type { Asset, OpeningPosition, Trade } from "@/src/types";

import type { CdslStatement, StatementHolding } from "./cdslCas";

/**
 * Compares a depository statement with CogVest's records on the statement
 * date (#952, docs/design/depository-statement-check-contract.md). Matches by
 * ISIN only. Derived and never stored; nothing here changes a record.
 */

export type StatementSection = "demat" | "fund";

export type StatementCheckRow =
  | { kind: "matches"; isin: string; name: string; section: StatementSection; quantity: number; assetIds: string[] }
  | {
    kind: "different";
    isin: string;
    name: string;
    section: StatementSection;
    statementQuantity: number;
    cogvestQuantity: number;
    assetIds: string[];
  }
  | { kind: "onlyStatement"; isin: string; name: string; section: StatementSection; statementQuantity: number }
  | { kind: "onlyCogVest"; assetId: string; name: string; isin: string | null; cogvestQuantity: number }
  /**
   * A statement line and a CogVest holding with no ISIN saved, with the same
   * units, and the only such pair either way (#970): most likely one holding
   * added by search. Saving the ISIN makes it a match.
   */
  | {
    kind: "likelySame";
    isin: string;
    name: string;
    section: StatementSection;
    quantity: number;
    assetId: string;
    cogvestName: string;
  };

export type StatementCheck = {
  asOf: string;
  rows: StatementCheckRow[];
  counts: Record<StatementCheckRow["kind"], number>;
};

const notInDemat = new Set(["cash", "crypto", "fixedDeposit", "ppf"]);

/** Holdings a depository statement can list: INR securities and fund units. */
export function isStatementEligibleAsset(asset: Asset) {
  return asset.currency === "INR" &&
    asset.assetClass !== "cash" && asset.assetClass !== "crypto" &&
    !notInDemat.has(asset.instrumentType ?? "");
}

export function normalizedIsin(isin: string | undefined | null) {
  const value = isin?.trim().toUpperCase() ?? "";
  return /^IN[A-Z0-9]{10}$/u.test(value) ? value : null;
}

/** Each ISIN once, units summed: one fund can sit in several folios. */
function byIsin(holdings: readonly StatementHolding[], section: StatementSection) {
  const merged = new Map<string, { isin: string; name: string; quantity: ReturnType<typeof decimal>; section: StatementSection }>();
  for (const holding of holdings) {
    const current = merged.get(holding.isin);
    merged.set(holding.isin, {
      isin: holding.isin,
      name: current?.name ?? holding.name,
      quantity: (current?.quantity ?? decimal(0)).plus(holding.quantity),
      section: current?.section ?? section,
    });
  }
  return merged;
}

export function checkStatement({
  assets,
  openingPositions,
  statement,
  trades,
}: {
  assets: readonly Asset[];
  openingPositions: readonly OpeningPosition[];
  statement: CdslStatement;
  trades: readonly Trade[];
}): StatementCheck {
  const eligible = assets.filter(isStatementEligibleAsset);
  // Local noon on the statement date: records dated that day count.
  const holdings = calculateHoldings({
    assets: eligible,
    now: new Date(`${statement.asOf}T12:00:00`),
    openingPositions: openingPositions as OpeningPosition[],
    quoteCache: {},
    trades: trades as Trade[],
  });
  const quantityByAsset = new Map(holdings.map((holding) => [holding.asset.id, decimal(holding.totalUnits)]));

  const statementByIsin = new Map([...byIsin(statement.funds, "fund"), ...byIsin(statement.demat, "demat")]);
  const assetsByIsin = new Map<string, Asset[]>();
  for (const asset of eligible) {
    const isin = normalizedIsin(asset.isin);
    if (isin) assetsByIsin.set(isin, [...(assetsByIsin.get(isin) ?? []), asset]);
  }

  const rows: StatementCheckRow[] = [];
  for (const line of statementByIsin.values()) {
    const matched = assetsByIsin.get(line.isin) ?? [];
    const cogvest = matched.reduce((sum, asset) => sum.plus(quantityByAsset.get(asset.id) ?? 0), decimal(0));
    const base = { isin: line.isin, name: line.name, section: line.section };
    // A saved holding with that ISIN but none held is a difference, not a gap.
    if (matched.length === 0) {
      rows.push({ ...base, kind: "onlyStatement", statementQuantity: line.quantity.toNumber() });
      continue;
    }
    const assetIds = matched.map((asset) => asset.id);
    if (isWithinQuantum(cogvest, line.quantity, quantityQuantum)) {
      rows.push({ ...base, assetIds, kind: "matches", quantity: line.quantity.toNumber() });
    } else {
      rows.push({
        ...base, assetIds, cogvestQuantity: cogvest.toNumber(), kind: "different", statementQuantity: line.quantity.toNumber(),
      });
    }
  }
  for (const asset of eligible) {
    const quantity = quantityByAsset.get(asset.id);
    const isin = normalizedIsin(asset.isin);
    if (!quantity || quantity.lessThanOrEqualTo(0) || (isin && statementByIsin.has(isin))) continue;
    rows.push({ assetId: asset.id, cogvestQuantity: quantity.toNumber(), isin, kind: "onlyCogVest", name: asset.name });
  }

  pairLikelySame(rows);
  const order: Record<StatementCheckRow["kind"], number> = { different: 0, likelySame: 1, onlyStatement: 2, onlyCogVest: 3, matches: 4 };
  rows.sort((a, b) => order[a.kind] - order[b.kind] || a.name.localeCompare(b.name));
  const counts = { different: 0, likelySame: 0, matches: 0, onlyCogVest: 0, onlyStatement: 0 };
  for (const row of rows) counts[row.kind] += 1;
  return { asOf: statement.asOf, counts, rows };
}

type Row<Kind extends StatementCheckRow["kind"]> = Extract<StatementCheckRow, { kind: Kind }>;

/**
 * Pairs a statement-only line with a CogVest holding that has no ISIN saved
 * when their units agree and neither has another candidate. Anything
 * ambiguous stays as it is, with its Add and Link options.
 */
function pairLikelySame(rows: StatementCheckRow[]) {
  const sameUnits = (a: number, b: number) => isWithinQuantum(decimal(a), decimal(b), quantityQuantum);
  const onlyStatement = rows.filter((row): row is Row<"onlyStatement"> => row.kind === "onlyStatement");
  const unsaved = rows.filter((row): row is Row<"onlyCogVest"> => row.kind === "onlyCogVest" && row.isin === null);
  for (const line of onlyStatement) {
    const holdings = unsaved.filter((row) => sameUnits(row.cogvestQuantity, line.statementQuantity));
    if (holdings.length !== 1) continue;
    const [holding] = holdings;
    const lines = onlyStatement.filter((row) => sameUnits(row.statementQuantity, holding.cogvestQuantity));
    if (lines.length !== 1) continue;
    rows.splice(rows.indexOf(line), 1, {
      assetId: holding.assetId,
      cogvestName: holding.name,
      isin: line.isin,
      kind: "likelySame",
      name: line.name,
      quantity: line.statementQuantity,
      section: line.section,
    });
    rows.splice(rows.indexOf(holding), 1);
  }
}
