import { formatLocalCalendarDate } from "@/src/domain/dates";
import {
  cashEntriesWithFixedDepositLegs,
  fixedDepositFieldProblems,
  maxFixedDeposits,
} from "@/src/domain/fixedDeposits";
import { normalizeMoney } from "@/src/domain/precision";
import type { FixedDeposit } from "@/src/types";

import type { StoreContext } from "./storeContext";
import type { FixedDepositInput, PortfolioStoreState } from "./storeTypes";
import { persistPortfolioTransition } from "./persistence";
import { refreshSnapshotsForChange } from "./recordValidation";
import { manualCashShortfall } from "./tradeRules";

type FixedDepositActions = Pick<PortfolioStoreState, "deleteFixedDeposit" | "saveFixedDeposit">;

function normalized(input: FixedDepositInput, createdAt: string): FixedDeposit {
  const notes = input.notes?.trim();
  return {
    id: input.id,
    nickname: input.nickname.trim(),
    institution: input.institution.trim(),
    principal: normalizeMoney(input.principal),
    maturityAmount: normalizeMoney(input.maturityAmount),
    startDate: input.startDate,
    maturityDate: input.maturityDate,
    ...(input.ratePercent === undefined ? {} : { ratePercent: input.ratePercent }),
    fundedFromCash: input.fundedFromCash,
    ...(input.closure ? { closure: { ...input.closure, amountReceived: normalizeMoney(input.closure.amountReceived) } } : {}),
    ...(notes ? { notes } : {}),
    createdAt,
  };
}

/**
 * Fixed deposits (#763). A deposit and the Cash legs it owns are written in
 * one save: paid from Cash takes the principal out on the start date, and a
 * closure into Cash brings the amount received back.
 */
export function createFixedDepositActions({ get, now, set, storage }: StoreContext): FixedDepositActions {
  function write(state: PortfolioStoreState, fixedDeposits: FixedDeposit[], depositId: string, deposit: FixedDeposit | undefined) {
    const cashEntries = cashEntriesWithFixedDepositLegs(state.cashEntries, depositId, deposit);
    const shortfallDate = manualCashShortfall(state.cashEntries, cashEntries);
    if (shortfallDate) return { status: "rejected" as const, reason: "insufficientCash" as const, date: shortfallDate };
    const history = refreshSnapshotsForChange({ cashEntries, fixedDeposits, now: now(), state });
    const transition = history
      ? { cashEntries, fixedDeposits, monthlySnapshots: history.monthlySnapshots }
      : { cashEntries, fixedDeposits };
    persistPortfolioTransition(storage, state, transition);
    set(transition);
    return undefined;
  }

  return {
    saveFixedDeposit: (input) => {
      const state = get();
      const currentDate = now();
      const existing = state.fixedDeposits.find((item) => item.id === input.id);
      if (!existing && state.fixedDeposits.length >= maxFixedDeposits) return { status: "rejected", reason: "limit" };
      const deposit = normalized(input, existing?.createdAt ?? currentDate.toISOString());
      const problems = fixedDepositFieldProblems(deposit, formatLocalCalendarDate(currentDate));
      if (Object.keys(problems).length) return { status: "rejected", reason: "invalidEntry", problems };
      const fixedDeposits = existing
        ? state.fixedDeposits.map((item) => (item.id === deposit.id ? deposit : item))
        : [...state.fixedDeposits, deposit];
      const rejected = write(state, fixedDeposits, deposit.id, deposit);
      return rejected ?? { status: "applied", deposit };
    },
    deleteFixedDeposit: (depositId) => {
      const state = get();
      if (!state.fixedDeposits.some((item) => item.id === depositId)) return { status: "rejected", reason: "notFound" };
      const fixedDeposits = state.fixedDeposits.filter((item) => item.id !== depositId);
      return write(state, fixedDeposits, depositId, undefined) ?? { status: "applied" };
    },
  };
}
