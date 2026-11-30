import { hasCanonicalAssetConflict } from "@/src/domain/assets";
import {
  calculateAllocation,
  calculateCashBalance,
  calculateConsolidatedHoldingRows,
  calculateHoldings,
  calculatePortfolioRollupTotals,
} from "@/src/domain/calculations";
import { formatLocalCalendarDate } from "@/src/domain/dates";
import { fixedDepositValue, summarizeFixedDeposits } from "@/src/domain/fixedDeposits";
import { decimal, normalizeMoney } from "@/src/domain/precision";
import {
  calculatePpfPortfolioSummary,
  getLinkedLegacyPpfAssetIds,
} from "@/src/domain/ppf";
import type { PortfolioStoreState } from "@/src/store";

export type E2eAssetEvidence = {
  asset: PortfolioStoreState["assets"][number];
  holding?: ReturnType<typeof calculateHoldings>[number];
  key: string;
  openingPositions: PortfolioStoreState["openingPositions"];
  quote?: PortfolioStoreState["quoteCache"][string];
};

export type E2ePortfolioEvidence = {
  allocation: ReturnType<typeof calculateAllocation>;
  assets: E2eAssetEvidence[];
  assetCount: number;
  cashBalance: number;
  cashEntryCount: number;
  distributionCount: number;
  distributionCoverageCount: number;
  duplicateIdentityCount: number;
  epfAccountCount: number;
  epfEventCount: number;
  latestSnapshotMonth: string | null;
  maskWealthValues: boolean;
  monthlySnapshotCount: number;
  openingPositionCount: number;
  importedTransactionCount: number;
  /** One line per fixed deposit (#763): its record and its value today. */
  fixedDeposits: Array<{ key: string; line: string }>;
  fixedDepositValue: number;
  ppfAccounts: ReturnType<typeof calculatePpfPortfolioSummary>["accounts"];
  ppfConfirmedBalance: number;
  ppfCount: number;
  rollupTotals: ReturnType<typeof calculatePortfolioRollupTotals>;
  /** The saved target mix (#764), as stored. */
  allocationTargets: PortfolioStoreState["preferences"]["allocationTargets"] | null;
  /** Saved savings goals (#767), as stored. */
  savingsGoals: PortfolioStoreState["savingsGoals"];
  /** One line per SIP template (#766) with its handled months and confirmed purchases. */
  sipLines: string[];
  /** Cash deposits recorded by deposit-funded SIP confirmations. */
  sipDepositCount: number;
  tradeCount: number;
};

export function toEvidenceKey(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function buildE2ePortfolioEvidence(
  state: PortfolioStoreState,
  now = new Date(),
): E2ePortfolioEvidence {
  const asOf = formatLocalCalendarDate(now);
  const linkedLegacyAssetIds = getLinkedLegacyPpfAssetIds(
    state.ppfAccounts,
    asOf,
  );
  const holdings = calculateHoldings({
    assets: state.assets,
    openingPositions: state.openingPositions,
    quoteCache: state.quoteCache,
    trades: state.trades,
  }).filter((holding) => !linkedLegacyAssetIds.has(holding.asset.id));
  const ppfSummary = calculatePpfPortfolioSummary({
    accounts: state.ppfAccounts,
    asOf,
    entries: state.ppfLedgerEntries,
  });
  const cashBalance = calculateCashBalance(state.cashEntries, now);
  const fixedDepositSummary = summarizeFixedDeposits(state.fixedDeposits, asOf);
  const allocation = calculateAllocation({
    cashBalance,
    holdings,
    ppfConfirmedBalance: ppfSummary.confirmedBalance,
    fixedDepositValue: fixedDepositSummary.value,
  });
  const rollupTotals = calculatePortfolioRollupTotals(
    calculateConsolidatedHoldingRows(holdings),
    cashBalance,
    holdings,
    {
      confirmedBalance: normalizeMoney(decimal(ppfSummary.confirmedBalance).plus(fixedDepositSummary.value)),
      investedBasis: normalizeMoney(decimal(ppfSummary.investedBasis).plus(fixedDepositSummary.invested)),
    },
  );

  return {
    allocation,
    assetCount: state.assets.length,
    assets: state.assets.map((asset) => ({
      asset,
      holding: holdings.find((holding) => holding.asset.id === asset.id),
      key: toEvidenceKey(asset.quoteSourceId ?? asset.ticker ?? asset.id),
      openingPositions: state.openingPositions.filter(
        (position) => position.assetId === asset.id,
      ),
      quote: state.quoteCache[asset.id],
    })),
    duplicateIdentityCount: state.assets.filter((asset) =>
      hasCanonicalAssetConflict(state.assets, asset),
    ).length,
    cashBalance,
    cashEntryCount: state.cashEntries.length,
    distributionCount: state.distributions.length,
    distributionCoverageCount: state.distributionCoverage.length,
    importedTransactionCount: state.trades.filter(
      (trade) => trade.importProvenance !== undefined,
    ).length,
    epfAccountCount: state.epf.accounts.length,
    epfEventCount: state.epf.events.length,
    latestSnapshotMonth: state.monthlySnapshots
      .map((snapshot) => snapshot.month)
      .sort()
      .at(-1) ?? null,
    maskWealthValues: state.preferences.maskWealthValues,
    monthlySnapshotCount: state.monthlySnapshots.length,
    openingPositionCount: state.openingPositions.length,
    fixedDeposits: state.fixedDeposits.map((deposit) => {
      const valuation = fixedDepositValue(deposit, asOf);
      return {
        key: toEvidenceKey(deposit.nickname),
        line: [
          `principal ${deposit.principal}`, `maturity ${deposit.maturityAmount}`,
          `${deposit.startDate} to ${deposit.maturityDate}`, `from Cash ${deposit.fundedFromCash ? "yes" : "no"}`,
          `status ${valuation.status}`,
          "value" in valuation ? `value ${valuation.value}` : null,
          deposit.closure ? `closed ${deposit.closure.kind} ${deposit.closure.date} received ${deposit.closure.amountReceived} to Cash ${deposit.closure.toCash ? "yes" : "no"}` : null,
        ].filter(Boolean).join(" | "),
      };
    }),
    fixedDepositValue: fixedDepositSummary.value,
    ppfAccounts: ppfSummary.accounts,
    ppfConfirmedBalance: ppfSummary.confirmedBalance,
    ppfCount: state.ppfAccounts.length,
    rollupTotals,
    savingsGoals: state.savingsGoals,
    sipDepositCount: state.cashEntries.filter((entry) => entry.id.startsWith("cash-sip-")).length,
    sipLines: state.sipTemplates.map((template) => {
      const handled = template.handledMonths.map((item) => {
        if (item.status === "skipped") return `${item.month} skipped`;
        const trade = state.trades.find((candidate) => candidate.id === item.tradeId);
        return trade && trade.type === "buy"
          ? `${item.month} confirmed ${trade.quantity} @ ${trade.pricePerUnit} = ${trade.totalValue} on ${trade.date}`
          : `${item.month} confirmed, purchase missing`;
      });
      return `SIP: ${template.assetId} | ${template.amountInr} on day ${template.dayOfMonth} from ${template.startMonth} | ${template.funding} | ${template.paused ? "paused" : "active"} | ${handled.join("; ") || "none handled"}`;
    }),
    allocationTargets: state.preferences.allocationTargets ?? null,
    tradeCount: state.trades.length,
  };
}
