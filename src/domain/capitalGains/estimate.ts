import { decimal, normalizeMoney, sumFinancialValues } from "@/src/domain/precision";

import type { CapitalGainsReport } from "./report";
import { july2024ChangeDate } from "./taxRules";

/**
 * An estimate of tax on one year's realised capital gains (#926), for the
 * rates fixed by law and, when the user has chosen one, their slab rate.
 * Before surcharge, cess, rebates and the rest of their income. Losses are
 * set off only within a line, as the report's totals are.
 */

type ReadyReport = Extract<CapitalGainsReport, { status: "ready" }>;

export type EstimateLineKind = "equityShort" | "equityLong" | "otherLong" | "otherLongIndexed" | "crypto" | "slab";

export type EstimateLine = {
  key: string;
  kind: EstimateLineKind;
  /** The gain the rate applies to: net of losses in the line, less the exemption for long-term equity. */
  taxable: number;
  /** Percent, or null where it can't be estimated (indexation, or no slab rate chosen). */
  rate: number | null;
  tax: number | null;
};

export type TaxEstimate = {
  lines: EstimateLine[];
  /** Sum of the lines that could be estimated. */
  total: number;
  /** False when a line couldn't be estimated, so the total leaves something out. */
  complete: boolean;
};

const lineOrder: EstimateLineKind[] = ["equityShort", "equityLong", "otherLong", "otherLongIndexed", "crypto", "slab"];

/** Which line a counted lot belongs to, and its fixed rate (null for slab or indexed). */
function classify(category: string, term: string | null, soldOn: string): { kind: EstimateLineKind; rate: number | null } {
  const afterChange = soldOn >= july2024ChangeDate;
  if (category === "crypto") return { kind: "crypto", rate: 30 };
  if (category === "listedEquity" || category === "equityFund") {
    return term === "short" ? { kind: "equityShort", rate: afterChange ? 20 : 15 } : { kind: "equityLong", rate: afterChange ? 12.5 : 10 };
  }
  if (term === "long") return afterChange ? { kind: "otherLong", rate: 12.5 } : { kind: "otherLongIndexed", rate: null };
  return { kind: "slab", rate: null };
}

export function estimateCapitalGainsTax(report: ReadyReport, slabRate: number | undefined): TaxEstimate {
  // Gains per line and rate; crypto keeps gains only, since its losses can't be set off.
  const buckets = new Map<string, { kind: EstimateLineKind; rate: number | null; amounts: number[] }>();
  for (const sale of report.sales) {
    for (const lot of sale.lots) {
      if (lot.status !== "ok" || lot.gain === null) continue;
      const { kind, rate } = classify(sale.category, lot.term, sale.soldOn);
      if (kind === "crypto" && lot.gain < 0) continue;
      const key = `${kind}:${rate ?? "none"}`;
      const bucket = buckets.get(key) ?? { kind, rate, amounts: [] };
      bucket.amounts.push(lot.gain);
      buckets.set(key, bucket);
    }
  }

  // The exemption goes first against the higher long-term equity rate, which
  // only matters in FY 2024-25, when both rates applied.
  let exemptionLeft = decimal(report.equityLongTerm.exemption);
  const equityLong = [...buckets.entries()].filter(([, bucket]) => bucket.kind === "equityLong")
    .sort(([, a], [, b]) => (b.rate ?? 0) - (a.rate ?? 0));
  const taxableByKey = new Map<string, number>();
  for (const [key, bucket] of equityLong) {
    const net = sumFinancialValues(bucket.amounts);
    const used = net.greaterThan(0) ? (net.lessThan(exemptionLeft) ? net : exemptionLeft) : decimal(0);
    exemptionLeft = exemptionLeft.minus(used);
    taxableByKey.set(key, normalizeMoney(net.minus(used)));
  }

  const lines: EstimateLine[] = [];
  for (const [key, bucket] of buckets) {
    const taxable = taxableByKey.get(key) ?? normalizeMoney(sumFinancialValues(bucket.amounts));
    if (taxable <= 0) continue;
    const rate = bucket.kind === "slab" ? (slabRate ?? null) : bucket.rate;
    const tax = rate === null ? null : normalizeMoney(decimal(taxable).times(rate).dividedBy(100));
    lines.push({ key, kind: bucket.kind, taxable, rate, tax });
  }
  lines.sort((a, b) => lineOrder.indexOf(a.kind) - lineOrder.indexOf(b.kind) || (b.rate ?? 0) - (a.rate ?? 0));
  return {
    lines,
    total: normalizeMoney(sumFinancialValues(lines.map((line) => line.tax ?? 0))),
    complete: lines.every((line) => line.tax !== null),
  };
}
