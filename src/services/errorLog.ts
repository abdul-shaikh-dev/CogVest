import Constants from "expo-constants";

import {
  appendErrorLogEntry, collectSensitiveStrings, createErrorLogEntry, emptyErrorLog, parseErrorLog,
  type ErrorLogEntry, type ErrorLogKind,
} from "@/src/domain/errorLog";
import { createMmkvJsonStorage, type JsonStorage } from "@/src/services/storage";

/**
 * Where the on-phone error log lives (#903): its own key, outside the
 * portfolio records and backups. Writing an entry never throws, so a failing
 * log can't make an error worse, and a damaged log reads as empty.
 */
export const errorLogStorageKey = "cogvest:v3:error-log";

export type ErrorLogRecordInput = {
  error: unknown;
  fatal?: boolean;
  job?: string;
  kind: ErrorLogKind;
};

export type ErrorLogStore = {
  read: () => ErrorLogEntry[];
  /** Saves a redacted entry and returns it, or null when nothing could be saved. */
  record: (input: ErrorLogRecordInput) => ErrorLogEntry | null;
  clear: () => void;
  subscribe: (listener: () => void) => () => void;
};

export function createErrorLogStore({
  appVersion = Constants.expoConfig?.version ?? "unknown",
  currentScreen = () => null,
  newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
  now = () => new Date(),
  sensitiveSource = () => [],
  storage,
}: {
  appVersion?: string;
  currentScreen?: () => string | null;
  newId?: () => string;
  now?: () => Date;
  /** The user's records, whose strings are removed from every entry. */
  sensitiveSource?: () => unknown;
  storage?: JsonStorage;
} = {}): ErrorLogStore {
  let active = storage;
  if (!active) {
    try { active = createMmkvJsonStorage(); } catch { active = undefined; }
  }
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => {
    try { listener(); } catch { /* A broken listener must not stop the others. */ }
  });
  const read = () => {
    if (!active) return [];
    try {
      return (parseErrorLog(active.getItem(errorLogStorageKey)) ?? emptyErrorLog()).entries;
    } catch {
      return [];
    }
  };

  return {
    read,
    record: ({ error, fatal = false, job, kind }) => {
      try {
        let sensitive: string[] | null;
        try { sensitive = collectSensitiveStrings(sensitiveSource()); } catch { sensitive = null; }
        let screen: string | null;
        try { screen = currentScreen(); } catch { screen = null; }
        const entry = createErrorLogEntry({
          appVersion, at: now().toISOString(), error, fatal, id: newId(), job, kind, screen, sensitive: sensitive ?? [],
        });
        // Without the records to redact against, the message could hold data, so it is left out.
        const safe = sensitive === null ? { ...entry, message: "Message withheld: the records couldn't be read to remove personal data." } : entry;
        if (!active) return null;
        active.setItem(errorLogStorageKey, appendErrorLogEntry({ version: 1, entries: read() }, safe));
        notify();
        return safe;
      } catch {
        return null;
      }
    },
    clear: () => {
      try { active?.removeItem(errorLogStorageKey); } catch { /* Shown as before; the user can try again. */ }
      notify();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

let currentPath: string | null = null;

/** The root layout reports the screen on each navigation, for the next entry. */
export function setErrorLogScreen(path: string | null) {
  currentPath = path;
}

let instance: ErrorLogStore | undefined;

export function getErrorLog(): ErrorLogStore {
  if (!instance) {
    instance = createErrorLogStore({
      currentScreen: () => currentPath,
      sensitiveSource: () => {
        // Required lazily: the store module is heavy and this runs only when an error is saved.
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { getPortfolioStore } = require("@/src/store") as typeof import("@/src/store");
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { getAutoBackupStore } = require("@/src/services/backup/autoBackupRuntime") as typeof import("@/src/services/backup/autoBackupRuntime");
        // The backup folder's name is the user's own, too.
        return [getPortfolioStore().getState(), getAutoBackupStore().getState().settings];
      },
    });
  }
  return instance;
}

/** Records a background job's unexpected failure, such as a quote refresh that threw. */
export function recordBackgroundFailure(job: string, error: unknown, log: ErrorLogStore = getErrorLog()) {
  log.record({ error, job, kind: "background" });
}

type GlobalErrorHandler = (error: unknown, isFatal?: boolean) => void;
type ErrorUtilsLike = { getGlobalHandler?: () => GlobalErrorHandler | undefined; setGlobalHandler?: (handler: GlobalErrorHandler) => void };
type HermesLike = {
  enablePromiseRejectionTracker?: (options: {
    allRejections: boolean;
    onHandled?: (id: number) => void;
    onUnhandled?: (id: number, rejection: unknown) => void;
  }) => void;
};

let installed = false;

/**
 * Saves uncaught errors and, in release builds, unhandled promise rejections.
 * React Native's own handling still runs afterwards. Debug builds keep React
 * Native's rejection warnings, so only uncaught errors are saved there.
 */
export function installErrorCapture({
  errorUtils = (globalThis as { ErrorUtils?: ErrorUtilsLike }).ErrorUtils,
  hermes = (globalThis as { HermesInternal?: HermesLike }).HermesInternal,
  isDev = typeof __DEV__ !== "undefined" && __DEV__,
  log = getErrorLog(),
}: { errorUtils?: ErrorUtilsLike; hermes?: HermesLike; isDev?: boolean; log?: ErrorLogStore } = {}) {
  if (installed) return;
  installed = true;
  const previous = errorUtils?.getGlobalHandler?.();
  errorUtils?.setGlobalHandler?.((error, isFatal) => {
    log.record({ error, fatal: isFatal === true, kind: "crash" });
    previous?.(error, isFatal);
  });
  if (!isDev) {
    hermes?.enablePromiseRejectionTracker?.({
      allRejections: true,
      onHandled: () => undefined,
      onUnhandled: (_id, rejection) => {
        log.record({ error: rejection, kind: "promise" });
      },
    });
  }
}

/** Tests only: lets a test install capture again with its own fakes. */
export function resetErrorCaptureForTests() {
  installed = false;
}
