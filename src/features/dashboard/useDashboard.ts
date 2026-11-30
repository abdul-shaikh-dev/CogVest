import { useMemo } from "react";
import { calculateDayChangeSummary, type PortfolioDayChangeSummary } from "@/src/domain/dayChange";
import { summarizeFixedDeposits, type FixedDepositSummary } from "@/src/domain/fixedDeposits";
import { decimal, normalizeMoney } from "@/src/domain/precision";
import { summarizeEpfForReporting, includeEpfInPortfolioTotals, type EpfReportingSummary } from "@/src/domain/epf/reporting";
import { getLinkedLegacyEpfAssetIds } from "@/src/domain/epf/legacyLinks";
import type { StoreApi } from "zustand/vanilla";

import {
  calculateAllocation,
  calculateCashBalance,
  calculateConsolidatedHoldingRows,
  calculateHoldings,
  calculateInstrumentAllocation,
  calculatePortfolioRollupTotals,
  calculateMonthlyInvestmentMetrics,
  calculateSectorAllocation,
  combineFuturesWithRollupTotals,
  getConvictionReadiness,
  type AllocationItem,
  type ConsolidatedHoldingRow,
  type ConvictionReadiness,
  type MetadataAllocationItem,
  type MonthlyInvestmentMetrics,
  type PortfolioRollupTotals,
} from "@/src/domain/calculations";
import {
  getPortfolioCurrencyIssues,
  isV1CompatibleQuote,
  type PortfolioCurrencyIssue,
} from "@/src/domain/portfolioCurrency";
import {
  type QuoteRefreshFailure,
  type QuoteRefreshResult,
  type QuoteRefreshTimeout,
  type QuoteFreshnessSummary,
  summarizeQuoteFreshness,
} from "@/src/services/quotes";
import { getPortfolioStore, type PortfolioStoreState } from "@/src/store";
import type { XirrSummary } from "@/src/domain/xirrSummary";
import { wholePortfolioScope, xirrNames } from "./portfolioXirr";
import { useWholePortfolioXirr } from "./useWholePortfolioXirr";
import type { AllocationTargets, DisplayMode, Holding } from "@/src/types";
import { formatLocalCalendarDate } from "@/src/domain/dates";
import {
  calculatePpfPortfolioSummary,
  getLinkedLegacyPpfAssetIds,
} from "@/src/domain/ppf";
import { calculateUsdmPortfolioContribution, type UsdmPortfolioContribution } from "@/src/domain/usdmFutures";
import {
  type RefreshQuotes,
  usePortfolioFields,
  useQuoteRefresh,
  withQuoteMetadata,
} from "@/src/hooks";

type UseDashboardInput = {
  now?: Date;
  refreshQuotes?: RefreshQuotes;
  store?: StoreApi<PortfolioStoreState>;
};

export type DashboardMonthlyMetrics = MonthlyInvestmentMetrics;

export type DashboardState = {
  /** The saved target mix, if any (#764). */
  allocationTargets: AllocationTargets | undefined;
  epfSummary: EpfReportingSummary;
  epfAccountNames: Record<string, string>;
  investedCapitalComplete: boolean;
  /** Annualised Investments return (D8), derived on demand. */
  wholePortfolioXirr: XirrSummary;
  wholePortfolioXirrScope: string;
  xirrNames: Record<string, string>;
  allocation: AllocationItem[];
  cashBalance: number;
  convictionReadiness: ConvictionReadiness;
  currencyIssues: PortfolioCurrencyIssue[];
  /** Today's change, or the last trading day's, over the holdings priced that day (#901). */
  dayChange: PortfolioDayChangeSummary;
  displayMode: DisplayMode;
  holdings: Holding[];
  hasPortfolioRecords: boolean;
  futuresContributions: (UsdmPortfolioContribution & { accountId: string })[];
  futuresEquityInr: number | null;
  ppfConfirmedBalance: number;
  /** Held fixed deposits on today's date (#763). */
  fixedDepositSummary: FixedDepositSummary;
  instrumentAllocation: MetadataAllocationItem[];
  isRefreshing: boolean;
  maskWealthValues: boolean;
  monthlyMetrics: DashboardMonthlyMetrics;
  quoteFailed: QuoteRefreshFailure[];
  quoteFreshness: QuoteFreshnessSummary;
  quoteTimedOut: QuoteRefreshTimeout[];
  refresh: () => Promise<QuoteRefreshResult>;
  refreshError?: string;
  rollupRows: ConsolidatedHoldingRow[];
  /** Holdings, Cash, PPF and fixed deposits: the scope of Progress and month-end snapshots, without Futures or EPF. */
  progressScopeTotals: PortfolioRollupTotals;
  rollupTotals: PortfolioRollupTotals;
  sectorAllocation: MetadataAllocationItem[];
  /** The home-screen widget opt-in (#786). */
  showWidgetValue: boolean;
  toggleMaskWealthValues: () => void;
  totalValue: number | null;
};

function usePortfolioSnapshot(store: StoreApi<PortfolioStoreState>) {
  return usePortfolioFields(store, ["assets", "cashEntries", "distributionCoverage", "distributions", "epf", "fixedDeposits", "futuresAccounts", "measurementBasis", "monthlySnapshots", "openingPositions", "ppfAccounts", "ppfLedgerEntries", "preferences", "quoteCache", "trades"]);
}

export function useDashboard({
  now = new Date(),
  refreshQuotes,
  store = getPortfolioStore(),
}: UseDashboardInput = {}): DashboardState {
  const snapshot = usePortfolioSnapshot(store);
  const {
    failed: quoteFailed,
    isRefreshing,
    refresh,
    refreshError,
    timedOut: quoteTimedOut,
  } = useQuoteRefresh({ now, refreshQuotes, store });
  const asOf = formatLocalCalendarDate(now);
  const {
    assets, cashEntries, epf, fixedDeposits, futuresAccounts,
    monthlySnapshots, openingPositions, ppfAccounts, ppfLedgerEntries, quoteCache, trades,
  } = snapshot;
  const wholePortfolioXirr = useWholePortfolioXirr(store, now);
  // Holdings, totals and allocations depend on the records and the calendar day only (#663).
  const derived = useMemo(() => {
    const currencyIssues = getPortfolioCurrencyIssues(assets, quoteCache);
    // EPF-linked legacy holdings are replaced by the account value included below.
    const linkedLegacyAssetIds = new Set([
      ...getLinkedLegacyPpfAssetIds(ppfAccounts, asOf),
      ...getLinkedLegacyEpfAssetIds(epf.accounts, asOf),
    ]);
    const supportedAssetIds = new Set(
      assets
        .filter(
          (asset) =>
            !linkedLegacyAssetIds.has(asset.id) &&
            isV1CompatibleQuote(asset, quoteCache[asset.id]),
        )
        .map((asset) => asset.id),
    );
    const ppfSummary = calculatePpfPortfolioSummary({
      accounts: ppfAccounts,
      asOf,
      entries: ppfLedgerEntries,
    });
    const holdings = withQuoteMetadata(
      calculateHoldings({ assets, openingPositions, quoteCache, trades, now }),
      quoteCache,
    ).filter(
      (holding) => !linkedLegacyAssetIds.has(holding.asset.id),
    );
    const cashBalance = calculateCashBalance(cashEntries, now);
    const rollupRows = calculateConsolidatedHoldingRows(holdings);
    const epfSummary = summarizeEpfForReporting(epf, asOf);
    const fixedDepositSummary = summarizeFixedDeposits(fixedDeposits, asOf);
    // Fixed deposits join PPF as Debt accounts valued outside market quotes (#763).
    const accountPosition = {
      confirmedBalance: normalizeMoney(decimal(ppfSummary.confirmedBalance).plus(fixedDepositSummary.value)),
      investedBasis: normalizeMoney(decimal(ppfSummary.investedBasis).plus(fixedDepositSummary.invested)),
    };
    return {
      allocation: calculateAllocation({
        cashBalance,
        holdings,
        ppfConfirmedBalance: ppfSummary.confirmedBalance,
        epfRecordedBalance: epfSummary.value,
        fixedDepositValue: fixedDepositSummary.value,
      }),
      cashBalance,
      convictionReadiness: getConvictionReadiness(
        trades.filter((trade) => supportedAssetIds.has(trade.assetId)),
        undefined,
        openingPositions.filter((position) =>
          supportedAssetIds.has(position.assetId),
        ),
      ),
      currencyIssues,
      dayChange: calculateDayChangeSummary(holdings, asOf),
      epfSummary,
      fixedDepositSummary,
      holdings,
      instrumentAllocation: calculateInstrumentAllocation(holdings),
      monthlyMetrics: calculateMonthlyInvestmentMetrics({
        cashEntries, epf, fixedDeposits, now, openingPositions, ppfLedgerEntries, supportedAssetIds, trades,
      }),
      ppfConfirmedBalance: ppfSummary.confirmedBalance,
      rollupRows,
      sectorAllocation: calculateSectorAllocation(holdings),
      spotRollupTotals: calculatePortfolioRollupTotals(rollupRows, cashBalance, holdings, accountPosition),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the calendar day (asOf), not the per-render Date.
  }, [assets, cashEntries, epf, fixedDeposits, openingPositions, ppfAccounts, ppfLedgerEntries, quoteCache, trades, asOf]);
  const { cashBalance, epfSummary, holdings } = derived;
  // Futures valuations are compared with the current time, so they are not memoised.
  const futuresContributions = futuresAccounts.map((account) => ({
    accountId: account.id,
    ...calculateUsdmPortfolioContribution(account, now.toISOString(), cashEntries),
  }));
  const { futuresEquityInr, totals: nonEpfRollupTotals } = combineFuturesWithRollupTotals(
    derived.spotRollupTotals,
    futuresContributions,
  );
  const { totals: rollupTotals, capitalComplete: investedCapitalComplete } = includeEpfInPortfolioTotals(nonEpfRollupTotals, epfSummary);
  const quoteFreshness = summarizeQuoteFreshness(
    holdings
      .filter((holding) => holding.asset.assetClass !== "cash")
      .map((holding) => holding.asset.id),
    quoteCache,
    now,
  );

  function toggleMaskWealthValues() {
    store.getState().updatePreferences({
      maskWealthValues: !store.getState().preferences.maskWealthValues,
    });
  }

  return {
    epfSummary,
    epfAccountNames: Object.fromEntries(epf.accounts.map((account) => [account.id, account.nickname])),
    investedCapitalComplete,
    wholePortfolioXirr,
    wholePortfolioXirrScope: wholePortfolioScope(snapshot, now),
    xirrNames: xirrNames(snapshot),
    ppfConfirmedBalance: derived.ppfConfirmedBalance,
    fixedDepositSummary: derived.fixedDepositSummary,
    allocation: derived.allocation,
    allocationTargets: snapshot.preferences.allocationTargets,
    cashBalance,
    convictionReadiness: derived.convictionReadiness,
    currencyIssues: derived.currencyIssues,
    dayChange: derived.dayChange,
    displayMode: snapshot.preferences.displayMode,
    holdings,
    futuresContributions,
    hasPortfolioRecords: [cashEntries, trades, openingPositions,
      ppfAccounts, ppfLedgerEntries, futuresAccounts, monthlySnapshots, epf.accounts, fixedDeposits]
      .some((records) => records.length > 0),
    futuresEquityInr,
    instrumentAllocation: derived.instrumentAllocation,
    isRefreshing,
    maskWealthValues: snapshot.preferences.maskWealthValues,
    monthlyMetrics: derived.monthlyMetrics,
    quoteFailed,
    quoteFreshness,
    quoteTimedOut,
    refresh,
    refreshError,
    progressScopeTotals: derived.spotRollupTotals,
    rollupRows: derived.rollupRows,
    rollupTotals,
    sectorAllocation: derived.sectorAllocation,
    showWidgetValue: snapshot.preferences.showWidgetValue === true,
    toggleMaskWealthValues,
    totalValue: rollupTotals.totalCurrentValue,
  };
}
