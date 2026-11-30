export const holdingsChangeBases = ["overall", "today"] as const;
export type HoldingsChangeBasis = (typeof holdingsChangeBases)[number];

export type ChartRange = "1D" | "1W" | "1M" | "3M" | "6M" | "1Y" | "ALL";

export type DisplayMode = "minimal" | "standard";
export type AppearancePreference = "system" | "light" | "dark";

/** Target share of each Dashboard allocation class, in percent; together 100 (#764). */
export type AllocationTargets = { equity: number; debt: number; crypto: number; cash: number };

/** New-regime slab rates, in percent (#926). */
export const slabRates = [0, 5, 10, 15, 20, 25, 30] as const;
export type SlabRate = (typeof slabRates)[number];

export type Preferences = {
  /** Optional target mix; absent until the user sets one (#764). */
  allocationTargets?: AllocationTargets;
  appearance?: AppearancePreference;
  /**
   * Blocks screenshots, screen recording and the recents preview (Android
   * FLAG_SECURE). Off unless the user turns it on (#660).
   */
  blockScreenCapture?: boolean;
  /**
   * The user's income-tax slab rate, used only to estimate tax on capital
   * gains taxed at the slab rate (#926). Absent until chosen; no income is stored.
   */
  capitalGainsSlabRate?: SlabRate;
  defaultChartRange: ChartRange;
  displayMode: DisplayMode;
  hasCompletedOnboarding: boolean;
  /**
   * What the Holdings list's P&L column shows: the gain since purchase, or
   * the change for the latest trading day (#901). Absent means "overall".
   */
  holdingsChangeBasis?: HoldingsChangeBasis;
  maskWealthValues: boolean;
  nudgeVersions?: Partial<Record<"metadata" | "minimal" | "insights", number>>;
  /**
   * Lets the home-screen widget show the portfolio value (#786). Off unless
   * the user turns it on; masking and App lock still hide it.
   */
  showWidgetValue?: boolean;
};
