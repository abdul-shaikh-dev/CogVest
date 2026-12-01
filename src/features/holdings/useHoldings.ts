import { useMemo } from "react";
import type { StoreApi } from "zustand/vanilla";

import {
  calculateConsolidatedHoldingRows,
  calculateHoldings,
  calculatePortfolioRollupTotals,
  type ConsolidatedHoldingRow,
  type PortfolioRollupTotals,
} from "@/src/domain/calculations";
import { formatLocalCalendarDate } from "@/src/domain/dates";
import { calculateDayChangeSummary } from "@/src/domain/dayChange";
import {
  calculatePpfPortfolioSummary,
  getLinkedLegacyPpfAssetIds,
  type PpfPortfolioSummary,
} from "@/src/domain/ppf";
import {
  type QuoteRefreshFailure,
  type QuoteRefreshResult,
  type QuoteRefreshTimeout,
  type QuoteFreshnessSummary,
  summarizeQuoteFreshness,
} from "@/src/services/quotes";
import { getPortfolioStore, type PortfolioStoreState } from "@/src/store";
import type { Asset, DisplayMode, HoldingsChangeBasis, OpeningPosition, QuoteCache, Trade } from "@/src/types";
import {
  type HoldingWithQuoteMetadata,
  type RefreshQuotes,
  usePortfolioFields,
  useQuoteRefresh,
  withQuoteMetadata,
} from "@/src/hooks";

type UseHoldingsInput = {
  now?: Date;
  refreshQuotes?: RefreshQuotes;
  store?: StoreApi<PortfolioStoreState>;
};

export type HoldingChangeDay = { date: string; isToday: boolean };

export type UseHoldingsResult = {
  assets: Asset[];
  /** What the list's P&L column shows (#901). */
  changeBasis: HoldingsChangeBasis;
  /** The trading day the Today column covers, or null when no holding has a day change. */
  changeDay: HoldingChangeDay | null;
  setChangeBasis: (basis: HoldingsChangeBasis) => void;
  displayMode: DisplayMode;
  failed: QuoteRefreshFailure[];
  /** Any Cash entry is recorded, so a funded purchase is the natural next step. */
  hasCash: boolean;
  holdings: HoldingWithQuoteMetadata[];
  isRefreshing: boolean;
  maskWealthValues: boolean;
  openingPositions: OpeningPosition[];
  ppfSummary: PpfPortfolioSummary;
  quoteCache: QuoteCache;
  refresh: () => Promise<QuoteRefreshResult>;
  quoteFreshness: QuoteFreshnessSummary;
  refreshError?: string;
  timedOut: QuoteRefreshTimeout[];
  rollupRows: ConsolidatedHoldingRow[];
  rollupTotals: PortfolioRollupTotals;
  toggleMaskWealthValues: () => void;
  trades: Trade[];
};

function usePortfolioSnapshot(store: StoreApi<PortfolioStoreState>) {
  return usePortfolioFields(store, ["assets", "cashEntries", "openingPositions", "ppfAccounts", "ppfLedgerEntries", "preferences", "quoteCache", "trades"]);
}

export function useHoldings({
  now = new Date(),
  refreshQuotes,
  store = getPortfolioStore(),
}: UseHoldingsInput = {}): UseHoldingsResult {
  const snapshot = usePortfolioSnapshot(store);
  const { failed, isRefreshing, refresh, refreshError, timedOut } = useQuoteRefresh({ now, refreshQuotes, store });
  const asOf = formatLocalCalendarDate(now);
  // Tab focus and local UI updates do not change the financial replay inputs.
  // Calendar-based accounting rolls over daily; quote freshness below stays live.
  const { holdings, ppfSummary, rollupRows, rollupTotals } = useMemo(() => {
    const accountingDate = new Date(`${asOf}T12:00:00`);
    const ppfSummary = calculatePpfPortfolioSummary({
      accounts: snapshot.ppfAccounts,
      asOf,
      entries: snapshot.ppfLedgerEntries,
    });
    const linkedLegacyAssetIds = getLinkedLegacyPpfAssetIds(snapshot.ppfAccounts, asOf);
    const holdings = withQuoteMetadata(
      calculateHoldings({
        assets: snapshot.assets,
        openingPositions: snapshot.openingPositions,
        quoteCache: snapshot.quoteCache,
        trades: snapshot.trades,
        now: accountingDate,
      }),
      snapshot.quoteCache,
    ).filter(
      (holding) => !linkedLegacyAssetIds.has(holding.asset.id),
    );
    const rollupRows = calculateConsolidatedHoldingRows(holdings);
    const rollupTotals = calculatePortfolioRollupTotals(
      rollupRows,
      0,
      holdings,
      ppfSummary,
    );
    return { holdings, ppfSummary, rollupRows, rollupTotals };
  }, [
    asOf,
    snapshot.assets,
    snapshot.openingPositions,
    snapshot.quoteCache,
    snapshot.trades,
    snapshot.ppfAccounts,
    snapshot.ppfLedgerEntries,
  ]);
  const quoteFreshness = summarizeQuoteFreshness(
    holdings
      .filter((holding) => holding.asset.assetClass !== "cash")
      .map((holding) => holding.asset.id),
    snapshot.quoteCache,
    now,
  );

  // The day the Today column covers, the same day the Dashboard line uses (#901).
  const dayChange = useMemo(() => calculateDayChangeSummary(holdings, asOf), [holdings, asOf]);
  // Kept stable so memoised rows skip re-renders when nothing changed (#138).
  const changeDay = useMemo(
    () => (dayChange.status === "available" ? { date: dayChange.date, isToday: dayChange.isToday } : null),
    [dayChange],
  );

  function setChangeBasis(basis: HoldingsChangeBasis) {
    store.getState().updatePreferences({ holdingsChangeBasis: basis });
  }

  function toggleMaskWealthValues() {
    store.getState().updatePreferences({
      maskWealthValues: !store.getState().preferences.maskWealthValues,
    });
  }

  return {
    assets: snapshot.assets,
    changeBasis: snapshot.preferences.holdingsChangeBasis ?? "overall",
    changeDay,
    setChangeBasis,
    displayMode: snapshot.preferences.displayMode,
    failed,
    hasCash: snapshot.cashEntries.length > 0,
    holdings,
    isRefreshing,
    maskWealthValues: snapshot.preferences.maskWealthValues,
    openingPositions: snapshot.openingPositions,
    ppfSummary,
    /** Saved quotes, for each holding's price label (#938). */
    quoteCache: snapshot.quoteCache,
    refresh,
    refreshError,
    quoteFreshness,
    rollupRows,
    rollupTotals,
    toggleMaskWealthValues,
    timedOut,
    trades: snapshot.trades,
  };
}
