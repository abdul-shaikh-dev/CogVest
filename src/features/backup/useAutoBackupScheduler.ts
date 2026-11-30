import { useEffect } from "react";
import { AppState, type AppStateStatus } from "react-native";
import type { StoreApi } from "zustand/vanilla";

import { autoBackupChangeDelayMs } from "@/src/domain/autoBackup";
import type { AutoBackupStoreState } from "@/src/services/backup/autoBackup";
import { recordBackgroundFailure } from "@/src/services/errorLog";
import type { PortfolioStoreState } from "@/src/store";

type AppStateSource = {
  addEventListener: (type: "change", listener: (state: AppStateStatus) => void) => { remove: () => void };
};

/**
 * Starts automatic backups (#899) while the app runs: once at launch, when
 * the app goes to the background, and a short while after records change.
 * Each start only writes when a backup is due, so quote refreshes and other
 * non-record changes cost a fingerprint check and nothing else.
 *
 * The change timer is not reset by later changes: a stream of quote updates
 * can't postpone a backup forever.
 */
export function startAutoBackupScheduler({
  appState = AppState,
  autoBackupStore,
  delayMs = autoBackupChangeDelayMs,
  portfolioStore,
}: {
  appState?: AppStateSource;
  autoBackupStore: StoreApi<AutoBackupStoreState>;
  delayMs?: number;
  portfolioStore: StoreApi<PortfolioStoreState>;
}) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = () => {
    // Expected failures are saved on the backup record; a throw here is unexpected (#903).
    void autoBackupStore.getState().runIfDue().catch((error: unknown) => recordBackgroundFailure("Automatic backup", error));
  };
  run();
  const unsubscribe = portfolioStore.subscribe(() => {
    if (timer !== undefined || !autoBackupStore.getState().settings) return;
    timer = setTimeout(() => {
      timer = undefined;
      run();
    }, delayMs);
  });
  const subscription = appState.addEventListener("change", (state) => {
    if (state === "background") run();
  });
  return () => {
    if (timer !== undefined) clearTimeout(timer);
    unsubscribe();
    subscription.remove();
  };
}

export function useAutoBackupScheduler({
  enabled,
  getAutoBackupStore,
  portfolioStore,
}: {
  enabled: boolean;
  getAutoBackupStore: () => StoreApi<AutoBackupStoreState>;
  portfolioStore: StoreApi<PortfolioStoreState>;
}) {
  useEffect(() => {
    if (!enabled) return undefined;
    return startAutoBackupScheduler({ autoBackupStore: getAutoBackupStore(), portfolioStore });
  }, [enabled, getAutoBackupStore, portfolioStore]);
}
