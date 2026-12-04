import type { Asset } from "@/src/types";

import type { CapitalGainsReport, GainLot } from "./report";
import { taxCategoryLabels } from "./taxRules";

/**
 * The per-lot rows of a capital gains report as CSV (#900). Never masked: the
 * screen asks before saving it.
 */

const headers = [
  "Financial year", "Asset", "Symbol", "ISIN", "Category", "Category source", "Sale date", "Sale status",
  "Lot source", "Acquired on", "Quantity", "Cost", "31 Jan 2018 value", "Cost used", "Sale value", "Gain",
  "Holding days", "Term", "Rate label", "Lot status",
];

const lotStatusText: Record<GainLot["status"], string> = {
  ok: "Counted",
  needsDate: "Needs a purchase date",
  needsJan2018Value: "Needs the 31 Jan 2018 value",
  needsReview: "Needs review",
};

export function csvCell(text: string) {
  // Quote fields with separators, and stop a spreadsheet reading text as a formula.
  const numeric = /^-?\d+(\.\d+)?$/u.test(text);
  const safe = !numeric && /^[=+\-@\t\r]/u.test(text) ? `'${text}` : text;
  return /[",\n\r]/u.test(safe) ? `"${safe.replace(/"/gu, '""')}"` : safe;
}

export function capitalGainsCsv(report: Extract<CapitalGainsReport, { status: "ready" }>, assets: readonly Asset[]) {
  const byId = new Map(assets.map((asset) => [asset.id, asset]));
  const rows = [headers];
  for (const sale of report.sales) {
    const asset = byId.get(sale.assetId);
    for (const lot of sale.lots) {
      rows.push([
        report.year.label, asset?.name ?? sale.assetId, asset?.symbol ?? "", asset?.isin ?? "",
        taxCategoryLabels[sale.category], sale.categorySource === "confirmed" ? "Confirmed" : "Suggested",
        sale.soldOn, sale.status, lot.source, lot.acquiredOn ?? "", String(lot.quantity),
        lot.cost === null ? "" : lot.cost.toFixed(2), lot.jan2018Value === undefined ? "" : lot.jan2018Value.toFixed(2),
        lot.costUsed === null ? "" : lot.costUsed.toFixed(2), lot.saleValue.toFixed(2), lot.gain === null ? "" : lot.gain.toFixed(2),
        lot.holdingDays === null ? "" : String(lot.holdingDays), lot.term ?? (lot.status === "ok" ? "None" : ""), lot.rate ?? "",
        lotStatusText[lot.status],
      ]);
    }
  }
  return `${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

export function capitalGainsCsvFileName(report: Extract<CapitalGainsReport, { status: "ready" }>) {
  return `cogvest-capital-gains-${report.year.startYear}-${String((report.year.startYear + 1) % 100).padStart(2, "0")}.csv`;
}
