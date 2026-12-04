import { useMemo } from "react";
import type { StoreApi } from "zustand/vanilla";

import { calculateMonthlyProgressSummaries } from "@/src/domain/calculations";
import { formatLocalCalendarDate } from "@/src/domain/dates";
import { calculateFireGoalProjection, type FireGoalProjection, type MonthlyNetAddition } from "@/src/domain/fireGoals";
import {
  calculateSavingsGoalProgress,
  overlappingSavingsGoalIds,
  type SavingsGoalProgress,
  type SavingsGoalValueSources,
} from "@/src/domain/savingsGoals";
import { usePortfolioFields } from "@/src/hooks";
import { getPortfolioStore, type PortfolioStoreState } from "@/src/store";
import { isFireGoal, type AmountSavingsGoal, type FireSavingsGoal, type SavingsGoal } from "@/src/types";

import { buildSavingsGoalValueSources } from "./goalValueSources";

export type SavingsGoalView =
  | { kind: "amount"; goal: AmountSavingsGoal; overlaps: boolean; progress: SavingsGoalProgress }
  | {
      kind: "fire";
      goal: FireSavingsGoal;
      overlaps: boolean;
      projection: FireGoalProjection;
      /** The goal counts PPF, EPF or fixed deposits, which may not be withdrawable yet. */
      countsLockedMoney: boolean;
    };

function countsLockedMoney(goal: SavingsGoal, sources: SavingsGoalValueSources) {
  if (goal.scope.kind === "selected") {
    return goal.scope.ppfAccountIds.length + goal.scope.epfAccountIds.length + (goal.scope.fixedDepositIds?.length ?? 0) > 0;
  }
  return [...sources.ppfBalancesInr.values()].some((value) => value > 0) ||
    [...sources.epfBalancesInr.values()].some((value) => value !== 0) ||
    [...sources.fixedDepositValuesInr.values()].some((value) => value > 0);
}

/**
 * Goals with today's progress (#767) and FIRE projections (#916), valued as
 * the Dashboard values the portfolio.
 */
export function useSavingsGoals({ now = new Date(), store = getPortfolioStore() }: {
  now?: Date;
  store?: StoreApi<PortfolioStoreState>;
} = {}) {
  const snapshot = usePortfolioFields(store, [
    "assets", "cashEntries", "epf", "fixedDeposits", "futuresAccounts", "monthlySnapshots", "openingPositions", "ppfAccounts",
    "ppfLedgerEntries", "preferences", "quoteCache", "savingsGoals", "trades",
  ]);
  const today = formatLocalCalendarDate(now);
  const {
    assets, cashEntries, epf, fixedDeposits, futuresAccounts, monthlySnapshots, openingPositions, ppfAccounts, ppfLedgerEntries,
    quoteCache, savingsGoals, trades,
  } = snapshot;
  const hasFireGoal = savingsGoals.some(isFireGoal);
  // Monthly net new money from saved month-end performance, as Progress shows it.
  const monthlyAdditions = useMemo<MonthlyNetAddition[]>(() => (hasFireGoal
    ? calculateMonthlyProgressSummaries(monthlySnapshots).map(({ performance, snapshot: month }) => ({
        month: month.month,
        netExternalFlowInr: performance.netExternalFlow,
      }))
    : []), [hasFireGoal, monthlySnapshots]);
  const goals = useMemo<SavingsGoalView[]>(() => {
    if (savingsGoals.length === 0) return [];
    const sources = buildSavingsGoalValueSources(
      { assets, cashEntries, epf, fixedDeposits, futuresAccounts, openingPositions, ppfAccounts, ppfLedgerEntries, quoteCache, trades },
      now,
    );
    const overlapping = overlappingSavingsGoalIds(savingsGoals);
    return savingsGoals.map((goal): SavingsGoalView => isFireGoal(goal)
      ? {
          countsLockedMoney: countsLockedMoney(goal, sources),
          goal,
          kind: "fire",
          overlaps: overlapping.has(goal.id),
          projection: calculateFireGoalProjection(goal, sources, monthlyAdditions, today),
        }
      : { goal, kind: "amount", overlaps: overlapping.has(goal.id), progress: calculateSavingsGoalProgress(goal, sources, today) });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the calendar day (today), not the per-render Date.
  }, [assets, cashEntries, epf, fixedDeposits, futuresAccounts, monthlyAdditions, openingPositions, ppfAccounts, ppfLedgerEntries,
    quoteCache, savingsGoals, trades, today]);

  return {
    displayMode: snapshot.preferences.displayMode,
    goals,
    maskWealthValues: snapshot.preferences.maskWealthValues,
  };
}
