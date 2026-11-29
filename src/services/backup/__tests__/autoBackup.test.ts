import { createHash } from "crypto";

import { createAutoBackupStore, folderLabelFromUri, type AutoBackupRuntime } from "../autoBackup";
import { decryptBackupText } from "@/src/domain/encryptedBackup";
import { parsePortfolioBackup } from "@/src/domain/portfolioBackup";
import { createMemoryJsonStorage } from "@/src/services/storage";
import { autoBackupStorageKey, backupRestoreJournalKey } from "@/src/services/storage/backupKeys";
import { createPortfolioStore } from "@/src/store";
import { nodeEncryptedBackupDeps } from "@/src/testing/encryptedBackupTestDeps";
import { clearFailures, fakeFolder, type FakeFolder } from "@/src/testing/fakeAutoBackupFolder";

jest.mock("expo-file-system", () => ({ Directory: {}, File: {} }));

const passphrase = "orbit lantern basil 42";
const digest = async (text: string) => createHash("sha256").update(text).digest("hex");
const folder = { uri: "content://tree/primary%3ADocuments%2FCogVest-QA", label: "Documents/CogVest-QA" };

function harness(options: { folders?: Record<string, FakeFolder>; storage?: ReturnType<typeof createMemoryJsonStorage> } = {}) {
  const storage = options.storage ?? createMemoryJsonStorage();
  let clock = new Date("2026-11-30T10:00:00.000Z");
  const now = () => clock;
  const portfolioStore = createPortfolioStore({ storage, now });
  const folders = options.folders ?? { [folder.uri]: fakeFolder() };
  const runtime: AutoBackupRuntime = {
    storage, portfolioStore, digest, now, appVersion: "1.0.45",
    encryption: nodeEncryptedBackupDeps,
    pickFolder: jest.fn(async () => folder),
    openFolder: jest.fn((uri: string) => {
      const found = folders[uri];
      if (!found) throw new Error("No such folder");
      return found;
    }),
    onBackedUp: jest.fn(),
  };
  const addCash = (id: string, amount = 100) => portfolioStore.getState().addCashEntry({
    id, type: "addition", purpose: "capitalContribution", label: "Synthetic cash", date: "2026-01-01", amount,
  });
  return {
    storage, portfolioStore, runtime, folders, addCash,
    main: folders[folder.uri] as FakeFolder,
    store: () => createAutoBackupStore(runtime),
    advance: (ms: number) => { clock = new Date(clock.getTime() + ms); },
  };
}

const minute = 60 * 1000;
const day = 24 * 60 * minute;

async function enabled(h = harness()) {
  h.addCash("cash");
  const store = h.store();
  const result = await store.getState().enable(folder, passphrase);
  expect(result).toMatchObject({ ok: true });
  return { ...h, store };
}

describe("automatic backup service (#899)", () => {
  it("turns on by writing a first backup that the passphrase restores", async () => {
    const { store, main, storage, runtime } = await enabled();
    const settings = store.getState().settings;
    expect(settings).toMatchObject({ keep: 7, folderLabel: "Documents/CogVest-QA", lastFileName: expect.stringMatching(/^CogVest-auto-/u) });
    expect(settings).not.toHaveProperty("key");
    const [name, sealed] = [...main.files.entries()][0];
    expect(name).toBe(settings?.lastFileName);
    const plain = await decryptBackupText(sealed, passphrase, nodeEncryptedBackupDeps);
    const parsed = await parsePortfolioBackup(plain, digest);
    expect(parsed.payload.portfolio.cashEntries.map((entry) => entry.id)).toEqual(["cash"]);
    expect(runtime.onBackedUp).toHaveBeenCalledTimes(1);
    // The passphrase itself is never stored.
    expect(storage.getRawItem(autoBackupStorageKey)).not.toContain(passphrase);
  });

  it("saves nothing when the first backup fails", async () => {
    const h = harness();
    h.addCash("cash");
    h.main.fail.write = true;
    const store = h.store();
    const result = await store.getState().enable(folder, passphrase);
    expect(result).toEqual({ ok: false, message: expect.stringContaining("free space") });
    expect(store.getState().settings).toBeUndefined();
    expect(h.storage.getRawItem(autoBackupStorageKey)).toBeNull();
    expect(h.main.files.size).toBe(0);
  });

  it("refuses a weak passphrase and an unreachable folder without saving", async () => {
    const h = harness();
    h.addCash("cash");
    const store = h.store();
    expect(await store.getState().enable(folder, "short")).toMatchObject({ ok: false });
    h.main.fail.exists = true;
    expect(await store.getState().enable(folder, passphrase)).toEqual({ ok: false, message: expect.stringContaining("Choose another folder") });
    expect(await store.getState().enable({ uri: "content://gone", label: "Gone" }, passphrase)).toMatchObject({ ok: false });
    expect(store.getState().settings).toBeUndefined();
  });

  it("writes again only when records change or a week passes", async () => {
    const h = await enabled();
    const { store } = h;
    expect(await store.getState().runIfDue()).toEqual({ kind: "skipped", reason: "not-due" });
    h.advance(minute);
    h.addCash("more", 50);
    expect(await store.getState().runIfDue()).toMatchObject({ kind: "saved" });
    // Same day: the earlier file is replaced, not kept beside the new one.
    expect(h.main.files.size).toBe(1);
    h.advance(7 * day);
    expect(await store.getState().runIfDue()).toMatchObject({ kind: "saved" });
    expect(h.main.files.size).toBe(2);
  });

  it("removes only its own old files when rotating", async () => {
    const manual = { "CogVest-backup-2026-01-01-x-protected.json": "manual", "tax.pdf": "pdf" };
    const old = Object.fromEntries(["2026-11-01", "2026-11-02", "2026-11-03"].map((date) => [`CogVest-auto-${date}-090000-protected.json`, "old"]));
    const main = fakeFolder({ ...manual, ...old });
    const h = await enabled(harness({ folders: { [folder.uri]: main } }));
    h.store.getState().setKeep(3);
    h.advance(minute);
    await h.store.getState().runNow();
    expect([...main.files.keys()].sort()).toEqual([
      "CogVest-auto-2026-11-02-090000-protected.json",
      "CogVest-auto-2026-11-03-090000-protected.json",
      "CogVest-backup-2026-01-01-x-protected.json",
      h.store.getState().settings?.lastFileName,
      "tax.pdf",
    ].sort());
  });

  it("keeps the new backup when old files can't be removed or listed", async () => {
    const main = fakeFolder({ "CogVest-auto-2020-01-01-090000-protected.json": "old" });
    const h = harness({ folders: { [folder.uri]: main } });
    main.fail.delete = true;
    const { store } = await enabled(h);
    expect(store.getState().settings?.lastSuccessAt).toBeDefined();
    main.fail.list = true;
    expect(await store.getState().runNow()).toMatchObject({ kind: "saved" });
  });

  it.each([
    ["folder-access", (f: FakeFolder) => { f.fail.exists = true; }],
    ["folder-access", (f: FakeFolder) => { f.fail.create = true; }],
    ["write-failed", (f: FakeFolder) => { f.fail.write = true; }],
    ["verify-failed", (f: FakeFolder) => { f.fail.readBack = "mismatch"; }],
    ["verify-failed", (f: FakeFolder) => { f.fail.readBack = "throw"; }],
  ] as const)("records a %s failure, removes any partial file, and waits before retrying", async (kind, breakFolder) => {
    const h = await enabled();
    const before = new Set(h.main.files.keys());
    h.advance(minute);
    h.addCash("more");
    breakFolder(h.main);
    expect(await h.store.getState().runIfDue()).toEqual({ kind: "failed", failure: kind });
    expect(new Set(h.main.files.keys())).toEqual(before);
    expect(h.store.getState().settings?.lastFailure).toMatchObject({ kind });
    // The earlier success stays visible beside the failure.
    expect(h.store.getState().settings?.lastSuccessAt).toBeDefined();
    h.advance(30 * minute);
    expect(await h.store.getState().runIfDue()).toEqual({ kind: "skipped", reason: "not-due" });
    clearFailures(h.main);
    h.advance(31 * minute);
    expect(await h.store.getState().runIfDue()).toMatchObject({ kind: "saved" });
  });

  it("reports a damaged key instead of writing", async () => {
    const h = await enabled();
    const raw = JSON.parse(h.storage.getRawItem(autoBackupStorageKey) as string);
    h.storage.setItem(autoBackupStorageKey, { ...raw, key: Buffer.alloc(16).toString("base64") });
    const store = createAutoBackupStore(h.runtime);
    expect(await store.getState().runNow()).toEqual({ kind: "failed", failure: "key-damaged" });
    expect(store.getState().settings?.lastFailure?.kind).toBe("key-damaged");
  });

  it("reports an invalid backup when the records can't be packed", async () => {
    const h = await enabled();
    h.runtime.digest = async () => { throw new Error("digest"); };
    expect(await h.store.getState().runNow()).toEqual({ kind: "failed", failure: "invalid-backup" });
  });

  it("drops an unreadable saved setting so it shows as off", () => {
    const h = harness();
    h.storage.setItem(autoBackupStorageKey, { version: 99 });
    expect(h.store().getState().settings).toBeUndefined();
    expect(h.storage.getRawItem(autoBackupStorageKey)).toBeNull();
  });

  it("does nothing while a local data recovery is pending", async () => {
    const h = await enabled();
    h.storage.setItem(backupRestoreJournalKey, { pending: true });
    h.addCash("more");
    expect(await h.store.getState().runNow()).toEqual({ kind: "skipped", reason: "recovery-pending" });
    expect(await h.store.getState().runIfDue()).toEqual({ kind: "skipped", reason: "recovery-pending" });
    expect(h.main.files.size).toBe(1);
  });

  it("runs one backup at a time", async () => {
    const { store } = await enabled();
    const first = store.getState().runNow();
    expect(store.getState().running).toBe(true);
    expect(await store.getState().runNow()).toEqual({ kind: "skipped", reason: "busy" });
    await first;
    expect(store.getState().running).toBe(false);
  });

  it("turning off deletes the key and records nothing from a write in progress", async () => {
    const h = await enabled();
    h.advance(minute);
    const running = h.store.getState().runNow();
    h.store.getState().disable();
    expect(await running).toMatchObject({ kind: "saved" });
    expect(h.store.getState().settings).toBeUndefined();
    expect(h.storage.getRawItem(autoBackupStorageKey)).toBeNull();
    expect(await h.store.getState().runIfDue()).toEqual({ kind: "skipped", reason: "off" });
  });

  it("moves to another folder only after writing there", async () => {
    const other = fakeFolder();
    const second = { uri: "content://tree/primary%3ADownload", label: "Download" };
    const h = await enabled(harness({ folders: { [folder.uri]: fakeFolder(), [second.uri]: other } }));
    other.fail.write = true;
    expect(await h.store.getState().changeFolder(second)).toEqual({ kind: "failed", failure: "write-failed" });
    expect(h.store.getState().settings?.folderLabel).toBe("Documents/CogVest-QA");
    clearFailures(other);
    expect(await h.store.getState().changeFolder(second)).toMatchObject({ kind: "saved" });
    expect(h.store.getState().settings?.folderLabel).toBe("Download");
    expect(other.files.size).toBe(1);
  });

  it("keeps the setting after a restart", async () => {
    const h = await enabled();
    const reopened = createAutoBackupStore(h.runtime);
    expect(reopened.getState().settings).toEqual(h.store.getState().settings);
    h.advance(minute);
    h.addCash("more");
    expect(await reopened.getState().runIfDue()).toMatchObject({ kind: "saved" });
  });

  it("skips when there are no records", async () => {
    const h = await enabled();
    h.portfolioStore.getState().removeCashEntry("cash");
    expect(await h.store.getState().runIfDue()).toEqual({ kind: "skipped", reason: "not-due" });
  });
});

describe("folder labels (#899)", () => {
  it("shows a readable path for an Android folder", () => {
    expect(folderLabelFromUri("content://com.android.externalstorage.documents/tree/primary%3ADocuments%2FCogVest-QA")).toBe("Documents/CogVest-QA");
    expect(folderLabelFromUri("content://x/tree/primary%3A")).toBe("Selected folder");
    expect(folderLabelFromUri("%E0%A4")).toBe("%E0%A4");
  });
});
