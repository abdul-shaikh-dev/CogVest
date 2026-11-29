import { useSyncExternalStore } from "react";
import { z } from "zod";
import { createStore, type StoreApi } from "zustand/vanilla";

import {
  autoBackupDefaultKeep,
  autoBackupDue,
  autoBackupFileName,
  autoBackupFilesToRemove,
  autoBackupKeepOptions,
  type AutoBackupFailureKind,
  type AutoBackupKeep,
  type AutoBackupState,
} from "@/src/domain/autoBackup";
import { portfolioFingerprint, portfolioRecordCount } from "@/src/domain/backupReminder";
import {
  decodeBase64Bytes,
  decryptBackupTextWithKey,
  deriveBackupKey,
  encodeBase64,
  encryptBackupTextWithDerivedKey,
  isUsableDerivedBackupKey,
  type DerivedBackupKey,
  type EncryptedBackupDeps,
} from "@/src/domain/encryptedBackup";
import { createPortfolioBackup } from "@/src/domain/portfolioBackup";
import type { RawPortfolioSnapshot } from "@/src/domain/portfolioSnapshot";
import type { PortfolioStoreState } from "@/src/store";
import type { JsonStorage } from "@/src/services/storage";
import { autoBackupStorageKey, backupRestoreJournalKey } from "@/src/services/storage/backupKeys";

/**
 * Automatic encrypted backups (#899). See `src/domain/autoBackup.ts` for the
 * rules. This service keeps the setting, the folder and the derived key on
 * this phone only: never in a backup file, never replaced by a restore. The
 * key sits in app storage beside the records it protects (user decision,
 * 30 November 2026); turning automatic backup off deletes it.
 */

export const autoBackupRecordVersion = 1;

const failureKinds = ["folder-access", "write-failed", "verify-failed", "key-damaged", "invalid-backup"] as const;

const recordSchema = z.object({
  version: z.literal(autoBackupRecordVersion),
  enabledAt: z.string().datetime(),
  keep: z.union(autoBackupKeepOptions.map((value) => z.literal(value)) as unknown as [
    z.ZodLiteral<AutoBackupKeep>, z.ZodLiteral<AutoBackupKeep>, ...z.ZodLiteral<AutoBackupKeep>[],
  ]),
  folderUri: z.string().min(1).max(2048),
  folderLabel: z.string().max(512),
  key: z.string().min(1).max(128),
  salt: z.string().min(1).max(64),
  iterations: z.number().int(),
  lastSuccessAt: z.string().datetime().optional(),
  lastFileName: z.string().max(128).optional(),
  fingerprintAtSuccess: z.string().min(1).max(32).optional(),
  lastFailure: z.object({ at: z.string().datetime(), kind: z.enum(failureKinds) }).strict().optional(),
}).strict();

type AutoBackupRecord = z.infer<typeof recordSchema>;

export type AutoBackupFolder = { uri: string; label: string };

type WritableFile = { write: (text: string) => Promise<void>; text: () => Promise<string>; delete: () => void };

export type AutoBackupDirectory = {
  /** False when the folder is gone or CogVest lost access to it. */
  exists: () => boolean;
  /** Names of the files directly in the folder. */
  list: () => string[];
  createFile: (name: string, mime: string) => WritableFile;
  deleteFile: (name: string) => void;
};

export type AutoBackupRuntime = {
  storage: JsonStorage;
  portfolioStore: StoreApi<PortfolioStoreState>;
  digest: (text: string) => Promise<string>;
  now: () => Date;
  appVersion: string;
  encryption?: EncryptedBackupDeps;
  pickFolder: () => Promise<AutoBackupFolder | undefined>;
  openFolder: (uri: string) => AutoBackupDirectory;
  /** Lets the backup reminder count an automatic backup (#759). */
  onBackedUp?: (portfolio: RawPortfolioSnapshot) => void;
};

export type AutoBackupView = {
  /** Undefined while automatic backup is off. */
  settings?: AutoBackupState & { folderLabel: string };
  running: boolean;
};

export type AutoBackupRunResult =
  | { kind: "saved"; fileName: string }
  | { kind: "skipped"; reason: "off" | "not-due" | "busy" | "recovery-pending" | "not-ready" }
  | { kind: "failed"; failure: AutoBackupFailureKind };

export type AutoBackupStoreState = AutoBackupView & {
  /** Asks Android for a folder. Returns undefined when cancelled. */
  chooseFolder: () => Promise<AutoBackupFolder | undefined>;
  /**
   * Turns automatic backup on: derives the key from the passphrase and writes
   * the first backup into the folder. Nothing is saved unless that works.
   */
  enable: (folder: AutoBackupFolder, passphrase: string) => Promise<{ ok: true; fileName: string } | { ok: false; message: string }>;
  /** Turns it off and deletes the key. Files already written stay. */
  disable: () => void;
  /** Moves backups to another folder, writing one there first. */
  changeFolder: (folder: AutoBackupFolder) => Promise<AutoBackupRunResult>;
  /** Writes a backup now, due or not. */
  runNow: () => Promise<AutoBackupRunResult>;
  /** Writes a backup only when one is due. */
  runIfDue: () => Promise<AutoBackupRunResult>;
  setKeep: (keep: AutoBackupKeep) => void;
};

function toView(record: AutoBackupRecord | undefined): AutoBackupView["settings"] {
  if (!record) return undefined;
  const {
    version: _version, folderUri: _folderUri, key: _key, salt: _salt, iterations: _iterations, ...visible
  } = record;
  return visible;
}

function readRecord(storage: JsonStorage): AutoBackupRecord | undefined {
  const raw = storage.getRawItem(autoBackupStorageKey);
  if (raw === null) return undefined;
  try {
    const parsed = recordSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

function derivedKeyOf(record: AutoBackupRecord): DerivedBackupKey | undefined {
  try {
    const derived = { key: decodeBase64Bytes(record.key, 32), salt: record.salt, iterations: record.iterations };
    return isUsableDerivedBackupKey(derived) ? derived : undefined;
  } catch {
    return undefined;
  }
}

/** A short, safe folder name from an Android document-tree address. */
export function folderLabelFromUri(uri: string) {
  let decoded = uri;
  try { decoded = decodeURIComponent(uri); } catch { /* Keep the raw text. */ }
  const tree = decoded.split("/tree/").pop() ?? decoded;
  const path = tree.includes(":") ? tree.slice(tree.indexOf(":") + 1) : tree;
  const label = path.replace(/^\/+|\/+$/gu, "");
  return label.length > 0 ? label.slice(-120) : "Selected folder";
}

class FolderAccessError extends Error {}

function failureMessage(kind: AutoBackupFailureKind) {
  switch (kind) {
    case "folder-access": return "CogVest can't write to that folder. Choose another folder.";
    case "write-failed": return "The backup file couldn't be written. Check free space, then try again.";
    case "verify-failed": return "The backup file didn't read back as written. Try again or choose another folder.";
    case "invalid-backup": return "Your records couldn't be packed into a valid backup. Your data is unchanged.";
    case "key-damaged": return "The backup key couldn't be created. Try again.";
  }
}

export function createAutoBackupStore(runtime: AutoBackupRuntime): StoreApi<AutoBackupStoreState> {
  const { storage } = runtime;
  let record = readRecord(storage);
  // An unreadable record means automatic backup can't run: drop it so the
  // user sees "Off" and can set it up again, instead of a silent failure.
  if (record === undefined && storage.getRawItem(autoBackupStorageKey) !== null) {
    try { storage.removeItem(autoBackupStorageKey); } catch { /* Shown as off either way. */ }
  }
  let inFlight: Promise<AutoBackupRunResult> | undefined;

  function recoveryPending() {
    return storage.getRawItem(backupRestoreJournalKey) !== null;
  }

  return createStore<AutoBackupStoreState>((set, get) => {
    function save(next: AutoBackupRecord | undefined) {
      if (recoveryPending()) throw new Error("Restart CogVest to finish local data recovery first.");
      if (next) storage.setItem(autoBackupStorageKey, next);
      else storage.removeItem(autoBackupStorageKey);
      record = next;
      set({ settings: toView(next) });
    }

    function recordFailure(kind: AutoBackupFailureKind) {
      if (!record) return;
      try { save({ ...record, lastFailure: { at: runtime.now().toISOString(), kind } }); } catch { /* Shown next run. */ }
    }

    /**
     * Writes one backup with `config` (the saved record, or a candidate during
     * set-up). Returns the result and, when saved, the updated record fields.
     */
    async function writeBackup(
      config: Pick<AutoBackupRecord, "folderUri" | "keep">,
      derived: DerivedBackupKey,
    ): Promise<{ result: AutoBackupRunResult; success?: Pick<AutoBackupRecord, "lastSuccessAt" | "lastFileName" | "fingerprintAtSuccess"> }> {
      const encryption = runtime.encryption;
      if (!encryption) return { result: { kind: "failed", failure: "key-damaged" } };
      let captured: ReturnType<PortfolioStoreState["captureBackup"]>;
      try {
        captured = runtime.portfolioStore.getState().captureBackup();
      } catch {
        // Records still loading or recovery in progress: try again later.
        return { result: { kind: "skipped", reason: "not-ready" } };
      }
      const portfolio = captured.payload.portfolio;
      const fingerprint = portfolioFingerprint(portfolio);
      const now = runtime.now();

      let plain: string;
      try {
        plain = await createPortfolioBackup(captured.payload, { createdAt: now.toISOString(), appVersion: runtime.appVersion }, runtime.digest);
      } catch {
        return { result: { kind: "failed", failure: "invalid-backup" } };
      }
      let sealed: string;
      try {
        sealed = await encryptBackupTextWithDerivedKey(plain, derived, encryption);
        if (await decryptBackupTextWithKey(sealed, derived.key, encryption) !== plain) {
          return { result: { kind: "failed", failure: "verify-failed" } };
        }
      } catch {
        return { result: { kind: "failed", failure: "key-damaged" } };
      }

      let directory: AutoBackupDirectory;
      try {
        directory = runtime.openFolder(config.folderUri);
        if (!directory.exists()) throw new FolderAccessError();
      } catch {
        return { result: { kind: "failed", failure: "folder-access" } };
      }

      const fileName = autoBackupFileName(now);
      let file: WritableFile | undefined;
      try {
        file = directory.createFile(fileName, "application/json");
      } catch {
        return { result: { kind: "failed", failure: "folder-access" } };
      }
      try {
        await file.write(sealed);
      } catch {
        try { file.delete(); } catch { /* Reported as a write failure. */ }
        return { result: { kind: "failed", failure: "write-failed" } };
      }
      let readBack: string | undefined;
      try { readBack = await file.text(); } catch { readBack = undefined; }
      if (readBack !== sealed) {
        try { file.delete(); } catch { /* Reported as a verification failure. */ }
        return { result: { kind: "failed", failure: "verify-failed" } };
      }

      // Rotation never blocks a saved backup: a file that can't be removed
      // now is removed by a later run.
      try {
        for (const name of autoBackupFilesToRemove(directory.list(), fileName, config.keep)) {
          try { directory.deleteFile(name); } catch { /* Left for the next run. */ }
        }
      } catch { /* Listing failed; nothing removed. */ }

      try { runtime.onBackedUp?.(portfolio); } catch { /* The file is saved. */ }
      return {
        result: { kind: "saved", fileName },
        success: { lastSuccessAt: now.toISOString(), lastFileName: fileName, fingerprintAtSuccess: fingerprint },
      };
    }

    function exclusive(run: () => Promise<AutoBackupRunResult>) {
      if (inFlight) return Promise.resolve<AutoBackupRunResult>({ kind: "skipped", reason: "busy" });
      set({ running: true });
      inFlight = run().finally(() => {
        inFlight = undefined;
        set({ running: false });
      });
      return inFlight;
    }

    async function runSaved(force: boolean): Promise<AutoBackupRunResult> {
      const current = record;
      if (!current) return { kind: "skipped", reason: "off" };
      if (recoveryPending()) return { kind: "skipped", reason: "recovery-pending" };
      if (!force) {
        let due: ReturnType<typeof autoBackupDue>;
        try {
          const portfolio = runtime.portfolioStore.getState().captureBackup().payload.portfolio;
          due = autoBackupDue({
            state: current,
            now: runtime.now(),
            fingerprint: portfolioFingerprint(portfolio),
            recordCount: portfolioRecordCount(portfolio),
          });
        } catch {
          return { kind: "skipped", reason: "not-ready" };
        }
        if (!due.due) return { kind: "skipped", reason: "not-due" };
      }
      const derived = derivedKeyOf(current);
      if (!derived) {
        recordFailure("key-damaged");
        return { kind: "failed", failure: "key-damaged" };
      }
      const { result, success } = await writeBackup(current, derived);
      // Turned off while writing: keep the file, record nothing.
      if (!record || record.enabledAt !== current.enabledAt) return result;
      if (success) {
        try { save({ ...record, ...success }); } catch { /* The file is saved; the status catches up next run. */ }
      } else if (result.kind === "failed") {
        recordFailure(result.failure);
      }
      return result;
    }

    return {
      settings: toView(record),
      running: false,
      chooseFolder: async () => {
        try { return await runtime.pickFolder(); } catch { return undefined; }
      },
      enable: (folder, passphrase) => {
        let outcome: { ok: true; fileName: string } | { ok: false; message: string } = { ok: false, message: "Automatic backup is busy. Try again in a moment." };
        return exclusive(async () => {
          if (!runtime.encryption) {
            outcome = { ok: false, message: "Passphrase protection isn't available on this phone." };
            return { kind: "failed", failure: "key-damaged" };
          }
          if (recoveryPending()) {
            outcome = { ok: false, message: "Restart CogVest to finish local data recovery first." };
            return { kind: "skipped", reason: "recovery-pending" };
          }
          let derived: DerivedBackupKey;
          try {
            derived = await deriveBackupKey(passphrase, runtime.encryption);
          } catch (error) {
            const message = error instanceof Error && error.name === "EncryptedBackupError" ? error.message : failureMessage("key-damaged");
            outcome = { ok: false, message };
            return { kind: "failed", failure: "key-damaged" };
          }
          const keep = record?.keep ?? autoBackupDefaultKeep;
          const { result, success } = await writeBackup({ folderUri: folder.uri, keep }, derived);
          if (result.kind !== "saved" || !success) {
            outcome = { ok: false, message: result.kind === "failed" ? failureMessage(result.failure) : "Your records aren't ready yet. Try again in a moment." };
            return result;
          }
          try {
            save({
              version: autoBackupRecordVersion,
              enabledAt: runtime.now().toISOString(),
              keep,
              folderUri: folder.uri,
              folderLabel: folder.label,
              key: encodeBase64(derived.key),
              salt: derived.salt,
              iterations: derived.iterations,
              ...success,
            });
          } catch (error) {
            outcome = { ok: false, message: error instanceof Error ? error.message : "Automatic backup couldn't be saved." };
            return result;
          }
          outcome = { ok: true, fileName: result.fileName };
          return result;
        }).then(() => outcome);
      },
      disable: () => {
        save(undefined);
      },
      changeFolder: (folder) => exclusive(async () => {
        const current = record;
        if (!current) return { kind: "skipped", reason: "off" };
        if (recoveryPending()) return { kind: "skipped", reason: "recovery-pending" };
        const derived = derivedKeyOf(current);
        if (!derived) {
          recordFailure("key-damaged");
          return { kind: "failed", failure: "key-damaged" };
        }
        const { result, success } = await writeBackup({ folderUri: folder.uri, keep: current.keep }, derived);
        if (success && record && record.enabledAt === current.enabledAt) {
          try { save({ ...record, folderUri: folder.uri, folderLabel: folder.label, ...success }); } catch { /* Retried next run. */ }
        }
        // A failure in the new folder leaves the old setting as it was.
        return result;
      }),
      runNow: () => exclusive(() => runSaved(true)),
      runIfDue: () => exclusive(() => runSaved(false)),
      setKeep: (keep) => {
        if (record) save({ ...record, keep });
      },
    };
  });
}

export function useAutoBackup(store: StoreApi<AutoBackupStoreState>) {
  return useSyncExternalStore(store.subscribe, store.getState, store.getState);
}
