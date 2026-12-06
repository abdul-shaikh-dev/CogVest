import type { FamilySummary, FamilySummaryGroup } from "@/src/domain/familySummary";
import { familySummaryPreview } from "@/src/domain/familySummary";

/** Wording for the Summary for family screen (#966), kept apart so it can be tested. */

export const familySummaryGroupLabels: Record<FamilySummaryGroup, string> = {
  cash: "Cash",
  epf: "EPF",
  fixedDeposits: "Fixed deposits",
  listedSharesAndEtfs: "Shares and ETFs",
  mutualFunds: "Mutual funds",
  otherHoldings: "Other holdings",
  ppf: "PPF",
  usdHoldings: "USD holdings",
};

export const familySummaryLeftOut = "Left out: crypto and futures accounts, and all transactions, costs and history.";

export type FamilySummaryPreviewView = {
  lines: { count: string; label: string; testID: string }[];
  total: number;
  /** Rows the total can't include, such as USD without a rate or a holding with no price. */
  missingNote: string | null;
  empty: boolean;
};

export function familySummaryPreviewView(summary: FamilySummary): FamilySummaryPreviewView {
  const preview = familySummaryPreview(summary);
  const missing = preview.rowsWithoutInrValue;
  return {
    empty: summary.rows.length === 0,
    lines: preview.counts.map(({ count, group }) => ({
      count: String(count),
      label: familySummaryGroupLabels[group],
      testID: `family-summary-count-${group}`,
    })),
    missingNote: missing === 0 ? null
      : `${missing} ${missing === 1 ? "item has" : "items have"} no INR value yet, so ${missing === 1 ? "it isn't" : "they aren't"} in the total. ${missing === 1 ? "It's" : "They're"} still listed.`,
    total: preview.inrValue,
  };
}
