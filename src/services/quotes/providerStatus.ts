import {
  applyQuoteProviderOutcomes,
  parseQuoteProviderStatus,
  type QuoteProviderStatus,
} from "@/src/domain/quoteProviderStatus";
import { createMmkvJsonStorage, type JsonStorage, type JsonValue } from "@/src/services/storage";

import type { QuoteRefreshResult } from "./types";

/** Price source status (#906): its own key, outside the portfolio records and backups. */
export const quoteProviderStatusStorageKey = "cogvest:v3:quote-provider-status";

export type QuoteProviderStatusStore = {
  /** The same object until the status changes, for useSyncExternalStore. */
  read: () => QuoteProviderStatus;
  /** Saves a refresh's outcomes. Never throws: a status write must not fail a refresh. */
  record: (providers: QuoteRefreshResult["providers"], at: string) => void;
  subscribe: (listener: () => void) => () => void;
};

export function createQuoteProviderStatusStore(storage?: JsonStorage): QuoteProviderStatusStore {
  let active = storage;
  if (!active) {
    try { active = createMmkvJsonStorage(); } catch { active = undefined; }
  }
  const listeners = new Set<() => void>();
  let snapshot: QuoteProviderStatus | undefined;
  const read = () => {
    if (snapshot) return snapshot;
    try {
      snapshot = active ? parseQuoteProviderStatus(active.getItem(quoteProviderStatusStorageKey)) : {};
    } catch {
      snapshot = {};
    }
    return snapshot;
  };
  return {
    read,
    record: (providers, at) => {
      if (!active || !providers || Object.keys(providers).length === 0) return;
      try {
        const next = applyQuoteProviderOutcomes(read(), providers, at);
        active.setItem(quoteProviderStatusStorageKey, next as unknown as JsonValue);
        snapshot = next;
        listeners.forEach((listener) => {
          try { listener(); } catch { /* One broken listener must not stop the others. */ }
        });
      } catch { /* A full or failing store leaves the last status in place. */ }
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

let shared: QuoteProviderStatusStore | undefined;

export function getQuoteProviderStatusStore() {
  shared ??= createQuoteProviderStatusStore();
  return shared;
}

export function resetQuoteProviderStatusStoreForTests(store?: QuoteProviderStatusStore) {
  shared = store;
}
