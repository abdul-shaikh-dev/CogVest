import {
  autoBackupDue,
  autoBackupFileName,
  autoBackupFilesToRemove,
  autoBackupHealth,
  isAutoBackupFileName,
  type AutoBackupState,
} from "@/src/domain/autoBackup";
import {
  decryptBackupText,
  deriveBackupKey,
  encryptBackupTextWithDerivedKey,
  EncryptedBackupError,
  isUsableDerivedBackupKey,
} from "@/src/domain/encryptedBackup";
import { nodeEncryptedBackupDeps as deps } from "@/src/testing/encryptedBackupTestDeps";

const name = (day: string, time = "120000") => `CogVest-auto-${day}-${time}-protected.json`;
const base: AutoBackupState = { enabledAt: "2026-11-01T00:00:00.000Z", keep: 7 };

describe("automatic backup file names (#899)", () => {
  it("names a file by local date and time, and recognises only its own names", () => {
    const file = autoBackupFileName(new Date(2026, 10, 30, 14, 5, 12));
    expect(file).toBe("CogVest-auto-2026-11-30-140512-protected.json");
    expect(isAutoBackupFileName(file)).toBe(true);
    for (const other of [
      "CogVest-backup-2026-11-30-abc-protected.json",
      "CogVest-auto-2026-11-30-140512-protected.json.bak",
      "CogVest-auto-2026-11-30-protected.json",
      "notes.txt",
      "CogVest-auto-2026-11-30-140512-protected (1).json",
    ]) {
      expect(isAutoBackupFileName(other)).toBe(false);
    }
  });
});

describe("automatic backup rotation (#899)", () => {
  it("replaces earlier files from the same day", () => {
    const written = name("2026-11-30", "180000");
    expect(autoBackupFilesToRemove([name("2026-11-30", "090000"), name("2026-11-30", "120000"), written], written, 7))
      .toEqual([name("2026-11-30", "090000"), name("2026-11-30", "120000")]);
  });

  it("keeps the newest days, counting the one just written", () => {
    const days = ["2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29"];
    const written = name("2026-11-30");
    const remove = autoBackupFilesToRemove([...days.map((day) => name(day)), written], written, 3);
    expect(remove).toEqual(days.slice(0, 4).map((day) => name(day)));
  });

  it("never removes manual backups, other files, or the file just written", () => {
    const written = name("2026-11-30");
    const others = ["CogVest-backup-2026-01-01-x.json", "CogVest-backup-2026-01-01-x-protected.json", "tax.pdf", "CogVest-auto-notes.json"];
    const remove = autoBackupFilesToRemove([...others, written, name("2020-01-01")], written, 1);
    expect(remove).toEqual([name("2020-01-01")]);
    expect(remove).not.toContain(written);
  });

  it("keeps days newer than the one written, so a clock moved back loses nothing", () => {
    const written = name("2026-11-01");
    expect(autoBackupFilesToRemove([name("2026-12-05"), written], written, 1)).toEqual([]);
  });

  it("removes nothing when the written name isn't an automatic backup", () => {
    expect(autoBackupFilesToRemove([name("2020-01-01")], "other.json", 1)).toEqual([]);
  });
});

describe("when an automatic backup is due (#899)", () => {
  const now = new Date("2026-11-30T12:00:00.000Z");
  const due = (state: AutoBackupState, fingerprint = "a", recordCount = 3) => autoBackupDue({ state, now, fingerprint, recordCount });

  it("is due first, after a change, and weekly without changes", () => {
    expect(due(base)).toEqual({ due: true, reason: "first" });
    const saved = { ...base, lastSuccessAt: "2026-11-30T08:00:00.000Z", fingerprintAtSuccess: "a" };
    expect(due(saved)).toEqual({ due: false, reason: "up-to-date" });
    expect(due(saved, "b")).toEqual({ due: true, reason: "changed" });
    expect(due({ ...saved, lastSuccessAt: "2026-11-23T12:00:00.000Z" })).toEqual({ due: true, reason: "refresh" });
    expect(due({ ...saved, lastSuccessAt: "2026-11-23T12:00:01.000Z" })).toEqual({ due: false, reason: "up-to-date" });
  });

  it("is never due with no records", () => {
    expect(due(base, "a", 0)).toEqual({ due: false, reason: "no-records" });
  });

  it("waits an hour after a failure, then tries again", () => {
    const failed = { ...base, lastFailure: { at: "2026-11-30T11:30:00.000Z", kind: "write-failed" as const } };
    expect(due(failed)).toEqual({ due: false, reason: "waiting-after-failure" });
    expect(due({ ...failed, lastFailure: { at: "2026-11-30T11:00:00.000Z", kind: "write-failed" } })).toEqual({ due: true, reason: "first" });
    // A failure from the future (clock moved back) doesn't block forever.
    expect(due({ ...failed, lastFailure: { at: "2026-12-30T11:00:00.000Z", kind: "write-failed" } })).toEqual({ due: true, reason: "first" });
  });

  it("ignores a failure older than the last success", () => {
    const state = {
      ...base, lastSuccessAt: "2026-11-30T11:50:00.000Z", fingerprintAtSuccess: "a",
      lastFailure: { at: "2026-11-30T11:40:00.000Z", kind: "folder-access" as const },
    };
    expect(due(state, "b")).toEqual({ due: true, reason: "changed" });
  });
});

describe("what the user is told (#899)", () => {
  it("reports off, pending, ok and failing", () => {
    expect(autoBackupHealth(undefined)).toEqual({ kind: "off" });
    expect(autoBackupHealth(base)).toEqual({ kind: "pending" });
    const ok = { ...base, lastSuccessAt: "2026-11-30T08:00:00.000Z", lastFileName: name("2026-11-30") };
    expect(autoBackupHealth(ok)).toMatchObject({ kind: "ok", lastSuccessAt: ok.lastSuccessAt });
    const failing = { ...ok, lastFailure: { at: "2026-11-30T09:00:00.000Z", kind: "folder-access" as const } };
    expect(autoBackupHealth(failing)).toMatchObject({ kind: "failing", failure: { kind: "folder-access" }, lastSuccessAt: ok.lastSuccessAt });
    expect(autoBackupHealth({ ...failing, lastSuccessAt: "2026-11-30T10:00:00.000Z" })).toMatchObject({ kind: "ok" });
  });
});

describe("derived backup keys (#899)", () => {
  const plain = JSON.stringify({ note: "Synthetic marker-9c1d ₹12,345" });

  it("seals files that the passphrase alone opens, each with a fresh nonce", async () => {
    const derived = await deriveBackupKey("orbit lantern basil 42", deps);
    expect(isUsableDerivedBackupKey(derived)).toBe(true);
    const first = await encryptBackupTextWithDerivedKey(plain, derived, deps);
    const second = await encryptBackupTextWithDerivedKey(plain, derived, deps);
    expect(first).not.toContain("marker-9c1d");
    expect(JSON.parse(first).cipher.nonce).not.toBe(JSON.parse(second).cipher.nonce);
    await expect(decryptBackupText(first, "orbit lantern basil 42", deps)).resolves.toBe(plain);
    await expect(decryptBackupText(second, "orbit lantern basil 42", deps)).resolves.toBe(plain);
    await expect(decryptBackupText(first, "wrong passphrase 42", deps)).rejects.toMatchObject({ kind: "wrong-passphrase" });
  });

  it("rejects a weak passphrase and a damaged key", async () => {
    await expect(deriveBackupKey("short", deps)).rejects.toBeInstanceOf(EncryptedBackupError);
    const derived = await deriveBackupKey("orbit lantern basil 42", deps);
    const damaged = [
      { ...derived, key: derived.key.slice(0, 16) },
      { ...derived, salt: "not base64!" },
      { ...derived, iterations: 1000 },
    ];
    for (const key of damaged) {
      expect(isUsableDerivedBackupKey(key)).toBe(false);
      await expect(encryptBackupTextWithDerivedKey(plain, key, deps)).rejects.toThrow("damaged");
    }
  });
});
