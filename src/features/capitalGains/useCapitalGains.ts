import { useEffect, useMemo, useRef, useState } from "react";
import type { StoreApi } from "zustand/vanilla";

import { buildCapitalGainsReport } from "@/src/domain/capitalGains";
import { formatLocalCalendarDate } from "@/src/domain/dates";
import { usePortfolioFields } from "@/src/hooks";
import { resolveHistoricalPrice } from "@/src/services/quotes";
import type { HistoricalPriceProviderInput } from "@/src/services/quotes/types";
import type { PortfolioStoreState } from "@/src/store";

import { assetsNeedingJan2018Value, capitalGainsYears, jan2018Month, jan2018Prices } from "./capitalGainsView";

export type FetchHistoricalPrice = typeof resolveHistoricalPrice;

/** The report for the chosen year, fetching any missing 31 January 2018 closes once per visit (#900). */
export function useCapitalGains({
  fetchHistoricalPrice = resolveHistoricalPrice,
  now,
  store,
}: {
  fetchHistoricalPrice?: (input: HistoricalPriceProviderInput) => ReturnType<FetchHistoricalPrice>;
  now: Date;
  store: StoreApi<PortfolioStoreState>;
}) {
  const state = usePortfolioFields(store, [
    "assets", "historicalQuoteCache", "openingPositions", "preferences", "trades", "updatePreferences", "upsertHistoricalQuote",
  ]);
  const today = formatLocalCalendarDate(now);
  const years = capitalGainsYears(today);
  const [year, setYear] = useState(years[0]);
  const prices = useMemo(() => jan2018Prices(state.assets, state.historicalQuoteCache), [state.assets, state.historicalQuoteCache]);
  const report = useMemo(() => buildCapitalGainsReport({
    assets: state.assets, trades: state.trades, openingPositions: state.openingPositions,
    financialYearStart: year, jan2018Prices: prices, through: today,
  }), [prices, state.assets, state.openingPositions, state.trades, today, year]);

  const attempted = useRef(new Set<string>());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // Assets whose fetch has finished this visit, whether or not it found a close.
  const [finished, setFinished] = useState<ReadonlySet<string>>(() => new Set());
  const needed = assetsNeedingJan2018Value(report);
  const neededKey = needed.join(",");
  useEffect(() => {
    const ids = neededKey ? neededKey.split(",").filter((id) => !attempted.current.has(id)) : [];
    if (ids.length === 0) return;
    for (const id of ids) attempted.current.add(id);
    // Not cancelled when the report changes: each fetched close is kept.
    void (async () => {
      for (const id of ids) {
        const asset = store.getState().assets.find((item) => item.id === id);
        try {
          const result = asset ? await fetchHistoricalPrice({ asset, targetMonth: jan2018Month }) : null;
          if (result?.ok && mounted.current) store.getState().upsertHistoricalQuote(result.quote);
        } catch {
          // Left as "needs the 31 Jan 2018 value"; tried again on the next visit.
        }
        if (mounted.current) setFinished((previous) => new Set(previous).add(id));
      }
    })();
  }, [fetchHistoricalPrice, neededKey, store]);

  return {
    assets: state.assets,
    fetchingJan2018: needed.some((id) => !finished.has(id)),
    masked: state.preferences.maskWealthValues,
    report,
    setYear,
    toggleMask: () => state.updatePreferences({ maskWealthValues: !state.preferences.maskWealthValues }),
    year,
    years,
  };
}
