import { createHash } from "node:crypto";

import { createPortfolioBackup, parsePortfolioBackup, validateBackupPayload } from "@/src/domain/portfolioBackup";
import { createMemoryJsonStorage, type JsonStorage } from "@/src/services/storage";
import { createPortfolioStore, portfolioStorageKey, type SavingsGoalInput } from "@/src/store";
import type { CashEntry } from "@/src/types";

const now = () => new Date("2026-12-04T06:00:00Z");
const digest = async (text: string) => createHash("sha256").update(text).digest("hex");
const deposit: CashEntry = { amount: 5000, date: "2026-01-01", id: "deposit", label: "Deposit", purpose: "capitalContribution", type: "addition" };
const fire: SavingsGoalInput = {
  assumedAnnualReturnPct: 10,
  fire: { inflationPct: 6, withdrawalRatePct: 3.5, yearlyPayoutInr: 600_000 },
  id: "goal-fire",
  name: "Financial independence",
  scope: { kind: "portfolio" },
};

function harness(storage: JsonStorage = createMemoryJsonStorage()) {
  const store = createPortfolioStore({ now, storage });
  store.getState().addCashEntry(deposit);
  return { storage, store };
}

describe("FIRE goal persistence (#916)", () => {
  it("saves the assumptions without a target amount, and survives a restart as V23", () => {
    const { storage, store } = harness();

    const result = store.getState().saveSavingsGoal(fire);

    expect(result).toEqual({ goal: {
      assumedAnnualReturnPct: 10, createdAt: "2026-12-04T06:00:00.000Z",
      fire: { inflationPct: 6, withdrawalRatePct: 3.5, yearlyPayoutInr: 600_000 },
      id: "goal-fire", name: "Financial independence", scope: { kind: "portfolio" }, updatedAt: "2026-12-04T06:00:00.000Z",
    }, status: "applied" });
    expect(JSON.parse(storage.getRawItem(portfolioStorageKey)!)).toMatchObject({ schemaVersion: 23 });
    expect(createPortfolioStore({ now, storage }).getState().savingsGoals).toEqual(store.getState().savingsGoals);
  });

  it("keeps an optional target date, and rejects out-of-range assumptions without saving", () => {
    const { store } = harness();
    expect(store.getState().saveSavingsGoal({ ...fire, targetDate: "2040-03-31" }))
      .toMatchObject({ goal: { targetDate: "2040-03-31" }, status: "applied" });

    const before = store.getState().savingsGoals;
    for (const settings of [
      { inflationPct: 16, withdrawalRatePct: 3.5, yearlyPayoutInr: 600_000 },
      { inflationPct: 6, withdrawalRatePct: 0.5, yearlyPayoutInr: 600_000 },
      { inflationPct: 6, withdrawalRatePct: 3.5, yearlyPayoutInr: 0 },
    ]) {
      expect(store.getState().saveSavingsGoal({ ...fire, fire: settings })).toMatchObject({ reason: "invalidEntry", status: "rejected" });
    }
    expect(store.getState().savingsGoals).toBe(before);
  });

  it("rejects a stored V22 record with a FIRE goal, and a FIRE goal that also stores a target amount", () => {
    const { storage, store } = harness();
    store.getState().saveSavingsGoal(fire);
    const current = JSON.parse(storage.getRawItem(portfolioStorageKey)!);

    const v22 = createMemoryJsonStorage();
    v22.setRawItem(portfolioStorageKey, JSON.stringify({ ...current, schemaVersion: 22 }));
    expect(createPortfolioStore({ now, storage: v22 }).getState().storageRecovery).toBeDefined();

    const mixed = createMemoryJsonStorage();
    mixed.setRawItem(portfolioStorageKey, JSON.stringify({ ...current,
      savingsGoals: [{ ...current.savingsGoals[0], targetAmountInr: 1_000_000 }] }));
    expect(createPortfolioStore({ now, storage: mixed }).getState().storageRecovery).toBeDefined();
  });

  it("loads a V22 record with amount goals unchanged", () => {
    const { storage, store } = harness();
    store.getState().saveSavingsGoal({
      assumedAnnualReturnPct: 8, id: "goal-house", name: "House", scope: { kind: "portfolio" },
      targetAmountInr: 2_500_000, targetDate: "2031-12-31",
    });
    const current = JSON.parse(storage.getRawItem(portfolioStorageKey)!);
    const v22 = createMemoryJsonStorage();
    v22.setRawItem(portfolioStorageKey, JSON.stringify({ ...current, schemaVersion: 22 }));

    const loaded = createPortfolioStore({ now, storage: v22 }).getState();

    expect(loaded.storageRecovery).toBeUndefined();
    expect(loaded.savingsGoals).toEqual(current.savingsGoals);
    expect(JSON.parse(v22.getRawItem(portfolioStorageKey)!).schemaVersion).toBe(23);
  });

  it("round-trips a FIRE goal through backup, and rejects one in a V22 backup", async () => {
    const { store } = harness();
    store.getState().saveSavingsGoal({ ...fire, targetDate: "2040-03-31" });
    const payload = store.getState().captureBackup().payload;
    const text = await createPortfolioBackup(payload, { appVersion: "1.0.47", createdAt: now().toISOString() }, digest);
    const target = createPortfolioStore({ now, storage: createMemoryJsonStorage() });
    target.getState().replaceFromBackup((await parsePortfolioBackup(text, digest)).payload, target.getState().getBackupRevision());
    expect(target.getState().captureBackup().payload).toEqual(payload);

    expect(() => validateBackupPayload({ ...payload, portfolio: { ...payload.portfolio, schemaVersion: 22 } as never })).toThrow();
  });
});
