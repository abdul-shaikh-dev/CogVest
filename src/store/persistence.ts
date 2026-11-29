import { emptyEpfState, validateEpfState } from "@/src/domain/epf/persistence";
import { validateEpfLegacyLinks } from "@/src/domain/epf/legacyLinks";
import {
  migrateInvestingCashEntry,
  migrateInvestingSnapshot,
} from "@/src/domain/investingCashMigration";
import { validateFuturesCashLinks } from "@/src/domain/futuresCashFunding";
import { validateDistributionGraph } from "@/src/domain/distributions";
import { validatePpfCashLinks } from "@/src/domain/ppfCashLinks";
import { getRecordValidationReference } from "@/src/domain/recordValidationReference";
import { normalizeAssetMetadata } from "@/src/domain/assets";
import {
  addTradeFlowsToSavedPerformanceBases,
  refreshFuturesCashSnapshotHistory,
} from "@/src/domain/calculations";
import type { JsonStorage, JsonValue } from "@/src/services/storage";
import type {
  Asset,
  CashEntry,
  CashEntryPurpose,
  HistoricalQuoteCache,
  OpeningPosition,
  Preferences,
  QuoteCache,
} from "@/src/types";

import {
  isLoadablePortfolio,
  parsePersistedHistoricalQuoteCache,
  parsePersistedPortfolio,
  parsePersistedPreferences,
  parsePersistedQuoteCache,
  type PersistedPortfolioSnapshot,
} from "@/src/domain/persistedSchemas/persistedPortfolioSchema";
import {
  assetGraphJournalStorageKey,
  historicalQuoteCacheStorageKey,
  portfolioSchemaVersion,
  portfolioStorageKey,
  type PortfolioStoreState,
  preferencesRecordVersion,
  preferencesStorageKey,
  quoteCacheStorageKey,
  type RawPortfolioSnapshot,
  type StorageRecoveryCopy,
  type StorageRecoveryIncident,
  storageRecoveryKeyPrefix,
  type StorageRecoveryReason,
} from "./storeTypes";
import { validateSplitInventory } from "./tradeRules";

export function createDefaultPreferences(): Preferences {
  return {
    appearance: "system",
    defaultChartRange: "1M",
    displayMode: "standard",
    hasCompletedOnboarding: false,
    maskWealthValues: false,
  };
}

export function createEmptyPortfolioSnapshot(): RawPortfolioSnapshot {
  return {
    epf: emptyEpfState(),
    assets: [],
    cashEntries: [],
    distributionCoverage: [],
    distributions: [],
    futuresAccounts: [],
    measurementBasis: null,
    monthlySnapshots: [],
    openingPositions: [],
    fixedDeposits: [],
    ppfAccounts: [],
    ppfLedgerEntries: [],
    preferences: createDefaultPreferences(),
    savingsGoals: [],
    schemaVersion: portfolioSchemaVersion,
    sipTemplates: [],
    trades: [],
  };
}

export type StoredCashEntry = Omit<CashEntry, "purpose"> & {
  purpose?: CashEntryPurpose;
};

export type StoredOpeningPosition = OpeningPosition & {
  currentPrice?: number;
};

export type StoredPortfolioSnapshot = Partial<
  Omit<
    RawPortfolioSnapshot,
    "cashEntries" | "openingPositions" | "schemaVersion"
  >
> & {
  cashEntries?: StoredCashEntry[];
  openingPositions?: StoredOpeningPosition[];
  schemaVersion?: number;
};

export const normalizeCashEntry = migrateInvestingCashEntry;
export const normalizeMonthlySnapshot = migrateInvestingSnapshot;

export function migrateOpeningPosition(
  position: StoredOpeningPosition,
  assets: Asset[],
): OpeningPosition {
  const { currentPrice, ...current } = position;

  if (current.manualValuation || currentPrice === undefined) {
    return current;
  }

  const asset = assets.find((item) => item.id === position.assetId);

  return {
    ...current,
    manualValuation: {
      asOf: null,
      currency: asset?.currency ?? "INR",
      price: currentPrice,
      provenance: "legacy",
      source: "manual",
    },
  };
}

export type PersistedReadResult<T> = {
  data: T;
  incident?: StorageRecoveryIncident;
};

function contentHash(text: string) {
  const fnv1a = (seed: number) => {
    let hash = seed >>> 0;
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return hash.toString(16).padStart(8, "0");
  };
  return `${fnv1a(0x811c9dc5)}${fnv1a(0x050c5d1f)}`;
}

/**
 * Keeps a copy of unreadable data before anything replaces it. Each distinct
 * value gets its own key, so a second incident never overwrites the first
 * (#654); the same value found again on a later start reuses its copy and
 * keeps the time it was first found.
 */
export function quarantineRawValue(
  storage: JsonStorage,
  sourceKey: string,
  displayName: string,
  rawValue: string,
  reason: StorageRecoveryReason,
  now: () => Date,
): StorageRecoveryIncident {
  const recoveryKey = `${storageRecoveryKeyPrefix}:${sourceKey}:${contentHash(rawValue)}`;
  const metadataKey = `${recoveryKey}:metadata`;
  let detectedAt = now().toISOString();
  let preserved = false;

  try {
    const existing = storage.getItem<{ detectedAt?: JsonValue }>(metadataKey);
    if (storage.getRawItem(recoveryKey) === rawValue && typeof existing?.detectedAt === "string") {
      detectedAt = existing.detectedAt;
    } else {
      storage.setRawItem(recoveryKey, rawValue);
      storage.setItem(metadataKey, {
        detectedAt,
        reason,
        sourceKey,
      });
    }
    preserved = true;
  } catch {
    // Recovery remains blocking when the storage device cannot preserve a copy.
  }

  return {
    detectedAt,
    displayName,
    metadataKey,
    preserved,
    reason,
    recoveryKey,
    sourceKey,
  };
}

/**
 * Copies saved before #654, one per source under a fixed key, which nothing
 * else reads. They are offered for export and never deleted automatically.
 */
export function readLegacyRecoveryCopies(storage: JsonStorage): StorageRecoveryCopy[] {
  const sources: Array<[string, string]> = [
    [portfolioStorageKey, "Portfolio records"],
    [quoteCacheStorageKey, "Current quote cache"],
    [historicalQuoteCacheStorageKey, "Historical quote cache"],
    [assetGraphJournalStorageKey, "Interrupted asset change"],
  ];
  return sources.flatMap(([sourceKey, displayName]) => {
    const recoveryKey = `${storageRecoveryKeyPrefix}:${sourceKey}`;
    const metadataKey = `${recoveryKey}:metadata`;
    try {
      const rawValue = storage.getRawItem(recoveryKey);
      if (rawValue === null) return [];
      let metadata: { detectedAt?: JsonValue; reason?: JsonValue } | null = null;
      try {
        metadata = storage.getItem<{ detectedAt?: JsonValue; reason?: JsonValue }>(metadataKey);
      } catch {
        // A copy without readable metadata is still worth exporting.
      }
      const reason = metadata?.reason;
      return [{
        incident: {
          detectedAt: typeof metadata?.detectedAt === "string" ? metadata.detectedAt : "",
          displayName,
          metadataKey,
          preserved: true,
          reason: reason === "invalid-json" || reason === "invalid-shape" ? reason : "migration-failed",
          recoveryKey,
          sourceKey,
        },
        legacy: true as const,
        rawValue,
      }];
    } catch {
      return [];
    }
  });
}

export function migratePortfolioSnapshot(
  parsedSnapshot: PersistedPortfolioSnapshot,
): RawPortfolioSnapshot {
  const stored = parsedSnapshot as StoredPortfolioSnapshot &
    PersistedPortfolioSnapshot;
  const assets = (stored.assets ?? []).map(normalizeAssetMetadata);
  validateSplitInventory({ assets, openingPositions: stored.openingPositions ?? [], trades: stored.trades ?? [] });
  validateFuturesCashLinks((stored.cashEntries ?? []).map(normalizeCashEntry), stored.futuresAccounts ?? []);

  const migrated: RawPortfolioSnapshot = {
    assets,
    epf: stored.epf ?? emptyEpfState(),
    cashEntries: (stored.cashEntries ?? []).map(normalizeCashEntry),
    // V17 adds payouts; older portfolios start with none and no coverage (D12).
    distributionCoverage: stored.distributionCoverage ?? [],
    distributions: stored.distributions ?? [],
    futuresAccounts: stored.futuresAccounts ?? [],
    // V18 adds the measurement basis; older portfolios start without one (D12).
    measurementBasis: stored.measurementBasis ?? null,
    monthlySnapshots: (stored.monthlySnapshots ?? []).map(
      normalizeMonthlySnapshot,
    ),
    openingPositions: (stored.openingPositions ?? []).map((position) =>
      migrateOpeningPosition(position, assets),
    ),
    ppfAccounts: stored.ppfAccounts ?? [],
    ppfLedgerEntries: stored.ppfLedgerEntries ?? [],
    preferences: {
      ...createDefaultPreferences(),
      ...stored.preferences,
      appearance: stored.preferences?.appearance ?? "dark",
    },
    // V20 adds savings goals; older portfolios start with none (#767).
    savingsGoals: stored.savingsGoals ?? [],
    schemaVersion: portfolioSchemaVersion,
    // V21 adds SIP templates; older portfolios start with none (#766).
    sipTemplates: stored.sipTemplates ?? [],
    // V22 adds fixed deposits; older portfolios start with none (#763).
    fixedDeposits: stored.fixedDeposits ?? [],
    // Migration preserves stored financial values exactly; normalization applies
    // only at write boundaries for new or corrected records.
    trades: stored.trades ?? [],
  };
  // V19 adds trades without a Cash entry to saved monthly bases, once (#647).
  return parsedSnapshot.schemaVersion < 19
    ? { ...migrated, monthlySnapshots: addTradeFlowsToSavedPerformanceBases(migrated) }
    : migrated;
}

export function readPortfolioSnapshot(
  storage: JsonStorage,
  now: () => Date,
  migrate: (stored: PersistedPortfolioSnapshot) => RawPortfolioSnapshot,
): PersistedReadResult<RawPortfolioSnapshot> {
  const rawValue = storage.getRawItem(portfolioStorageKey);

  if (rawValue === null) {
    return { data: createEmptyPortfolioSnapshot() };
  }

  const parsed = parsePersistedPortfolio(rawValue);

  if (!parsed.success) {
    return {
      data: createEmptyPortfolioSnapshot(),
      incident: quarantineRawValue(
        storage,
        portfolioStorageKey,
        "Portfolio records",
        rawValue,
        parsed.reason,
        now,
      ),
    };
  }

  try {
    const migrated = migrate(parsed.data);
    const monthlySnapshots = refreshFuturesCashSnapshotHistory(migrated);
    const data = { ...migrated, monthlySnapshots };
    if (parsed.data.schemaVersion !== portfolioSchemaVersion || monthlySnapshots !== migrated.monthlySnapshots) {
      // One atomic record replacement; a failed write retains the original for recovery.
      storage.setItem(portfolioStorageKey, data as JsonValue);
    }
    return { data };
  } catch {
    return {
      data: createEmptyPortfolioSnapshot(),
      incident: quarantineRawValue(
        storage,
        portfolioStorageKey,
        "Portfolio records",
        rawValue,
        "migration-failed",
        now,
      ),
    };
  }

}

/**
 * Reads the separately saved preferences (#665). Undefined when none are
 * saved yet, so the copy in the portfolio record applies: that is how a
 * portfolio from an earlier version migrates. An unreadable record is
 * quarantined like any other.
 */
export function readPreferences(
  storage: JsonStorage,
  now: () => Date,
): PersistedReadResult<Preferences | undefined> {
  const rawValue = storage.getRawItem(preferencesStorageKey);
  if (rawValue === null) return { data: undefined };

  const parsed = parsePersistedPreferences(rawValue);
  return parsed.success
    ? { data: { ...createDefaultPreferences(), ...parsed.data.preferences } }
    : {
        data: undefined,
        incident: quarantineRawValue(
          storage,
          preferencesStorageKey,
          "Display preferences",
          rawValue,
          parsed.reason,
          now,
        ),
      };
}

/** Saves only the preferences, not the portfolio records (#665). */
export function persistPreferences(storage: JsonStorage, preferences: Preferences) {
  storage.setItem(preferencesStorageKey, {
    preferences,
    version: preferencesRecordVersion,
  } as JsonValue);
}

export function readQuoteCache(
  storage: JsonStorage,
  now: () => Date,
): PersistedReadResult<QuoteCache> {
  const rawValue = storage.getRawItem(quoteCacheStorageKey);

  if (rawValue === null) {
    return { data: {} };
  }

  const parsed = parsePersistedQuoteCache(rawValue);

  return parsed.success
    ? { data: parsed.data }
    : {
        data: {},
        incident: quarantineRawValue(
          storage,
          quoteCacheStorageKey,
          "Current quote cache",
          rawValue,
          parsed.reason,
          now,
        ),
      };
}

export function readHistoricalQuoteCache(
  storage: JsonStorage,
  now: () => Date,
): PersistedReadResult<HistoricalQuoteCache> {
  const rawValue = storage.getRawItem(historicalQuoteCacheStorageKey);

  if (rawValue === null) {
    return { data: {} };
  }

  const parsed = parsePersistedHistoricalQuoteCache(rawValue);

  return parsed.success
    ? { data: parsed.data }
    : {
        data: {},
        incident: quarantineRawValue(
          storage,
          historicalQuoteCacheStorageKey,
          "Historical quote cache",
          rawValue,
          parsed.reason,
          now,
        ),
      };
}

export function selectRawSnapshot(
  state: PortfolioStoreState,
): RawPortfolioSnapshot {
  return {
    epf: state.epf,
    assets: state.assets,
    cashEntries: state.cashEntries,
    distributionCoverage: state.distributionCoverage,
    distributions: state.distributions,
    futuresAccounts: state.futuresAccounts,
    measurementBasis: state.measurementBasis,
    monthlySnapshots: state.monthlySnapshots,
    openingPositions: state.openingPositions,
    fixedDeposits: state.fixedDeposits,
    ppfAccounts: state.ppfAccounts,
    ppfLedgerEntries: state.ppfLedgerEntries,
    preferences: state.preferences,
    savingsGoals: state.savingsGoals,
    schemaVersion: portfolioSchemaVersion,
    sipTemplates: state.sipTemplates,
    trades: state.trades,
  };
}

export function persistPortfolio(
  storage: JsonStorage,
  state: PortfolioStoreState,
) {
  validateSplitInventory(state);
  validateDistributionGraph(state);
  validatePpfCashLinks(state.ppfLedgerEntries, state.cashEntries);
  assertLoadablePortfolio(selectRawSnapshot(state));
  storage.setItem(portfolioStorageKey, selectRawSnapshot(state) as JsonValue);
}

export function persistPortfolioTransition(
  storage: JsonStorage,
  state: PortfolioStoreState,
  transition: Partial<RawPortfolioSnapshot>,
) {
  validateSplitInventory({ ...state, ...transition });
  // Already-saved EPF records must not block an unrelated save when the
  // clock moves back (#646). New EPF events are checked against the real
  // date by the EPF command planner before they reach this point.
  validateEpfState(
    transition.epf ?? state.epf,
    transition.cashEntries ?? state.cashEntries,
    getRecordValidationReference({ epf: state.epf }).today,
  );
  validateEpfLegacyLinks((transition.epf ?? state.epf).accounts, transition.assets ?? state.assets);
  validateFuturesCashLinks(transition.cashEntries ?? state.cashEntries, transition.futuresAccounts ?? state.futuresAccounts);
  validateDistributionGraph({ ...selectRawSnapshot(state), ...transition });
  validatePpfCashLinks(transition.ppfLedgerEntries ?? state.ppfLedgerEntries, transition.cashEntries ?? state.cashEntries);
  const next = {
    ...selectRawSnapshot(state),
    ...transition,
    schemaVersion: portfolioSchemaVersion,
  };
  assertLoadablePortfolio(next);
  storage.setItem(portfolioStorageKey, next as JsonValue);
}


export function withoutAssetQuotes<T extends QuoteCache | HistoricalQuoteCache>(
  cache: T,
  assetId: string,
): T {
  return Object.fromEntries(
    Object.entries(cache).filter(([, quote]) => quote.assetId !== assetId),
  ) as T;
}

export function restoreRawStorageValue(
  storage: JsonStorage,
  key: string,
  rawValue: string | null,
) {
  if (rawValue === null) storage.removeItem(key);
  else storage.setRawItem(key, rawValue);
}

export type AssetGraphJournal = {
  historical: string | null;
  portfolio: string | null;
  quotes: string | null;
};

export type AssetGraphJournalParseResult =
  | { journal: AssetGraphJournal }
  | { reason: "invalid-json" | "invalid-shape" };

export function parseAssetGraphJournal(
  rawValue: string,
): AssetGraphJournalParseResult {
  let value: JsonValue;

  try {
    value = JSON.parse(rawValue) as JsonValue;
  } catch {
    return { reason: "invalid-json" as const };
  }

  if (!value || Array.isArray(value) || typeof value !== "object") {
    return { reason: "invalid-shape" as const };
  }

  const candidate = value as Record<string, JsonValue>;
  const validRaw = (raw: JsonValue | undefined) =>
    raw === null || typeof raw === "string";

  return validRaw(candidate.historical) &&
    validRaw(candidate.portfolio) &&
    validRaw(candidate.quotes)
    ? { journal: candidate as AssetGraphJournal }
    : { reason: "invalid-shape" as const };
}

export function restoreAssetGraphJournal(
  storage: JsonStorage,
  journal: AssetGraphJournal,
) {
  restoreRawStorageValue(storage, quoteCacheStorageKey, journal.quotes);
  restoreRawStorageValue(
    storage,
    historicalQuoteCacheStorageKey,
    journal.historical,
  );
  restoreRawStorageValue(storage, portfolioStorageKey, journal.portfolio);
}

export function recoverPendingAssetGraphTransition(
  storage: JsonStorage,
  now: () => Date,
): StorageRecoveryIncident | undefined {
  const rawValue = storage.getRawItem(assetGraphJournalStorageKey);
  if (rawValue === null) return undefined;

  const parsed = parseAssetGraphJournal(rawValue);
  if ("reason" in parsed) {
    // Nothing can be restored from it. Once its copy is kept, a reset may
    // discard it and keep the saved data as it is (#654).
    return quarantineRawValue(
      storage,
      assetGraphJournalStorageKey,
      "Interrupted asset change",
      rawValue,
      parsed.reason,
      now,
    );
  }

  try {
    restoreAssetGraphJournal(storage, parsed.journal);
    storage.removeItem(assetGraphJournalStorageKey);
    return undefined;
  } catch {
    return {
      ...quarantineRawValue(
        storage,
        assetGraphJournalStorageKey,
        "Interrupted asset change",
        rawValue,
        "migration-failed",
        now,
      ),
      preserved: false,
    };
  }
}

export function persistAssetGraphTransition({
  historicalQuoteCache,
  portfolio,
  quoteCache,
  storage,
}: {
  historicalQuoteCache: HistoricalQuoteCache;
  portfolio: RawPortfolioSnapshot;
  quoteCache: QuoteCache;
  storage: JsonStorage;
}) {
  validateSplitInventory(portfolio);
  // Payout and PPF Cash links must stay valid; fail before any write rather than store a graph that would be quarantined.
  validateDistributionGraph(portfolio);
  validatePpfCashLinks(portfolio.ppfLedgerEntries, portfolio.cashEntries);
  assertLoadablePortfolio(portfolio);
  const previous = {
    historical: storage.getRawItem(historicalQuoteCacheStorageKey),
    portfolio: storage.getRawItem(portfolioStorageKey),
    quotes: storage.getRawItem(quoteCacheStorageKey),
  };

  storage.setItem(assetGraphJournalStorageKey, previous as JsonValue);

  try {
    persistQuoteCache(storage, quoteCache);
    persistHistoricalQuoteCache(storage, historicalQuoteCache);
    storage.setItem(portfolioStorageKey, portfolio as JsonValue);
    storage.removeItem(assetGraphJournalStorageKey);
  } catch (error) {
    try {
      restoreAssetGraphJournal(storage, previous);
      storage.removeItem(assetGraphJournalStorageKey);
    } catch {
      // The journal remains and is replayed at the next start. A later write in
      // this session would be undone by that replay, so the store stops here (#654).
      throw new AssetGraphJournalPendingError(error);
    }
    throw error;
  }
}

/** A change that would leave records the app could not reopen; nothing was saved (#712). */
export class UnloadablePortfolioError extends Error {
  constructor() {
    super("This change would leave records CogVest could not reopen, so nothing was saved. Your portfolio is unchanged.");
    this.name = "UnloadablePortfolioError";
  }
}

function assertLoadablePortfolio(snapshot: Omit<RawPortfolioSnapshot, "schemaVersion">) {
  if (!isLoadablePortfolio({ ...snapshot, schemaVersion: portfolioSchemaVersion })) {
    throw new UnloadablePortfolioError();
  }
}

/** A failed asset change whose rollback also failed: its journal is still pending. */
export class AssetGraphJournalPendingError extends Error {
  constructor(cause: unknown) {
    super("CogVest could not finish or undo the last change. Free device storage, then restart CogVest.", { cause });
    this.name = "AssetGraphJournalPendingError";
  }
}

export function pendingAssetGraphIncident(now: () => Date): StorageRecoveryIncident {
  return {
    detectedAt: now().toISOString(),
    displayName: "Interrupted asset change - restart CogVest after freeing device storage",
    metadataKey: assetGraphJournalStorageKey,
    preserved: false,
    reason: "migration-failed",
    recoveryKey: assetGraphJournalStorageKey,
    sourceKey: assetGraphJournalStorageKey,
  };
}


export function persistQuoteCache(storage: JsonStorage, quoteCache: QuoteCache) {
  storage.setItem(quoteCacheStorageKey, quoteCache as JsonValue);
}

export function persistHistoricalQuoteCache(
  storage: JsonStorage,
  historicalQuoteCache: HistoricalQuoteCache,
) {
  storage.setItem(
    historicalQuoteCacheStorageKey,
    historicalQuoteCache as JsonValue,
  );
}

