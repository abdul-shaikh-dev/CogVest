import {
  cashEntriesWithFixedDepositLegs,
  fixedDepositCashLegs,
  fixedDepositCashLinkProblems,
  fixedDepositFieldProblems,
  fixedDepositsProblems,
  fixedDepositValue,
  summarizeFixedDeposits,
} from "@/src/domain/fixedDeposits";
import type { CashEntry, FixedDeposit } from "@/src/types";

const today = "2026-11-30";
const fd = (overrides: Partial<FixedDeposit> = {}): FixedDeposit => ({
  id: "fd-1",
  nickname: "Synthetic FD",
  institution: "Synthetic Bank",
  principal: 100000,
  maturityAmount: 121000,
  startDate: "2025-01-01",
  maturityDate: "2027-01-01",
  fundedFromCash: false,
  createdAt: "2025-01-01T10:00:00.000Z",
  ...overrides,
});

describe("fixed deposit value (#763)", () => {
  it("accrues from the principal to the receipt's maturity amount at a constant rate", () => {
    const deposit = fd();
    expect(fixedDepositValue(deposit, "2024-12-31")).toEqual({ status: "not-started" });
    expect(fixedDepositValue(deposit, "2025-01-01")).toEqual({ status: "accruing", value: 100000, invested: 100000 });
    // 365 of 730 days: half the term, so the square root of 1.21.
    expect(fixedDepositValue(deposit, "2026-01-01")).toEqual({ status: "accruing", value: 110000, invested: 100000 });
    expect(fixedDepositValue(deposit, "2027-01-01")).toEqual({ status: "matured", value: 121000, invested: 100000 });
    expect(fixedDepositValue(deposit, "2030-01-01")).toEqual({ status: "matured", value: 121000, invested: 100000 });
  });

  it("rounds to paise and never passes the maturity amount", () => {
    const deposit = fd({ principal: 1000.01, maturityAmount: 1000.03, maturityDate: "2025-01-04" });
    const values = ["2025-01-01", "2025-01-02", "2025-01-03"].map((date) => fixedDepositValue(deposit, date));
    for (const value of values) {
      if (value.status !== "accruing") throw new Error("expected accruing");
      expect(Math.round(value.value * 100) / 100).toBe(value.value);
      expect(value.value).toBeLessThanOrEqual(1000.03);
      expect(value.value).toBeGreaterThanOrEqual(1000.01);
    }
  });

  it("stays at the principal when the maturity amount equals it", () => {
    expect(fixedDepositValue(fd({ maturityAmount: 100000 }), "2026-06-15")).toMatchObject({ value: 100000 });
  });

  it("counts a leap day in the term", () => {
    const deposit = fd({ startDate: "2024-02-28", maturityDate: "2024-03-01", principal: 100, maturityAmount: 104.04 });
    // Day 1 of 2 (29 February exists): the square root of 1.0404.
    expect(fixedDepositValue(deposit, "2024-02-29")).toMatchObject({ value: 102 });
  });

  it("is not held from its closure date; the amount received is final", () => {
    const deposit = fd({ closure: { kind: "early", date: "2026-03-01", amountReceived: 108500, toCash: false } });
    expect(fixedDepositValue(deposit, "2026-02-28").status).toBe("accruing");
    expect(fixedDepositValue(deposit, "2026-03-01")).toEqual({ status: "closed", amountReceived: 108500, closedOn: "2026-03-01" });
  });

  it("sums held deposits and lists matured ones awaiting closure", () => {
    const summary = summarizeFixedDeposits([
      fd(),
      fd({ id: "fd-2", startDate: "2023-01-01", maturityDate: "2024-01-01", principal: 50000, maturityAmount: 53500 }),
      fd({ id: "fd-3", closure: { kind: "early", date: "2025-06-01", amountReceived: 101000, toCash: false } }),
      fd({ id: "fd-4", startDate: "2026-12-01", maturityDate: "2027-12-01" }),
    ], "2026-01-01");
    expect(summary).toEqual({ value: 163500, invested: 150000, awaitingClosure: ["fd-2"], heldCount: 2 });
  });
});

describe("fixed deposit rules (#763)", () => {
  it("accepts a valid deposit", () => {
    expect(fixedDepositFieldProblems(fd(), today)).toEqual({});
    expect(fixedDepositFieldProblems(fd({ ratePercent: 7.25, notes: "Receipt in the drawer" }), today)).toEqual({});
  });

  it.each([
    [{ nickname: " " }, "nickname"],
    [{ institution: "x".repeat(81) }, "institution"],
    [{ principal: 0 }, "principal"],
    [{ principal: 100.001 }, "principal"],
    [{ principal: Number.NaN }, "principal"],
    [{ maturityAmount: 99999 }, "maturityAmount"],
    [{ maturityAmount: 1000001 }, "maturityAmount"],
    [{ startDate: "2026-12-01", maturityDate: "2027-12-01" }, "startDate"],
    [{ startDate: "2025-02-30" }, "startDate"],
    [{ maturityDate: "2025-01-01" }, "maturityDate"],
    [{ maturityDate: "2045-01-02" }, "maturityDate"],
    [{ ratePercent: 26 }, "ratePercent"],
    [{ notes: "x".repeat(501) }, "notes"],
    [{ closure: { kind: "matured" as const, date: "2026-06-01", amountReceived: 1, toCash: false } }, "closure"],
    [{ closure: { kind: "early" as const, date: "2027-01-01", amountReceived: 1, toCash: false } }, "closure"],
    [{ closure: { kind: "early" as const, date: "2024-12-31", amountReceived: 1, toCash: false } }, "closure"],
    [{ closure: { kind: "early" as const, date: "2026-12-01", amountReceived: 1, toCash: false } }, "closure"],
    [{ closure: { kind: "early" as const, date: "2026-06-01", amountReceived: -1, toCash: false } }, "closure"],
  ])("rejects %j as a %s problem", (overrides, field) => {
    expect(Object.keys(fixedDepositFieldProblems(fd(overrides as Partial<FixedDeposit>), today))).toContain(field);
  });

  it("allows a 20-year term and a matured closure on the maturity date", () => {
    expect(fixedDepositFieldProblems(fd({ maturityDate: "2045-01-01" }), today)).toEqual({});
    expect(fixedDepositFieldProblems(fd({ startDate: "2024-01-01", maturityDate: "2026-01-01",
      closure: { kind: "matured", date: "2026-01-01", amountReceived: 121000, toCash: true } }), today)).toEqual({});
  });

  it("rejects duplicate IDs and too many deposits", () => {
    expect(fixedDepositsProblems([fd(), fd()], today)).toEqual(["fd-1: duplicate fixed deposit"]);
    expect(fixedDepositsProblems(Array.from({ length: 201 }, (_, index) => fd({ id: `fd-${index}` })), today)[0]).toMatch(/At most 200/u);
  });
});

describe("fixed deposit Cash legs (#763)", () => {
  const closed = fd({
    fundedFromCash: true,
    startDate: "2024-01-01", maturityDate: "2026-01-01",
    closure: { kind: "matured", date: "2026-01-02", amountReceived: 121000, toCash: true },
  });

  it("owns a withdrawal when paid from Cash and an addition when received into Cash", () => {
    expect(fixedDepositCashLegs(closed)).toEqual([
      expect.objectContaining({ id: "fd:fd-1:open", type: "withdrawal", amount: 100000, date: "2024-01-01", purpose: "fixedDepositTransfer", linkedFixedDeposit: { depositId: "fd-1", leg: "open" } }),
      expect.objectContaining({ id: "fd:fd-1:close", type: "addition", amount: 121000, date: "2026-01-02", purpose: "fixedDepositTransfer", linkedFixedDeposit: { depositId: "fd-1", leg: "close" } }),
    ]);
    expect(fixedDepositCashLegs(fd())).toEqual([]);
  });

  it("replaces a deposit's legs and leaves other Cash entries alone", () => {
    const other: CashEntry = { id: "cash", amount: 5, date: "2024-01-01", label: "Synthetic", purpose: "capitalContribution", type: "addition" };
    const withLegs = cashEntriesWithFixedDepositLegs([other], "fd-1", closed);
    expect(withLegs.map((entry) => entry.id)).toEqual(["cash", "fd:fd-1:open", "fd:fd-1:close"]);
    expect(cashEntriesWithFixedDepositLegs(withLegs, "fd-1", undefined)).toEqual([other]);
  });

  it("reports legs that are missing, changed, extra or mislinked", () => {
    const legs = fixedDepositCashLegs(closed);
    expect(fixedDepositCashLinkProblems([closed], legs)).toEqual([]);
    expect(fixedDepositCashLinkProblems([closed], legs.slice(0, 1))).toEqual(["fd:fd-1:close: FD Cash leg is missing"]);
    expect(fixedDepositCashLinkProblems([closed], [{ ...legs[0], amount: 99999 }, legs[1]])).toEqual(["fd:fd-1:open: FD Cash leg differs from its deposit"]);
    expect(fixedDepositCashLinkProblems([], legs)).toHaveLength(2);
    expect(fixedDepositCashLinkProblems([closed], [{ ...legs[0], linkedPpf: { accountId: "a", entryId: "b" } }, legs[1]])).toEqual(["fd:fd-1:open: FD Cash leg has another link"]);
    expect(fixedDepositCashLinkProblems([closed], [{ ...legs[0], purpose: "withdrawal" }, legs[1]])[0]).toMatch(/needs both/u);
  });
});
