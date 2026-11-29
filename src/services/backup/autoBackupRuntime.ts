import * as Crypto from "expo-crypto";
import Constants from "expo-constants";
import { Directory, File } from "expo-file-system";
import type { StoreApi } from "zustand/vanilla";

import { encryptedBackupMaxBytes } from "@/src/domain/encryptedBackup";
import { createMmkvJsonStorage } from "@/src/services/storage";
import { getPortfolioStore } from "@/src/store";
import { createAutoBackupStore, folderLabelFromUri, type AutoBackupDirectory, type AutoBackupStoreState } from "./autoBackup";
import { getBackupStatusStore } from "./backupStatus";
import { readBoundedBackupFile } from "./boundedRead";
import { expoEncryptedBackupDeps } from "./encryption";

function openFolder(uri: string): AutoBackupDirectory {
  const directory = new Directory(uri);
  const files = () => directory.list().filter((entry): entry is File => entry instanceof File);
  return {
    exists: () => directory.exists,
    list: () => files().map((file) => file.name),
    createFile: (name, mime) => {
      const file = directory.createFile(name, mime);
      return {
        write: (text) => file.write(text),
        text: () => readBoundedBackupFile(file.uri, undefined, encryptedBackupMaxBytes),
        delete: () => file.delete(),
      };
    },
    deleteFile: (name) => {
      const file = files().find((entry) => entry.name === name);
      file?.delete();
    },
  };
}

let store: StoreApi<AutoBackupStoreState> | undefined;

/** The app's automatic backup store (#899), created on first use. */
export function getAutoBackupStore() {
  store ??= createAutoBackupStore({
    storage: createMmkvJsonStorage(),
    portfolioStore: getPortfolioStore(),
    digest: (value) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, value),
    now: () => new Date(),
    appVersion: Constants.expoConfig?.version ?? "unknown",
    encryption: expoEncryptedBackupDeps,
    pickFolder: async () => {
      const directory = await Directory.pickDirectoryAsync();
      return directory ? { uri: directory.uri, label: folderLabelFromUri(directory.uri) } : undefined;
    },
    openFolder,
    onBackedUp: (portfolio) => getBackupStatusStore().getState().recordExport(portfolio),
  });
  return store;
}
