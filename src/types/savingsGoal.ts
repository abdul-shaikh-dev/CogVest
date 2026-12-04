type SavingsGoalBase = {
  id: string;
  name: string;
  /**
   * The user's own yearly return assumption, in percent (for example 8 for
   * 8%). Projections using it are estimates.
   */
  assumedAnnualReturnPct: number;
  scope: SavingsGoalScope;
  createdAt: string;
  updatedAt: string;
};

/**
 * A savings goal (#767): a target amount in INR by a date, measured against
 * the whole portfolio or chosen holdings and accounts. A declaration only: it
 * never changes holdings, Cash or snapshots.
 */
export type AmountSavingsGoal = SavingsGoalBase & {
  targetAmountInr: number;
  /** YYYY-MM-DD. */
  targetDate: string;
};

/**
 * The user's own FIRE assumptions (#916), in today's rupees and percent. The
 * FI number (payout / withdrawal rate) is derived, never stored.
 */
export type FireGoalSettings = {
  yearlyPayoutInr: number;
  withdrawalRatePct: number;
  inflationPct: number;
};

/**
 * A financial-independence goal (#916): when the chosen investments can pay a
 * yearly amount for good. V23 and later. The target date is optional.
 */
export type FireSavingsGoal = SavingsGoalBase & {
  fire: FireGoalSettings;
  /** YYYY-MM-DD; when set, the monthly amount and Coast FI use it. */
  targetDate?: string;
};

export type SavingsGoal = AmountSavingsGoal | FireSavingsGoal;

/** A FIRE goal is one with a `fire` block; every other goal is an amount goal. */
export function isFireGoal(goal: SavingsGoal): goal is FireSavingsGoal {
  return "fire" in goal && goal.fire !== undefined;
}

export type SavingsGoalScope =
  | { kind: "portfolio" }
  | {
      kind: "selected";
      /** Holdings by asset id. */
      assetIds: string[];
      includeCash: boolean;
      ppfAccountIds: string[];
      epfAccountIds: string[];
      /** Fixed deposits (#763). Absent on goals saved before deposits could be chosen. */
      fixedDepositIds?: string[];
    };
