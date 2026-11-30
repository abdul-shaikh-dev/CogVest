import { useEffect, useMemo, useState } from "react";
import type { StoreApi } from "zustand/vanilla";

import type { PortfolioValuePoint } from "@/src/domain/portfolioValueLog";
import { usePortfolioFields } from "@/src/hooks/usePortfolioSlice";
import { createPortfolioValueLogStorage, type PortfolioValueLogStorage } from "@/src/services/portfolioValueLogStorage";
import type { PortfolioStoreState } from "@/src/store";

import { buildValueChartModel, type ValueChartModel, type ValueChartRange } from "./valueChartModel";

/**
 * The Dashboard value chart's data (#902). Saves today's value while the
 * total is fully priced, then builds the chart after the first render so the
 * Dashboard appears without waiting for it.
 */
export function useValueChart({ live, logStorage, store, today }: {
  /** Today's fully priced total, or null while any value is pending or refreshing. */
  live: PortfolioValuePoint | null;
  logStorage?: PortfolioValueLogStorage;
  store: StoreApi<PortfolioStoreState>;
  today: string;
}) {
  const { monthlySnapshots } = usePortfolioFields(store, ["monthlySnapshots"]);
  const [storage] = useState(() => logStorage ?? createPortfolioValueLogStorage());
  const [log, setLog] = useState<readonly PortfolioValuePoint[] | null>(null);
  const [range, setRange] = useState<ValueChartRange>("1Y");

  // Read the stored log once the first frame is on screen.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setLog(storage.read().points));
    return () => cancelAnimationFrame(frame);
  }, [storage]);

  // Save today's value; a later value the same day replaces it. The chart
  // already shows `live` as today's point, so nothing here needs to re-render.
  const liveKey = live ? `${live.date}|${live.value}|${live.invested}|${live.cash}` : null;
  useEffect(() => {
    if (live) storage.record(live);
    // liveKey stands for live's contents.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveKey, storage]);

  const model = useMemo<ValueChartModel | null>(
    () => (log === null ? null : buildValueChartModel({ live, log, range, snapshots: monthlySnapshots, today })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [liveKey, log, monthlySnapshots, range, today],
  );

  return { model, range, setRange };
}
