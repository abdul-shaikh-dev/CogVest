import {
  isFutureCalendarDate,
  parseCalendarDate,
} from "@/src/domain/dates";
import type {
  CashEntry,
  CashEntryPurpose,
  CashEntryType,
} from "@/src/types";
import { normalizeMoney } from "@/src/domain/precision";
import { parseDecimalInput } from "@/src/domain/decimalInput";

export type ManualCashPurpose = Extract<
  CashEntryPurpose,
  "capitalContribution" | "legacyUncategorized"
>;

export type CashEntryFormErrors = Partial<
  Record<"amount" | "date" | "label" | "save", string>
>;

export type CashEntryFormValues = {
  amount: string;
  date: string;
  label: string;
  notes: string;
  purpose: ManualCashPurpose;
  type: CashEntryType;
};

export function isLinkedCashEntry(entry: CashEntry) {
  return (
    Boolean(entry.linkedTradeId) ||
    Boolean(entry.linkedFutures) ||
    Boolean(entry.linkedEpf) ||
    Boolean(entry.linkedDistributionId) ||
    Boolean(entry.linkedPpf) ||
    Boolean(entry.linkedFixedDeposit) ||
    entry.purpose === "distribution" ||
    entry.purpose === "ppfTransfer" ||
    entry.purpose === "fixedDepositTransfer" ||
    entry.purpose === "epfTransfer" ||
    entry.purpose === "futuresTransfer" ||
    entry.purpose === "purchaseFunding" ||
    entry.purpose === "saleProceeds"
  );
}

export function validateCashEntryForm({
  amount,
  date,
  label,
  now,
}: Pick<CashEntryFormValues, "amount" | "date" | "label"> & {
  now: Date;
}) {
  const errors: CashEntryFormErrors = {};
  const trimmedAmount = amount.trim();
  const parsedAmount = parseDecimalInput(trimmedAmount);

  if (!Number.isFinite(parsedAmount)) {
    errors.amount = "Amount must be a valid number.";
  } else if (parsedAmount <= 0) {
    errors.amount = "Amount must be greater than zero.";
  } else if (normalizeMoney(parsedAmount) === 0) {
    errors.amount = "Amount precision is limited to paise.";
  }

  if (label.trim().length === 0) {
    errors.label = "Label is required.";
  }

  if (date.trim().length === 0) {
    errors.date = "Date is required.";
  } else if (!parseCalendarDate(date)) {
    errors.date = "Date must be valid.";
  } else if (isFutureCalendarDate(date, now)) {
    errors.date = "Date cannot be in the future.";
  }

  return {
    errors,
    parsedAmount: Number.isFinite(parsedAmount)
      ? normalizeMoney(parsedAmount)
      : parsedAmount,
  };
}
