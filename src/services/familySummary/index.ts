import { Directory } from "expo-file-system";

import { familySummaryFileName, familySummaryJson, type FamilySummary } from "@/src/domain/familySummary";
import { readBoundedTextFile } from "@/src/services/import-export/boundedTextFile";
import { pickDocument } from "@/src/services/import-export/pickDocuments";
import { createMmkvJsonStorage, type JsonStorage } from "@/src/services/storage";
import { kinfileImportKeyStorageKey } from "@/src/services/storage/backupKeys";

import { encryptForKinfile, isKinfileImportKey, KinfileKeyError, parseKinfileImportKey } from "./encrypt";

export { kinfileKeyFingerprint, KinfileKeyError, parseKinfileImportKey } from "./encrypt";

/** Kinfile's key file is one line of about 2,000 characters. */
const keyFileMaxBytes = 8 * 1024;

type WritableFile = {
  /** The name the folder gave it, which can differ when the name is taken ("… (1)"). */
  name?: string;
  write: (bytes: Uint8Array) => Promise<void> | void;
  bytes: () => Promise<Uint8Array>;
  delete: () => void;
};

export type FamilySummaryServiceDeps = {
  storage: JsonStorage;
  /** Undefined when the user cancels the picker. */
  pickKeyFile: () => Promise<{ text: string } | undefined>;
  /** Undefined when the user cancels the folder picker. */
  pickFolder: () => Promise<{ createFile: (name: string, mime: string) => WritableFile } | undefined>;
  encrypt: (text: string, key: string) => Promise<Uint8Array>;
};

export class FamilySummarySaveError extends Error {}

function isCancellation(error: unknown) {
  return error instanceof Error && /cancel/iu.test(error.message);
}

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((value, index) => value === b[index]);

export function createFamilySummaryService(deps: FamilySummaryServiceDeps) {
  return {
    /** The saved key, or null. A damaged saved value counts as no key. */
    readKey(): string | null {
      try {
        const saved = deps.storage.getItem<string>(kinfileImportKeyStorageKey);
        return typeof saved === "string" && isKinfileImportKey(saved) ? saved : null;
      } catch {
        return null;
      }
    },
    /** Checks and saves a pasted key; throws KinfileKeyError with a plain message. */
    saveKey(text: string) {
      const key = parseKinfileImportKey(text);
      deps.storage.setItem(kinfileImportKeyStorageKey, key);
      return key;
    },
    /** Reads Kinfile's key file without saving it, so the user can compare the fingerprint first. */
    async pickKeyFile(): Promise<string | undefined> {
      let picked: { text: string } | undefined;
      try {
        picked = await deps.pickKeyFile();
      } catch (error) {
        if (isCancellation(error)) return undefined;
        if (error instanceof KinfileKeyError) throw error;
        throw new KinfileKeyError("That file couldn't be read. Pick the key file Kinfile saved, or paste its key.");
      }
      return picked ? parseKinfileImportKey(picked.text) : undefined;
    },
    removeKey() {
      deps.storage.removeItem(kinfileImportKeyStorageKey);
    },
    /**
     * Encrypts the summary to the saved key and writes it to a folder the user
     * picks. Returns the file name, or undefined when cancelled. A failed write
     * leaves no partial file behind.
     */
    async save(summary: FamilySummary, key: string): Promise<string | undefined> {
      // Encrypt first: nothing is written unless the whole file is ready.
      const encrypted = await deps.encrypt(familySummaryJson(summary), key);
      let file: WritableFile | undefined;
      let written = false;
      try {
        const folder = await deps.pickFolder();
        if (!folder) return undefined;
        const name = familySummaryFileName(summary.asOf);
        file = folder.createFile(name, "application/octet-stream");
        await file.write(encrypted);
        if (!sameBytes(await file.bytes(), encrypted)) throw new Error("The saved file didn't match.");
        written = true;
        return file.name || name;
      } catch (error) {
        if (file && !written) {
          try {
            file.delete();
          } catch {
            throw new FamilySummarySaveError(
              "The summary wasn't saved completely. Delete the new file from that folder, then try again.",
            );
          }
        }
        if (isCancellation(error)) return undefined;
        throw new FamilySummarySaveError("The summary couldn't be saved. Check the folder and free space, then try again.");
      }
    },
  };
}

export type FamilySummaryService = ReturnType<typeof createFamilySummaryService>;

let defaultService: FamilySummaryService | undefined;

export function getFamilySummaryService() {
  defaultService ??= createFamilySummaryService({
    encrypt: encryptForKinfile,
    pickFolder: async () => {
      const directory = await Directory.pickDirectoryAsync();
      if (!directory) return undefined;
      return {
        createFile: (name: string, mime: string) => {
          const file = directory.createFile(name, mime);
          return {
            name: file.name,
            bytes: () => file.bytes(),
            delete: () => file.delete(),
            write: (bytes: Uint8Array) => file.write(bytes),
          };
        },
      };
    },
    pickKeyFile: async () => {
      const picked = await pickDocument("text/*");
      if (!picked) return undefined;
      const read = await readBoundedTextFile(picked.uri, keyFileMaxBytes);
      if (read.status === "too-large") throw new KinfileKeyError("That file is too large to be a Kinfile import key.");
      return { text: read.text };
    },
    storage: createMmkvJsonStorage(),
  });
  return defaultService;
}
