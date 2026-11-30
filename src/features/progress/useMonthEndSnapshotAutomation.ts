import { useEffect, useRef } from "react";
import type { StoreApi } from "zustand/vanilla";

import { getPortfolioStore, type PortfolioStoreState } from "@/src/store";
import { recordBackgroundFailure } from "@/src/services/errorLog";
import { resolveHistoricalPrice } from "@/src/services/quotes";

import { ensureMonthEndSnapshotForStore } from "./useProgress";

// Runs once at app start. It deliberately skips useProgress: building the
// Progress view at the root replayed the portfolio on launch and on every
// store change (#138).
export function useMonthEndSnapshotAutomation({
  enabled = true,
  historicalPriceFetcher = resolveHistoricalPrice,
  now,
  store = getPortfolioStore(),
}: {
  enabled?: boolean;
  historicalPriceFetcher?: typeof resolveHistoricalPrice;
  now?: Date;
  store?: StoreApi<PortfolioStoreState>;
} = {}) {
  const hasRunRef = useRef(false);

  useEffect(() => {
    if (!enabled || hasRunRef.current) {
      return;
    }

    hasRunRef.current = true;
    // Nothing else waits on this run, so an unexpected failure is saved to the error log (#903).
    void Promise.resolve()
      .then(() => ensureMonthEndSnapshotForStore({
        historicalPriceFetcher,
        now,
        retryProvisional: false,
        store,
      }))
      .catch((error: unknown) => recordBackgroundFailure("Month-end check", error));
  }, [enabled, historicalPriceFetcher, now, store]);
}
