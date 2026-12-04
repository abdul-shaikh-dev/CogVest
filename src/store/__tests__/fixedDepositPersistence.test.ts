import { createHash } from "node:crypto";

import { createPortfolioBackup, parsePortfolioBackup } from "@/src/domain/portfolioBackup";
import { createMemoryJsonStorage, type JsonStorage } from "@/src/services/storage";
import { createPortfolioStore, portfolioStorageKey, type FixedDepositInput } from "@/src/store";
import type { CashEntry } from "@/src/types";

const now = () => new Date("2026-11-30T06:00:00Z");
const digest = async (text: string) => createHash("sha256").update(text).digest("hex");
const deposit: CashEntry = { amount: 150000, date: "2025-01-01", id: "deposit", label: "Synthetic deposit", purpose: "capitalContribution", type: "addition" };
const fd: FixedDepositInput = {
  id: "fd-1",
  nickname: " Synthetic FD ",
  institution: " Synthetic Bank ",
  principal: 100000,
  maturityAmount: 121000,
  startDate: "2025-01-02",
  maturityDate: "2027-01-02",
  ratePercent: 7.1,
  fundedFromCash: true,
};

function harness(storage: JsonStorage = createMemoryJsonStorage()) {
  const store = createPortfolioStore({ storage, now });
  store.getState().addCashEntry(deposit);
  return { storage, store };
}

const cashIds = (entries: readonly CashEntry[]) => entries.map((entry) => entry.id).sort();

describe("fixed deposit records (#763)", () => {
  it("saves a trimmed deposit with its Cash withdrawal, and survives a restart", () => {
    const { storage, store } = harness();
    const result = store.getState().saveFixedDeposit(fd);
    expect(result).toEqual({ status: "applied", deposit: {
      ...fd, nickname: "Synthetic FD", institution: "Synthetic Bank", createdAt: "2026-11-30T06:00:00.000Z",
    } });
    expect(cashIds(store.getState().cashEntries)).toEqual(["deposit", "fd:fd-1:open"]);
    expect(store.getState().cashEntries.find((entry) => entry.id === "fd:fd-1:open")).toMatchObject({
      amount: 100000, date: "2025-01-02", type: "withdrawal", purpose: "fixedDepositTransfer", label: "To FD · Synthetic FD",
    });
    const reopened = createPortfolioStore({ storage, now });
    expect(reopened.getState().storageRecovery).toBeUndefined();
    expect(reopened.getState().fixedDeposits).toEqual(store.getState().fixedDeposits);
    expect(JSON.parse(storage.getRawItem(portfolioStorageKey)!)).toMatchObject({ schemaVersion: 23 });
  });

  it("records a closure into Cash and keeps createdAt on edits", () => {
    const { store } = harness();
    store.getState().saveFixedDeposit({ ...fd, startDate: "2025-01-02", maturityDate: "2026-01-02" });
    const closed = store.getState().saveFixedDeposit({
      ...fd, maturityDate: "2026-01-02", closure: { kind: "matured", date: "2026-01-05", amountReceived: 107100.456, toCash: true },
    });
    expect(closed).toMatchObject({ status: "applied", deposit: { closure: { amountReceived: 107100.46 }, createdAt: "2026-11-30T06:00:00.000Z" } });
    expect(store.getState().cashEntries.find((entry) => entry.id === "fd:fd-1:close")).toMatchObject({ amount: 107100.46, type: "addition", date: "2026-01-05" });
    // Not paid into Cash any more: the addition goes, the withdrawal stays.
    store.getState().saveFixedDeposit({ ...fd, maturityDate: "2026-01-02", closure: { kind: "matured", date: "2026-01-05", amountReceived: 107100.46, toCash: false } });
    expect(cashIds(store.getState().cashEntries)).toEqual(["deposit", "fd:fd-1:open"]);
  });

  it("rejects a deposit that would overdraw Cash, and changes nothing", () => {
    const { store } = harness();
    const before = store.getState().captureBackup().payload.portfolio;
    expect(store.getState().saveFixedDeposit({ ...fd, principal: 200000, maturityAmount: 220000 }))
      .toEqual({ status: "rejected", reason: "insufficientCash", date: "2025-01-02" });
    expect(store.getState().captureBackup().payload.portfolio).toEqual(before);
  });

  it("rejects invalid input with field problems, and future start dates against today", () => {
    const { store } = harness();
    expect(store.getState().saveFixedDeposit({ ...fd, maturityAmount: 90000 })).toMatchObject({ status: "rejected", reason: "invalidEntry", problems: { maturityAmount: expect.any(String) } });
    expect(store.getState().saveFixedDeposit({ ...fd, startDate: "2026-12-01", maturityDate: "2027-12-01" })).toMatchObject({ problems: { startDate: expect.any(String) } });
    expect(store.getState().fixedDeposits).toEqual([]);
  });

  it("deletes a deposit with its Cash legs, unless that would overdraw Cash", () => {
    const { store } = harness();
    store.getState().saveFixedDeposit({ ...fd, maturityDate: "2026-01-02", closure: { kind: "matured", date: "2026-01-05", amountReceived: 107100, toCash: true } });
    // Spend the proceeds, so removing the addition would leave Cash negative.
    store.getState().addCashEntry({ amount: 155000, date: "2026-02-01", id: "spend", label: "Synthetic spend", purpose: "withdrawal", type: "withdrawal" });
    expect(store.getState().deleteFixedDeposit("fd-1")).toEqual({ status: "rejected", reason: "insufficientCash", date: "2026-02-01" });
    store.getState().removeCashEntry("spend");
    expect(store.getState().deleteFixedDeposit("fd-1")).toEqual({ status: "applied" });
    expect(store.getState().fixedDeposits).toEqual([]);
    expect(cashIds(store.getState().cashEntries)).toEqual(["deposit"]);
    expect(store.getState().deleteFixedDeposit("fd-1")).toEqual({ status: "rejected", reason: "notFound" });
  });

  it("stops at 200 deposits", () => {
    const { store } = harness();
    for (let index = 0; index < 200; index += 1) {
      expect(store.getState().saveFixedDeposit({ ...fd, id: `fd-${index}`, fundedFromCash: false }).status).toBe("applied");
    }
    expect(store.getState().saveFixedDeposit({ ...fd, id: "fd-extra", fundedFromCash: false })).toEqual({ status: "rejected", reason: "limit" });
  });

  it("keeps a deposit dated today loadable after the clock moves back", () => {
    const storage = createMemoryJsonStorage();
    const store = createPortfolioStore({ storage, now });
    store.getState().saveFixedDeposit({ ...fd, startDate: "2026-11-30", maturityDate: "2027-11-30", fundedFromCash: false });
    const earlier = createPortfolioStore({ storage, now: () => new Date("2026-11-20T06:00:00Z") });
    expect(earlier.getState().storageRecovery).toBeUndefined();
    expect(earlier.getState().fixedDeposits).toHaveLength(1);
  });

  it("round-trips through a backup, restores a V21 backup with none, and rejects a tampered Cash leg", async () => {
    const { store } = harness();
    store.getState().saveFixedDeposit(fd);
    const payload = store.getState().captureBackup().payload;
    const meta = { appVersion: "1.0.45", createdAt: now().toISOString() };
    const parsed = await parsePortfolioBackup(await createPortfolioBackup(payload, meta, digest), digest);
    expect(parsed.payload.portfolio.fixedDeposits).toEqual(payload.portfolio.fixedDeposits);

    // A V21 backup, made before fixed deposits existed, restores with none.
    const older = harness().store.getState().captureBackup().payload;
    const { fixedDeposits: _fds, ...v21Portfolio } = older.portfolio;
    const v21 = await parsePortfolioBackup(await createPortfolioBackup({ ...older, portfolio: { ...v21Portfolio, schemaVersion: 21 } as never }, meta, digest), digest);
    expect(v21.payload.portfolio).toMatchObject({ fixedDeposits: [], schemaVersion: 23 });

    const tampered = {
      ...payload,
      portfolio: { ...payload.portfolio, cashEntries: payload.portfolio.cashEntries.map((entry) => entry.id === "fd:fd-1:open" ? { ...entry, amount: 1 } : entry) },
    };
    // Neither written nor read: creation and parsing share the same checks.
    await expect(createPortfolioBackup(tampered, meta, digest)).rejects.toThrow(/portfolio records are invalid/u);
  });

  it("refuses to load a stored portfolio whose FD Cash leg was changed", () => {
    const { storage, store } = harness();
    store.getState().saveFixedDeposit(fd);
    const raw = JSON.parse(storage.getRawItem(portfolioStorageKey)!);
    raw.cashEntries = raw.cashEntries.filter((entry: CashEntry) => entry.id !== "fd:fd-1:open");
    storage.setItem(portfolioStorageKey, raw);
    expect(createPortfolioStore({ storage, now }).getState().storageRecovery?.incidents[0]).toMatchObject({ reason: "invalid-shape" });
  });
});
