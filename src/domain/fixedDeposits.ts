import { decimal, FinancialDecimal, normalizeMoney, sumFinancialValues } from "@/src/domain/precision";
import type { CashEntry, FixedDeposit } from "@/src/types";

/**
 * Cumulative fixed deposits (#763). Pure rules: which records are valid, what
 * a deposit is worth on a date, and the Cash legs it owns. See
 * docs/roadmap/fixed-deposits-contract.md.
 */

export const maxFixedDeposits = 200;
const maxPrincipalInr = 1_000_000_000;
const maxMaturityMultiple = 10;
const maxTermYears = 20;
const maxRatePercent = 25;
const earliestStartDate = "1990-01-01";

const datePattern = /^\d{4}-\d{2}-\d{2}$/u;
const dayMs = 24 * 60 * 60 * 1000;

function utcDay(value: string) {
  if (!datePattern.test(value)) return Number.NaN;
  const [year, month, day] = value.split("-").map(Number);
  const time = Date.UTC(year, month - 1, day);
  const check = new Date(time);
  // Rejects 2026-02-30 and similar.
  return check.getUTCFullYear() === year && check.getUTCMonth() === month - 1 && check.getUTCDate() === day ? time : Number.NaN;
}

export function isFixedDepositDate(value: string) {
  return Number.isFinite(utcDay(value));
}

function addYears(value: string, years: number) {
  const [year, month, day] = value.split("-").map(Number);
  return `${String(year + years).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function hasAtMostTwoDecimals(value: number) {
  return decimal(value).decimalPlaces() <= 2;
}

function isMoney(value: unknown, minimum: number, maximum: number) {
  return typeof value === "number" && Number.isFinite(value) && value >= minimum && value <= maximum && hasAtMostTwoDecimals(value);
}

export type FixedDepositField =
  | "nickname" | "institution" | "principal" | "maturityAmount" | "startDate" | "maturityDate"
  | "ratePercent" | "closure" | "notes";

/** Problems with one deposit's own fields, as user-facing messages keyed by field. */
export function fixedDepositFieldProblems(deposit: FixedDeposit, today: string): Partial<Record<FixedDepositField, string>> {
  const problems: Partial<Record<FixedDepositField, string>> = {};
  const nickname = deposit.nickname.trim();
  if (nickname.length === 0 || nickname.length > 60) problems.nickname = "Enter a name of up to 60 characters.";
  const institution = deposit.institution.trim();
  if (institution.length === 0 || institution.length > 80) problems.institution = "Enter the bank, up to 80 characters.";
  if (!isMoney(deposit.principal, 0.01, maxPrincipalInr)) problems.principal = "Enter the amount deposited, in rupees and paise.";
  if (!isMoney(deposit.maturityAmount, 0.01, maxPrincipalInr * maxMaturityMultiple)) {
    problems.maturityAmount = "Enter the maturity amount from the receipt.";
  } else if (!problems.principal) {
    if (deposit.maturityAmount < deposit.principal) problems.maturityAmount = "The maturity amount can't be less than the amount deposited.";
    else if (deposit.maturityAmount > deposit.principal * maxMaturityMultiple) problems.maturityAmount = "The maturity amount is more than 10 times the deposit. Check it.";
  }
  if (!isFixedDepositDate(deposit.startDate) || deposit.startDate < earliestStartDate) problems.startDate = "Enter the date the money was deposited.";
  else if (deposit.startDate > today) problems.startDate = "The start date can't be in the future.";
  if (!isFixedDepositDate(deposit.maturityDate)) problems.maturityDate = "Enter the maturity date.";
  else if (!problems.startDate && deposit.maturityDate <= deposit.startDate) problems.maturityDate = "The maturity date must be after the start date.";
  else if (!problems.startDate && deposit.maturityDate > addYears(deposit.startDate, maxTermYears)) problems.maturityDate = "The term can be at most 20 years.";
  if (deposit.ratePercent !== undefined &&
    !(typeof deposit.ratePercent === "number" && Number.isFinite(deposit.ratePercent) && deposit.ratePercent >= 0 && deposit.ratePercent <= maxRatePercent && hasAtMostTwoDecimals(deposit.ratePercent))) {
    problems.ratePercent = "Enter a rate from 0 to 25%, or leave it empty.";
  }
  if (deposit.notes !== undefined && deposit.notes.length > 500) problems.notes = "Notes can be at most 500 characters.";
  const closure = deposit.closure;
  if (closure) {
    if (!isFixedDepositDate(closure.date)) problems.closure = "Enter the date the money was received.";
    else if (closure.date > today) problems.closure = "The closing date can't be in the future.";
    else if (!problems.startDate && closure.date < deposit.startDate) problems.closure = "The closing date can't be before the start date.";
    else if (closure.kind === "matured" && !problems.maturityDate && closure.date < deposit.maturityDate) {
      problems.closure = "A deposit closed before its maturity date is an early closure.";
    } else if (closure.kind === "early" && !problems.maturityDate && closure.date >= deposit.maturityDate) {
      problems.closure = "A deposit closed on or after its maturity date has matured.";
    } else if (!isMoney(closure.amountReceived, 0, maxPrincipalInr * maxMaturityMultiple)) {
      problems.closure = "Enter the amount received, in rupees and paise.";
    }
  }
  return problems;
}

/** Problems across all deposits; empty when the set can be stored. */
export function fixedDepositsProblems(deposits: readonly FixedDeposit[], today: string): string[] {
  const problems: string[] = [];
  if (deposits.length > maxFixedDeposits) problems.push(`At most ${maxFixedDeposits} fixed deposits`);
  const ids = new Set<string>();
  for (const deposit of deposits) {
    if (ids.has(deposit.id)) problems.push(`${deposit.id}: duplicate fixed deposit`);
    ids.add(deposit.id);
    const fields = Object.keys(fixedDepositFieldProblems(deposit, today));
    if (fields.length) problems.push(`${deposit.id}: invalid ${fields.join(", ")}`);
  }
  return problems;
}

export type FixedDepositValue =
  | { status: "not-started" }
  | { status: "accruing"; value: number; invested: number }
  | { status: "matured"; value: number; invested: number }
  | { status: "closed"; amountReceived: number; closedOn: string };

/**
 * What a deposit is worth on `date` (YYYY-MM-DD): accrued from the principal
 * toward the maturity amount at a constant rate, the maturity amount once
 * due, and nothing after it is closed.
 */
export function fixedDepositValue(deposit: FixedDeposit, date: string): FixedDepositValue {
  if (date < deposit.startDate) return { status: "not-started" };
  if (deposit.closure && date >= deposit.closure.date) {
    return { status: "closed", amountReceived: deposit.closure.amountReceived, closedOn: deposit.closure.date };
  }
  const invested = deposit.principal;
  if (date >= deposit.maturityDate) return { status: "matured", value: deposit.maturityAmount, invested };
  const termDays = (utcDay(deposit.maturityDate) - utcDay(deposit.startDate)) / dayMs;
  const elapsedDays = (utcDay(date) - utcDay(deposit.startDate)) / dayMs;
  const principal = decimal(deposit.principal);
  const growth = decimal(deposit.maturityAmount).dividedBy(principal);
  const value = principal.times(growth.pow(new FinancialDecimal(elapsedDays).dividedBy(termDays)));
  // Never past the maturity amount, whatever the rounding.
  return { status: "accruing", value: Math.min(normalizeMoney(value), deposit.maturityAmount), invested };
}

export type FixedDepositSummary = {
  /** Value of deposits held on the date, accrued or matured. */
  value: number;
  /** Principal of deposits held on the date. */
  invested: number;
  /** Held deposits past maturity that still need their closure recorded. */
  awaitingClosure: string[];
  heldCount: number;
};

export function summarizeFixedDeposits(deposits: readonly FixedDeposit[], date: string): FixedDepositSummary {
  const held = deposits
    .map((deposit) => ({ deposit, valuation: fixedDepositValue(deposit, date) }))
    .filter((item): item is { deposit: FixedDeposit; valuation: Extract<FixedDepositValue, { value: number }> } =>
      item.valuation.status === "accruing" || item.valuation.status === "matured");
  return {
    value: normalizeMoney(sumFinancialValues(held.map((item) => item.valuation.value))),
    invested: normalizeMoney(sumFinancialValues(held.map((item) => item.valuation.invested))),
    awaitingClosure: held.filter((item) => item.valuation.status === "matured").map((item) => item.deposit.id),
    heldCount: held.length,
  };
}

export function fixedDepositCashLegId(depositId: string, leg: "open" | "close") {
  return `fd:${depositId}:${leg}`;
}

/** The Cash legs a deposit owns: the withdrawal that paid for it and the addition that received it. */
export function fixedDepositCashLegs(deposit: FixedDeposit): CashEntry[] {
  const legs: CashEntry[] = [];
  if (deposit.fundedFromCash) {
    legs.push({
      amount: deposit.principal,
      date: deposit.startDate,
      id: fixedDepositCashLegId(deposit.id, "open"),
      label: `To FD · ${deposit.nickname.trim()}`,
      linkedFixedDeposit: { depositId: deposit.id, leg: "open" },
      purpose: "fixedDepositTransfer",
      type: "withdrawal",
    });
  }
  if (deposit.closure?.toCash && deposit.closure.amountReceived > 0) {
    legs.push({
      amount: deposit.closure.amountReceived,
      date: deposit.closure.date,
      id: fixedDepositCashLegId(deposit.id, "close"),
      label: `From FD · ${deposit.nickname.trim()}`,
      linkedFixedDeposit: { depositId: deposit.id, leg: "close" },
      purpose: "fixedDepositTransfer",
      type: "addition",
    });
  }
  return legs;
}

/** Cash entries with this deposit's legs replaced (or removed when `deposit` is undefined). */
export function cashEntriesWithFixedDepositLegs(cashEntries: readonly CashEntry[], depositId: string, deposit: FixedDeposit | undefined) {
  return [
    ...cashEntries.filter((entry) => entry.linkedFixedDeposit?.depositId !== depositId),
    ...(deposit ? fixedDepositCashLegs(deposit) : []),
  ];
}

/** Problems with FD Cash legs; empty when every leg matches exactly what its deposit owns. */
export function fixedDepositCashLinkProblems(deposits: readonly FixedDeposit[], cashEntries: readonly CashEntry[]): string[] {
  const problems: string[] = [];
  const expected = new Map(deposits.flatMap(fixedDepositCashLegs).map((leg) => [leg.id, leg]));
  const seen = new Set<string>();
  for (const cash of cashEntries) {
    if (cash.purpose !== "fixedDepositTransfer" && !cash.linkedFixedDeposit) continue;
    if (cash.purpose !== "fixedDepositTransfer" || !cash.linkedFixedDeposit) {
      problems.push(`${cash.id}: FD Cash leg needs both its purpose and its link`);
      continue;
    }
    if (cash.linkedTradeId || cash.linkedFutures || cash.linkedEpf || cash.linkedDistributionId || cash.linkedPpf) {
      problems.push(`${cash.id}: FD Cash leg has another link`);
    }
    const leg = expected.get(cash.id);
    if (!leg || leg.linkedFixedDeposit?.depositId !== cash.linkedFixedDeposit.depositId || leg.linkedFixedDeposit.leg !== cash.linkedFixedDeposit.leg) {
      problems.push(`${cash.id}: FD Cash leg has no matching deposit`);
      continue;
    }
    if (seen.has(cash.id)) problems.push(`${cash.id}: duplicate FD Cash leg`);
    seen.add(cash.id);
    if (cash.type !== leg.type || cash.date !== leg.date || !decimal(cash.amount).equals(leg.amount)) {
      problems.push(`${cash.id}: FD Cash leg differs from its deposit`);
    }
  }
  for (const id of expected.keys()) {
    if (!seen.has(id)) problems.push(`${id}: FD Cash leg is missing`);
  }
  return problems;
}
