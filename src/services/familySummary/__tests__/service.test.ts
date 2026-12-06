import fs from "node:fs";
import path from "node:path";

import { createFamilySummary } from "@/src/domain/familySummary";
import { createFamilySummaryService, FamilySummarySaveError, KinfileKeyError } from "@/src/services/familySummary";
import { createMemoryJsonStorage } from "@/src/services/storage";
import { kinfileImportKeyStorageKey } from "@/src/services/storage/backupKeys";
import { familySummarySeed } from "@/src/testing/familySummaryFixture";

// Synthetic data only (#966). The test-only Kinfile key; nothing is really encrypted here.
const key = fs.readFileSync(path.join(__dirname, "../../../testing/familySummaryFixture.test-recipient.txt"), "utf8").trim();
const encrypted = new Uint8Array([1, 2, 3, 4]);
const summary = createFamilySummary(familySummarySeed());

function setup(overrides: Partial<Parameters<typeof createFamilySummaryService>[0]> = {}) {
  const files: { name: string; bytes: Uint8Array | null; deleted: boolean }[] = [];
  const storage = createMemoryJsonStorage();
  const service = createFamilySummaryService({
    encrypt: jest.fn(async () => encrypted),
    pickFolder: async () => ({
      createFile: (name: string) => {
        const file = { bytes: null as Uint8Array | null, deleted: false, name };
        files.push(file);
        return {
          bytes: async () => file.bytes ?? new Uint8Array(),
          delete: () => { file.deleted = true; file.bytes = null; },
          write: async (bytes: Uint8Array) => { file.bytes = bytes; },
        };
      },
    }),
    pickKeyFile: async () => ({ text: `${key}\n` }),
    storage,
    ...overrides,
  });
  return { files, service, storage };
}

describe("family summary service (#966)", () => {
  it("saves, reads and removes the key, device-only", () => {
    const { service, storage } = setup();
    expect(service.readKey()).toBeNull();
    service.saveKey(` ${key}\n`);
    expect(storage.getItem(kinfileImportKeyStorageKey)).toBe(key);
    expect(service.readKey()).toBe(key);
    service.removeKey();
    expect(service.readKey()).toBeNull();
  });

  it("refuses a bad key and keeps the old one", () => {
    const { service } = setup();
    service.saveKey(key);
    expect(() => service.saveKey("age1notakey")).toThrow(KinfileKeyError);
    expect(service.readKey()).toBe(key);
  });

  it("treats a damaged saved key as no key", () => {
    const { service, storage } = setup();
    storage.setRawItem(kinfileImportKeyStorageKey, "{not json");
    expect(service.readKey()).toBeNull();
    storage.setItem(kinfileImportKeyStorageKey, "age1pq1UPPER");
    expect(service.readKey()).toBeNull();
  });

  it("reads a key file without saving it, and a cancelled pick changes nothing", async () => {
    const { service } = setup();
    expect(await service.pickKeyFile()).toBe(key);
    expect(service.readKey()).toBeNull();
    const cancelled = setup({ pickKeyFile: async () => undefined });
    expect(await cancelled.service.pickKeyFile()).toBeUndefined();
    const unreadable = setup({ pickKeyFile: async () => { throw new Error("EACCES"); } });
    await expect(unreadable.service.pickKeyFile()).rejects.toThrow("couldn't be read");
    const wrong = setup({ pickKeyFile: async () => ({ text: "hello" }) });
    await expect(wrong.service.pickKeyFile()).rejects.toThrow(KinfileKeyError);
  });

  it("writes the encrypted file under the dated name and checks it", async () => {
    const { files, service } = setup();
    expect(await service.save(summary, key)).toBe("cogvest-family-summary-2026-12-06.json.age");
    expect(files).toEqual([{ bytes: encrypted, deleted: false, name: "cogvest-family-summary-2026-12-06.json.age" }]);
  });

  it("reports the name the folder gave the file", async () => {
    const { service } = setup({
      pickFolder: async () => ({
        createFile: () => {
          let saved: Uint8Array = new Uint8Array();
          return {
            bytes: async () => saved,
            delete: jest.fn(),
            name: "cogvest-family-summary-2026-12-06 (1).json.age",
            write: async (bytes: Uint8Array) => { saved = bytes; },
          };
        },
      }),
    });
    expect(await service.save(summary, key)).toBe("cogvest-family-summary-2026-12-06 (1).json.age");
  });

  it("writes nothing when the folder picker is cancelled", async () => {
    const { files, service } = setup({ pickFolder: async () => undefined });
    expect(await service.save(summary, key)).toBeUndefined();
    expect(files).toEqual([]);
  });

  it("writes nothing when encryption fails", async () => {
    const pickFolder = jest.fn();
    const { service } = setup({ encrypt: async () => { throw new KinfileKeyError("bad key"); }, pickFolder });
    await expect(service.save(summary, key)).rejects.toThrow("bad key");
    expect(pickFolder).not.toHaveBeenCalled();
  });

  it("deletes a partial file when the write fails or doesn't match", async () => {
    const deleteFile = jest.fn();
    const { service } = setup({
      pickFolder: async () => ({
        createFile: () => ({
          bytes: async () => new Uint8Array([9]),
          delete: deleteFile,
          write: async () => undefined,
        }),
      }),
    });
    await expect(service.save(summary, key)).rejects.toThrow(FamilySummarySaveError);
    expect(deleteFile).toHaveBeenCalledTimes(1);
  });

  it("asks the user to delete the file when cleanup also fails", async () => {
    const { service } = setup({
      pickFolder: async () => ({
        createFile: () => ({
          bytes: async () => new Uint8Array(),
          delete: () => { throw new Error("gone"); },
          write: async () => { throw new Error("ENOSPC"); },
        }),
      }),
    });
    await expect(service.save(summary, key)).rejects.toThrow("Delete the new file");
  });
});
