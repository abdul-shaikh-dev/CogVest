import { fixedDepositValue, type FixedDepositField } from "@/src/domain/fixedDeposits";
import { formatDate } from "@/src/domain/formatters";
import type { FixedDepositResult, FixedDepositDeletionResult } from "@/src/store";
import type { FixedDeposit } from "@/src/types";

import type { FixedDepositFormErrors } from "./fixedDepositForm";

export type FixedDepositRowView = {
  /** The value shown: accrued or due while held, the amount received once closed, none before it starts. */
  amount: number | null;
  status: string;
  needsClosure: boolean;
  held: boolean;
};

/** How a deposit reads in a list on `today` (YYYY-MM-DD). */
export function fixedDepositRowView(deposit: FixedDeposit, today: string): FixedDepositRowView {
  const valuation = fixedDepositValue(deposit, today);
  switch (valuation.status) {
    case "not-started":
      return { amount: null, status: `Starts ${formatDate(deposit.startDate)}`, needsClosure: false, held: false };
    case "accruing":
      return { amount: valuation.value, status: `Accrued per receipt · matures ${formatDate(deposit.maturityDate)}`, needsClosure: false, held: true };
    case "matured":
      return { amount: valuation.value, status: `Matured ${formatDate(deposit.maturityDate)} · record the payout`, needsClosure: true, held: true };
    case "closed":
      return {
        amount: valuation.amountReceived,
        status: `${deposit.closure?.kind === "early" ? "Closed early" : "Paid out"} ${formatDate(valuation.closedOn)}`,
        needsClosure: false,
        held: false,
      };
  }
}

/** Held deposits first, by maturity; then closed ones, latest first. */
export function sortFixedDeposits(deposits: readonly FixedDeposit[], today: string) {
  const held = (deposit: FixedDeposit) => fixedDepositRowView(deposit, today).held;
  return [...deposits].sort((a, b) => {
    if (held(a) !== held(b)) return held(a) ? -1 : 1;
    if (held(a)) return a.maturityDate < b.maturityDate ? -1 : a.maturityDate > b.maturityDate ? 1 : a.id < b.id ? -1 : 1;
    const closedA = a.closure?.date ?? a.startDate;
    const closedB = b.closure?.date ?? b.startDate;
    return closedA > closedB ? -1 : closedA < closedB ? 1 : a.id < b.id ? -1 : 1;
  });
}

/** A rejected save or delete, as a message and any field errors. */
export function fixedDepositFailure(result: Exclude<FixedDepositResult | FixedDepositDeletionResult, { status: "applied" }>): {
  message: string;
  errors: FixedDepositFormErrors;
} {
  switch (result.reason) {
    case "insufficientCash":
      return {
        message: `Cash would go below zero on ${formatDate(result.date)}. Record the Cash it came from first, or choose "No" for paid from Cash.`,
        errors: {},
      };
    case "limit":
      return { message: "CogVest keeps up to 200 fixed deposits. Delete a closed one to add another.", errors: {} };
    case "notFound":
      return { message: "This fixed deposit was already removed.", errors: {} };
    case "invalidEntry": {
      const errors: FixedDepositFormErrors = {};
      for (const [field, message] of Object.entries(result.problems) as Array<[FixedDepositField, string]>) {
        if (field === "closure") errors[/amount/u.test(message) ? "amountReceived" : "closureDate"] = message;
        else errors[field] = message;
      }
      return { message: "Check the highlighted fields.", errors };
    }
  }
}
