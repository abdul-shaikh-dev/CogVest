import { cashEntriesWithFixedDepositLegs } from "@/src/domain/fixedDeposits";
import { buildWholePortfolioXirrInput, measurementEvidenceDigest, type WholePortfolioXirrInput } from "@/src/domain/wholePortfolioXirr";
import { buildInvestmentsXirrInput, type InvestmentsXirrInput } from "@/src/domain/xirrInputs";
import { summariseXirr } from "@/src/domain/xirrSummary";
import type { CashEntry, FixedDeposit, MeasurementBasis } from "@/src/types";

// Every scenario turns 10,000 deposited on 1 Jan 2025 into 11,000 on 1 Jan 2026: exactly 10% a year.
const endDate = "2026-01-01";
const empty: InvestmentsXirrInput = {
  assets: [], trades: [], openingPositions: [], quotes: {}, distributions: [], distributionCoverage: [],
  ppfAccounts: [], ppfLedgerEntries: [], epf: { accounts: [], events: [] }, futuresAccounts: [], fixedDeposits: [], cashEntries: [],
  endDate, today: endDate,
};
const inception: MeasurementBasis = { startDate: "2025-01-01", kind: "inception", openingValueInr: null, openingBreakdown: [],
  confirmedAt: "2025-01-01T00:00:00Z", evidenceDigest: null };

const fd = (overrides: Partial<FixedDeposit> = {}): FixedDeposit => ({
  id: "fd-1", nickname: "Synthetic FD", institution: "Synthetic Bank", principal: 10000, maturityAmount: 11000,
  startDate: "2025-01-01", maturityDate: endDate, fundedFromCash: false, createdAt: "2025-01-01T00:00:00Z", ...overrides,
});
const deposit: CashEntry = { id: "dep", amount: 10000, date: "2025-01-01", label: "Deposit", purpose: "capitalContribution", type: "addition" };

function investments(overrides: Partial<InvestmentsXirrInput>) {
  return summariseXirr(buildInvestmentsXirrInput({ ...empty, ...overrides }));
}

/** A whole-portfolio input whose Cash holds the deposit and the FD's own Cash legs. */
function whole(deposits: FixedDeposit[], overrides: Partial<WholePortfolioXirrInput> = {}): WholePortfolioXirrInput {
  const cashEntries = deposits.reduce<CashEntry[]>((entries, item) => cashEntriesWithFixedDepositLegs(entries, item.id, item),
    deposits.some((item) => item.fundedFromCash) ? [deposit] : []);
  return { ...empty, fixedDeposits: deposits, cashEntries, basis: inception, ...overrides };
}

function rate(summary: ReturnType<typeof summariseXirr>) {
  if (summary.status !== "rate") throw new Error(JSON.stringify(summary));
  return summary;
}

describe("Fixed deposit XIRR (#763)", () => {
  describe("Investments", () => {
    it("measures a matured deposit from its principal to its maturity amount", () => {
      const summary = rate(investments({ fixedDeposits: [fd()] }));
      expect(summary.rate).toBeCloseTo(0.1, 9);
      expect(summary.flows.map((flow) => [flow.date, flow.amountInr])).toEqual([["2025-01-01", "-10000"], [endDate, "11000"]]);
      expect(summary.notes).toEqual([]);
    });

    it("values a deposit part-way through its term as accrued per the receipt, and says so", () => {
      const summary = rate(investments({ fixedDeposits: [fd({ maturityAmount: 12100, maturityDate: "2027-01-01" })] }));
      expect(summary.rate).toBeCloseTo(0.1, 6);
      expect(summary.notes).toEqual(["1 fixed deposit is valued at interest accrued per the receipt, an estimate until it matures."]);
    });

    it("counts the amount received on the closing date, wherever it went", () => {
      const closed = fd({ maturityDate: "2027-01-01", maturityAmount: 12100,
        closure: { kind: "early", date: endDate, amountReceived: 11000, toCash: true } });
      const summary = rate(investments({ fixedDeposits: [closed] }));
      expect(summary.rate).toBeCloseTo(0.1, 9);
      expect(summary.flows.map((flow) => [flow.date, flow.amountInr, flow.id])).toEqual([
        ["2025-01-01", "-10000", "fd:fd-1:open"], [endDate, "11000", "fd:fd-1:close"],
      ]);
    });

    it("leaves out a deposit that starts after the end date", () => {
      const result = buildInvestmentsXirrInput({ ...empty, fixedDeposits: [fd({ startDate: "2026-02-01", maturityDate: "2027-02-01" })] });
      expect(result).toEqual({ status: "unavailable", reasons: [{ assetId: "portfolio", reason: "no-assets" }] });
    });

    it("sees a deposit as the only investment", () => {
      const result = buildInvestmentsXirrInput({ ...empty, fixedDeposits: [fd()] });
      expect(result.status === "ready" && result.includedAssetIds).toEqual(["fd:fd-1"]);
    });
  });

  describe("Whole portfolio", () => {
    it("keeps a deposit paid from Cash inside the portfolio: only the Cash deposit is money in", () => {
      const summary = rate(summariseXirr(buildWholePortfolioXirrInput(whole([fd({ fundedFromCash: true })]))));
      expect(summary.rate).toBeCloseTo(0.1, 9);
      expect(summary.flows.map((flow) => [flow.amountInr, flow.source])).toEqual([["-10000", "cash"], ["11000", "terminal"]]);
    });

    it("counts a deposit not paid from Cash as new money on its start date", () => {
      const summary = rate(summariseXirr(buildWholePortfolioXirrInput(whole([fd()]))));
      expect(summary.rate).toBeCloseTo(0.1, 9);
      expect(summary.flows.map((flow) => [flow.date, flow.amountInr, flow.source])).toEqual([
        ["2025-01-01", "-10000", "account"], [endDate, "11000", "terminal"],
      ]);
    });

    it("keeps a payout into Cash inside the portfolio, where Cash then holds it", () => {
      const closed = fd({ fundedFromCash: true, closure: { kind: "matured", date: endDate, amountReceived: 11000, toCash: true } });
      const summary = rate(summariseXirr(buildWholePortfolioXirrInput(whole([closed]))));
      expect(summary.rate).toBeCloseTo(0.1, 9);
      expect(summary.flows.map((flow) => [flow.amountInr, flow.source])).toEqual([["-10000", "cash"], ["11000", "terminal"]]);
    });

    it("counts a payout not into Cash as money taken out on the closing date", () => {
      const closed = fd({ fundedFromCash: true, closure: { kind: "matured", date: endDate, amountReceived: 11000, toCash: false } });
      const summary = rate(summariseXirr(buildWholePortfolioXirrInput(whole([closed]))));
      expect(summary.rate).toBeCloseTo(0.1, 9);
      expect(summary.flows.map((flow) => [flow.amountInr, flow.source, flow.id])).toEqual([
        ["-10000", "cash", "dep"], ["11000", "account", "fd:fd-1:close"],
      ]);
    });

    it("blocks a lifetime start after a deposit, naming it", () => {
      const result = buildWholePortfolioXirrInput(whole([fd({ startDate: "2024-06-01" })]));
      expect(result).toEqual({ status: "unavailable", reasons: [{ assetId: "portfolio", reason: "records-before-start",
        earliest: { label: "fixed deposit", date: "2024-06-01" } }] });
    });

    it("leaves a deposit held at an opening-value start inside that value", () => {
      const held = fd({ maturityAmount: 12100, maturityDate: "2027-01-01" });
      const records = whole([held]);
      const basis: MeasurementBasis = { startDate: "2025-01-01", kind: "openingValue", openingValueInr: 10000,
        openingBreakdown: [{ label: "FD", valueInr: 10000 }], confirmedAt: "2025-01-01T00:00:00Z",
        evidenceDigest: measurementEvidenceDigest(records, "2025-01-01") };
      const summary = rate(summariseXirr(buildWholePortfolioXirrInput({ ...records, basis })));
      expect(summary.rate).toBeCloseTo(0.1, 6);
      expect(summary.flows.map((flow) => flow.source)).toEqual(["opening", "terminal"]);
    });

    it("asks to reconfirm an opening-value start when a deposit before it changes", () => {
      const records = whole([fd()]);
      const basis: MeasurementBasis = { startDate: "2025-06-30", kind: "openingValue", openingValueInr: 10500,
        openingBreakdown: [{ label: "FD", valueInr: 10500 }], confirmedAt: "2025-06-30T00:00:00Z",
        evidenceDigest: measurementEvidenceDigest(records, "2025-06-30") };
      const changed = whole([fd({ principal: 9000 })]);
      const summary = summariseXirr(buildWholePortfolioXirrInput({ ...changed, basis }));
      expect(summary.status === "rate" && summary.notes).toContain("Records before your start date changed after you confirmed it.");
    });
  });
});
