import { createFamilySummary } from "@/src/domain/familySummary";
import { familySummaryPreviewView } from "@/src/features/familySummary/familySummaryView";
import { emptyEpfState } from "@/src/domain/epf/persistence";
import { familySummarySeed } from "@/src/testing/familySummaryFixture";

// Synthetic data only (#966).
describe("family summary preview wording", () => {
  it("lists counts by group and explains rows without an INR value", () => {
    const view = familySummaryPreviewView(createFamilySummary(familySummarySeed()));
    expect(view.lines[0]).toEqual({ count: "5", label: "Shares and ETFs", testID: "family-summary-count-listedSharesAndEtfs" });
    expect(view.lines.map((line) => line.label)).toEqual([
      "Shares and ETFs", "Mutual funds", "USD holdings", "Other holdings", "Cash", "Fixed deposits", "PPF", "EPF",
    ]);
    expect(view.total).toBe(1387660.38);
    expect(view.missingNote).toBe("4 items have no INR value yet, so they aren't in the total. They're still listed.");
    expect(view.empty).toBe(false);
  });

  it("says when there is nothing to include", () => {
    const seed = familySummarySeed();
    const view = familySummaryPreviewView(createFamilySummary({
      ...seed, assets: [], cashEntries: [], epf: emptyEpfState(), fixedDeposits: [], ppfAccounts: [], trades: [],
    }));
    expect(view).toEqual({ empty: true, lines: [], missingNote: null, total: 0 });
  });
});
