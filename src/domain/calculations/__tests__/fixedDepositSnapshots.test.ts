import { buildGeneratedMonthEndSnapshot, getMissingCompletedSnapshotMonths } from "@/src/domain/calculations";
import { cashEntriesWithFixedDepositLegs, fixedDepositValue } from "@/src/domain/fixedDeposits";
import { calculateProgressPortfolio } from "@/src/features/progress/progressSnapshotModel";
import { createMemoryJsonStorage } from "@/src/services/storage";
import { createPortfolioStore } from "@/src/store";
import type { Asset, CashEntry, FixedDeposit, MonthlySnapshot } from "@/src/types";

// Month-end snapshots count held fixed deposits as Debt (#763).
const now = new Date("2026-06-30T12:00:00.000Z");
const fd = (overrides: Partial<FixedDeposit> = {}): FixedDeposit => ({
  id: "fd-1", nickname: "Synthetic FD", institution: "Synthetic Bank", principal: 100000, maturityAmount: 110000,
  startDate: "2026-01-05", maturityDate: "2027-01-05", fundedFromCash: true, createdAt: "2026-01-05T00:00:00Z", ...overrides,
});
const deposit: CashEntry = { id: "dep", amount: 200000, date: "2026-01-02", label: "Deposit", purpose: "capitalContribution", type: "addition" };

function snapshotFor(month: string, deposits: FixedDeposit[], cash: CashEntry[] = [deposit]) {
  const cashEntries = deposits.reduce<CashEntry[]>((entries, item) => cashEntriesWithFixedDepositLegs(entries, item.id, item), cash);
  const result = buildGeneratedMonthEndSnapshot({
    assets: [], cashEntries, existingSnapshots: [], fixedDeposits: deposits, historicalQuotes: {}, now,
    openingPositions: [], quoteCache: {}, targetMonth: month, trades: [],
  });
  if (!result.snapshot) throw new Error(result.warnings.join("; "));
  return result.snapshot;
}

describe("Fixed deposits in month-end snapshots (#763)", () => {
  it("counts a deposit paid from Cash as Debt and invested, with only the Cash deposit as new money", () => {
    const value = fixedDepositValue(fd(), "2026-01-31");
    const accrued = value.status === "accruing" ? value.value : NaN;
    const snapshot = snapshotFor("2026-01", [fd()]);
    expect(accrued).toBeGreaterThan(100000);
    expect(snapshot).toMatchObject({
      cashValue: 100000, debtValue: accrued, investedValue: 100000, monthlyInvestment: 100000,
      portfolioValue: Number((100000 + accrued).toFixed(2)),
      performanceBasis: { status: "complete", netExternalFlow: 200000 },
    });
  });

  it("counts a deposit not paid from Cash as new money in the month it starts", () => {
    const snapshot = snapshotFor("2026-01", [fd({ fundedFromCash: false })]);
    expect(snapshot.cashValue).toBe(200000);
    expect(snapshot.performanceBasis).toMatchObject({ status: "complete", netExternalFlow: 300000 });
    // Only the next month's flows count then: none.
    expect(snapshotFor("2026-02", [fd({ fundedFromCash: false })]).performanceBasis).toMatchObject({ netExternalFlow: 0 });
  });

  it("keeps a payout into Cash inside the portfolio", () => {
    const closed = fd({ closure: { kind: "early", date: "2026-03-10", amountReceived: 102000, toCash: true } });
    const snapshot = snapshotFor("2026-03", [closed]);
    expect(snapshot).toMatchObject({ cashValue: 202000, debtValue: 0, investedValue: 0, monthlyInvestment: 0,
      performanceBasis: { netExternalFlow: 0 } });
  });

  it("counts a payout not into Cash as money taken out", () => {
    const closed = fd({ closure: { kind: "early", date: "2026-03-10", amountReceived: 102000, toCash: false } });
    const snapshot = snapshotFor("2026-03", [closed]);
    expect(snapshot).toMatchObject({ cashValue: 100000, debtValue: 0, performanceBasis: { netExternalFlow: -102000 } });
  });

  it("values a matured deposit awaiting its payout at the maturity amount", () => {
    const short = fd({ maturityDate: "2026-02-05", maturityAmount: 101000 });
    expect(snapshotFor("2026-03", [short])).toMatchObject({ debtValue: 101000, investedValue: 100000 });
  });

  it("starts history at the earliest deposit when it is the only record", () => {
    expect(getMissingCompletedSnapshotMonths({ cashEntries: [], existingSnapshots: [], fixedDeposits: [fd({ fundedFromCash: false })],
      now, openingPositions: [], trades: [] })).toEqual(["2026-01", "2026-02", "2026-03", "2026-04", "2026-05"]);
    expect(snapshotFor("2026-02", [fd({ fundedFromCash: false })], [])).toMatchObject({ cashValue: 0, investedValue: 100000 });
  });

  it("leaves out a deposit that starts after the month", () => {
    expect(snapshotFor("2026-01", [fd({ startDate: "2026-02-03", maturityDate: "2027-02-03" })])).toMatchObject({
      cashValue: 200000, debtValue: 0, investedValue: 0, monthlyInvestment: 0,
    });
  });
});

describe("Saved automatic snapshots after a backdated deposit (#763)", () => {
  const stock = {
    assetClass: "stock", currency: "INR", exchange: "NSE", id: "asset-1", instrumentType: "stock",
    name: "Stock", sectorType: "other", symbol: "STK", ticker: "STK.NS",
  } as Asset;
  const opening = {
    assetId: stock.id, averageCostPrice: 100, date: "2026-01-05", id: "op", quantity: 10,
    manualValuation: { asOf: "2026-01-05T10:00:00.000Z", currency: "INR", price: 100, provenance: "user", source: "manual" },
  };
  const monthValue = (snapshots: MonthlySnapshot[], month: string) => snapshots.find((item) => item.month === month);

  it("refreshes saved months from the deposit's start, and again when it is deleted", () => {
    const store = createPortfolioStore({ now: () => now, storage: createMemoryJsonStorage() });
    store.getState().addAsset(stock);
    store.getState().addOpeningPosition(opening as never);
    store.getState().correctOpeningPosition({ ...opening, quantity: 11 } as never);
    expect(store.getState().monthlySnapshots).toHaveLength(5);

    expect(store.getState().saveFixedDeposit({ id: "fd-1", nickname: "Synthetic FD", institution: "Synthetic Bank",
      principal: 50000, maturityAmount: 55000, startDate: "2026-03-02", maturityDate: "2027-03-02", fundedFromCash: false }).status).toBe("applied");
    const saved = store.getState().monthlySnapshots;
    expect(monthValue(saved, "2026-02")).toMatchObject({ debtValue: 0, investedValue: 1100 });
    expect(monthValue(saved, "2026-03")).toMatchObject({ investedValue: 51100, monthlyInvestment: 50000,
      performanceBasis: { netExternalFlow: 50000 } });
    expect(monthValue(saved, "2026-05")?.debtValue).toBeGreaterThan(50000);

    expect(store.getState().deleteFixedDeposit("fd-1").status).toBe("applied");
    expect(monthValue(store.getState().monthlySnapshots, "2026-05")).toMatchObject({ debtValue: 0, investedValue: 1100 });
  });
});

describe("Progress today with a fixed deposit (#763)", () => {
  it("counts a held deposit in the value, invested amount, this month's investment and Debt allocation", () => {
    const today = new Date("2026-03-20T12:00:00.000Z");
    const held = fd({ startDate: "2026-03-02", maturityDate: "2027-03-02", fundedFromCash: false });
    const result = calculateProgressPortfolio({ assets: [], cashEntries: [deposit], fixedDeposits: [held], openingPositions: [],
      ppfAccounts: [], ppfLedgerEntries: [], quoteCache: {}, trades: [] }, today, "2026-03-20");
    const value = fixedDepositValue(held, "2026-03-20");
    const accrued = value.status === "accruing" ? value.value : NaN;
    expect(result).toMatchObject({ hasData: true, totalInvested: 100000, portfolioValue: Number((200000 + accrued).toFixed(2)) });
    expect(result.monthlyMetrics.invested).toBe(100000);
    expect(result.allocation).toEqual(expect.arrayContaining([expect.objectContaining({ assetClass: "debt", value: accrued })]));
  });
});
