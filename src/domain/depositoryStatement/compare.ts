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
  | { kind: "onlyCogVest"; assetId: string; name: string; isin: string | null; cogvestQuantity: number };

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

  const order: Record<StatementCheckRow["kind"], number> = { different: 0, onlyStatement: 1, onlyCogVest: 2, matches: 3 };
  rows.sort((a, b) => order[a.kind] - order[b.kind] || a.name.localeCompare(b.name));
  const counts = { different: 0, matches: 0, onlyCogVest: 0, onlyStatement: 0 };
  for (const row of rows) counts[row.kind] += 1;
  return { asOf: statement.asOf, counts, rows };
}
