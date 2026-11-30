import { parseDecimalInput } from "@/src/domain/decimalInput";
import { fixedDepositFieldProblems, type FixedDepositField } from "@/src/domain/fixedDeposits";
import type { FixedDepositInput } from "@/src/store";
import type { FixedDeposit, FixedDepositClosure } from "@/src/types";

/**
 * Form state for one fixed deposit (#763): what the person typed, kept as
 * text until it is checked against the domain rules.
 */
export type FixedDepositDraft = {
  nickname: string;
  institution: string;
  principal: string;
  maturityAmount: string;
  startDate: string;
  maturityDate: string;
  ratePercent: string;
  notes: string;
  fundedFromCash: "yes" | "no";
  closure: "open" | FixedDepositClosure["kind"];
  closureDate: string;
  amountReceived: string;
  toCash: "yes" | "no";
};

export type FixedDepositFormField = Exclude<FixedDepositField, "closure"> | "closureDate" | "amountReceived";
export type FixedDepositFormErrors = Partial<Record<FixedDepositFormField, string>>;

/** The order fields appear in, so the first problem can take focus. */
export const fixedDepositFieldOrder: readonly FixedDepositFormField[] = [
  "nickname", "institution", "principal", "maturityAmount", "startDate", "maturityDate",
  "ratePercent", "notes", "closureDate", "amountReceived",
];

export const yesNoOptions: Array<{ label: string; value: "yes" | "no" }> = [
  { label: "Yes", value: "yes" },
  { label: "No", value: "no" },
];

export const closureOptions: Array<{ label: string; value: FixedDepositDraft["closure"] }> = [
  { label: "Still open", value: "open" },
  { label: "Matured and paid out", value: "matured" },
  { label: "Closed early", value: "early" },
];

export function emptyFixedDepositDraft(): FixedDepositDraft {
  return {
    nickname: "", institution: "", principal: "", maturityAmount: "", startDate: "", maturityDate: "",
    ratePercent: "", notes: "", fundedFromCash: "yes",
    closure: "open", closureDate: "", amountReceived: "", toCash: "yes",
  };
}

const amountText = (value: number) => String(value);

export function draftFromFixedDeposit(deposit: FixedDeposit): FixedDepositDraft {
  return {
    nickname: deposit.nickname,
    institution: deposit.institution,
    principal: amountText(deposit.principal),
    maturityAmount: amountText(deposit.maturityAmount),
    startDate: deposit.startDate,
    maturityDate: deposit.maturityDate,
    ratePercent: deposit.ratePercent === undefined ? "" : String(deposit.ratePercent),
    notes: deposit.notes ?? "",
    fundedFromCash: deposit.fundedFromCash ? "yes" : "no",
    closure: deposit.closure?.kind ?? "open",
    closureDate: deposit.closure?.date ?? "",
    amountReceived: deposit.closure ? amountText(deposit.closure.amountReceived) : "",
    toCash: deposit.closure && !deposit.closure.toCash ? "no" : "yes",
  };
}

/** A draft for recording the payout of an open deposit: matured on its maturity date for the receipt amount. */
export function closingDraft(draft: FixedDepositDraft, today: string): FixedDepositDraft {
  const matured = draft.maturityDate !== "" && draft.maturityDate <= today;
  return {
    ...draft,
    closure: matured ? "matured" : "early",
    closureDate: matured ? draft.maturityDate : today,
    amountReceived: matured ? draft.maturityAmount : "",
    toCash: "yes",
  };
}

function money(value: string) {
  return parseDecimalInput(value.replace(/,/gu, ""));
}

/**
 * Builds the store input from a draft, or field errors. `today` is the local
 * calendar date: start and closure dates can't be after it.
 */
export function buildFixedDepositInput(draft: FixedDepositDraft, { id, today }: { id: string; today: string }):
  | { ok: true; input: FixedDepositInput }
  | { ok: false; errors: FixedDepositFormErrors } {
  const errors: FixedDepositFormErrors = {};
  const rate = draft.ratePercent.trim();
  const ratePercent = rate === "" ? undefined : parseDecimalInput(rate);
  if (ratePercent !== undefined && Number.isNaN(ratePercent)) errors.ratePercent = "Enter a rate from 0 to 25%, or leave it empty.";
  const closure: FixedDepositClosure | undefined = draft.closure === "open" ? undefined : {
    kind: draft.closure,
    date: draft.closureDate,
    amountReceived: money(draft.amountReceived),
    toCash: draft.toCash === "yes",
  };
  const notes = draft.notes.trim();
  const input: FixedDepositInput = {
    id,
    nickname: draft.nickname,
    institution: draft.institution,
    principal: money(draft.principal),
    maturityAmount: money(draft.maturityAmount),
    startDate: draft.startDate,
    maturityDate: draft.maturityDate,
    ...(ratePercent === undefined || Number.isNaN(ratePercent) ? {} : { ratePercent }),
    fundedFromCash: draft.fundedFromCash === "yes",
    ...(closure ? { closure } : {}),
    ...(notes ? { notes } : {}),
  };
  const problems = fixedDepositFieldProblems({ ...input, createdAt: "" }, today);
  for (const [field, message] of Object.entries(problems) as Array<[FixedDepositField, string]>) {
    if (field !== "closure") {
      errors[field] ??= message;
      continue;
    }
    // Closure problems belong to the date unless they are about the amount.
    errors[/amount/u.test(message) ? "amountReceived" : "closureDate"] = message;
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, input };
}
