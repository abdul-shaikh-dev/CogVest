import type { EpfState } from "@/src/domain/epf/persistence";
import type { UsdmFuturesAccount } from "@/src/domain/usdmFutures";
import type {
  Asset,
  CashEntry,
  Distribution,
  DistributionCoverage,
  MeasurementBasis,
  MonthlySnapshot,
  OpeningPosition,
  FixedDeposit,
  PpfAccount,
  PpfLedgerEntry,
  Preferences,
  SavingsGoal,
  SipTemplate,
  Trade,
} from "@/src/types";

export const portfolioSchemaVersion = 22;

/** The raw saved portfolio records, shared by the store and backup (#666). */
export type RawPortfolioSnapshot = {
  epf: EpfState;
  assets: Asset[];
  cashEntries: CashEntry[];
  distributionCoverage: DistributionCoverage[];
  distributions: Distribution[];
  futuresAccounts: UsdmFuturesAccount[];
  /** Where whole-portfolio XIRR starts (D9); null until the user sets it. */
  measurementBasis: MeasurementBasis | null;
  monthlySnapshots: MonthlySnapshot[];
  openingPositions: OpeningPosition[];
  /** Cumulative fixed deposits (#763); V22 and later. */
  fixedDeposits: FixedDeposit[];
  ppfAccounts: PpfAccount[];
  ppfLedgerEntries: PpfLedgerEntry[];
  preferences: Preferences;
  /** Savings goals (#767); V20 and later. */
  savingsGoals: SavingsGoal[];
  schemaVersion: typeof portfolioSchemaVersion;
  /** Recurring purchase templates (#766); V21 and later. */
  sipTemplates: SipTemplate[];
  trades: Trade[];
};
