import {
  buildFixedDepositInput,
  closingDraft,
  draftFromFixedDeposit,
  emptyFixedDepositDraft,
  type FixedDepositDraft,
} from "../fixedDepositForm";

const today = "2026-11-30";
const filled = (overrides: Partial<FixedDepositDraft> = {}): FixedDepositDraft => ({
  ...emptyFixedDepositDraft(),
  nickname: "Synthetic FD",
  institution: "Synthetic Bank",
  principal: "1,00,000",
  maturityAmount: "121000.50",
  startDate: "2025-01-01",
  maturityDate: "2027-01-01",
  ...overrides,
});

describe("fixed deposit form (#763)", () => {
  it("builds the store input, paid from Cash by default", () => {
    expect(buildFixedDepositInput(filled({ ratePercent: "7.1", notes: "  Receipt in drawer " }), { id: "fd-1", today })).toEqual({
      ok: true,
      input: {
        id: "fd-1", nickname: "Synthetic FD", institution: "Synthetic Bank", principal: 100000, maturityAmount: 121000.5,
        startDate: "2025-01-01", maturityDate: "2027-01-01", ratePercent: 7.1, fundedFromCash: true, notes: "Receipt in drawer",
      },
    });
  });

  it("reports problems by field", () => {
    const result = buildFixedDepositInput(filled({ nickname: "", principal: "abc", maturityDate: "", ratePercent: "7%" }), { id: "fd-1", today });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(Object.keys(result.errors).sort()).toEqual(["maturityDate", "nickname", "principal", "ratePercent"].sort());
  });

  it("puts closure problems on the date or the amount", () => {
    const early = buildFixedDepositInput(filled({ closure: "early", closureDate: "2026-12-05", amountReceived: "100" }), { id: "fd-1", today });
    expect(early).toMatchObject({ ok: false, errors: { closureDate: expect.any(String) } });
    const noAmount = buildFixedDepositInput(filled({ closure: "early", closureDate: "2026-06-01", amountReceived: "" }), { id: "fd-1", today });
    expect(noAmount).toMatchObject({ ok: false, errors: { amountReceived: expect.any(String) } });
  });

  it("round-trips a closed deposit through its draft", () => {
    const input = {
      id: "fd-1", nickname: "Synthetic FD", institution: "Synthetic Bank", principal: 100000, maturityAmount: 107100,
      startDate: "2025-01-01", maturityDate: "2026-01-01", fundedFromCash: false,
      closure: { kind: "matured" as const, date: "2026-01-03", amountReceived: 107100, toCash: false },
    };
    const draft = draftFromFixedDeposit({ ...input, createdAt: "2026-01-01T00:00:00.000Z" });
    expect(buildFixedDepositInput(draft, { id: "fd-1", today })).toEqual({ ok: true, input });
  });

  it("prefills a payout: matured on the maturity date, or early today", () => {
    expect(closingDraft(filled({ maturityDate: "2026-06-01" }), today)).toMatchObject({
      closure: "matured", closureDate: "2026-06-01", amountReceived: "121000.50", toCash: "yes",
    });
    expect(closingDraft(filled(), today)).toMatchObject({ closure: "early", closureDate: today, amountReceived: "" });
  });
});
