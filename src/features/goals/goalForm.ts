import { parseDecimalInput } from "@/src/domain/decimalInput";
import { savingsGoalProblems } from "@/src/domain/savingsGoals";
import type { SavingsGoalInput } from "@/src/store";
import { isFireGoal, type SavingsGoal } from "@/src/types";

/** The goal editor's text fields and choices (#767). */
export type GoalDraft = {
  /** An amount by a date (#767), or financial independence (#916). Fixed once saved. */
  kind: "amount" | "fire";
  name: string;
  targetAmount: string;
  targetDate: string;
  assumedReturn: string;
  scopeKind: "portfolio" | "selected";
  assetIds: string[];
  includeCash: boolean;
  ppfAccountIds: string[];
  epfAccountIds: string[];
  fixedDepositIds: string[];
  /** FIRE goals: yearly payout in today's rupees, withdrawal rate and inflation. */
  yearlyPayout: string;
  withdrawalRate: string;
  inflation: string;
};

export type GoalDraftErrors = Partial<Record<
  "name" | "targetAmount" | "targetDate" | "assumedReturn" | "scope" | "yearlyPayout" | "withdrawalRate" | "inflation",
  string
>>;

export function goalDraftFrom(goal: SavingsGoal | undefined): GoalDraft {
  if (!goal) {
    return {
      assetIds: [], assumedReturn: "", epfAccountIds: [], fixedDepositIds: [], includeCash: false, inflation: "", kind: "amount",
      name: "", ppfAccountIds: [], scopeKind: "portfolio", targetAmount: "", targetDate: "", withdrawalRate: "", yearlyPayout: "",
    };
  }
  const selected = goal.scope.kind === "selected" ? goal.scope : null;
  return {
    assetIds: selected?.assetIds ?? [],
    assumedReturn: String(goal.assumedAnnualReturnPct),
    epfAccountIds: selected?.epfAccountIds ?? [],
    fixedDepositIds: selected?.fixedDepositIds ?? [],
    includeCash: selected?.includeCash ?? false,
    inflation: isFireGoal(goal) ? String(goal.fire.inflationPct) : "",
    kind: isFireGoal(goal) ? "fire" : "amount",
    name: goal.name,
    ppfAccountIds: selected?.ppfAccountIds ?? [],
    scopeKind: goal.scope.kind,
    targetAmount: isFireGoal(goal) ? "" : String(goal.targetAmountInr),
    targetDate: goal.targetDate ?? "",
    withdrawalRate: isFireGoal(goal) ? String(goal.fire.withdrawalRatePct) : "",
    yearlyPayout: isFireGoal(goal) ? String(goal.fire.yearlyPayoutInr) : "",
  };
}

/**
 * Builds the store input, or the errors to show. A new or changed target date
 * must be after today; an unchanged past date stays editable.
 */
export function buildGoalInput(
  draft: GoalDraft,
  { id, savedTargetDate, today }: { id: string; savedTargetDate?: string; today: string },
): { ok: true; input: SavingsGoalInput } | { ok: false; errors: GoalDraftErrors } {
  const percent = (text: string) => (text.trim() === "" ? Number.NaN : parseDecimalInput(text));
  const shared = {
    assumedAnnualReturnPct: percent(draft.assumedReturn),
    id,
    name: draft.name.trim(),
    scope: draft.scopeKind === "portfolio"
      ? { kind: "portfolio" as const }
      : {
          assetIds: draft.assetIds,
          epfAccountIds: draft.epfAccountIds,
          ...(draft.fixedDepositIds.length ? { fixedDepositIds: draft.fixedDepositIds } : {}),
          includeCash: draft.includeCash,
          kind: "selected" as const,
          ppfAccountIds: draft.ppfAccountIds,
        },
  };
  // A FIRE goal's date is optional; its target is derived, never entered.
  const input: SavingsGoalInput = draft.kind === "fire"
    ? {
        ...shared,
        fire: {
          inflationPct: percent(draft.inflation),
          withdrawalRatePct: percent(draft.withdrawalRate),
          yearlyPayoutInr: parseDecimalInput(draft.yearlyPayout),
        },
        ...(draft.targetDate ? { targetDate: draft.targetDate } : {}),
      }
    : { ...shared, targetAmountInr: parseDecimalInput(draft.targetAmount), targetDate: draft.targetDate };
  const problems = savingsGoalProblems({ ...input, createdAt: "", updatedAt: "" });
  const errors: GoalDraftErrors = {
    ...(problems.name ? { name: problems.name } : {}),
    ...(problems.targetAmountInr ? { targetAmount: problems.targetAmountInr } : {}),
    ...(problems.targetDate ? { targetDate: problems.targetDate } : {}),
    ...(problems.assumedAnnualReturnPct ? { assumedReturn: problems.assumedAnnualReturnPct } : {}),
    ...(problems.scope ? { scope: problems.scope } : {}),
    ...(problems.yearlyPayoutInr ? { yearlyPayout: problems.yearlyPayoutInr } : {}),
    ...(problems.withdrawalRatePct ? { withdrawalRate: problems.withdrawalRatePct } : {}),
    ...(problems.inflationPct ? { inflation: problems.inflationPct } : {}),
  };
  if (!errors.targetDate && draft.targetDate && draft.targetDate !== savedTargetDate && draft.targetDate <= today) {
    errors.targetDate = "Choose a date after today.";
  }
  return Object.keys(errors).length > 0 ? { errors, ok: false } : { input, ok: true };
}

export function toggleId(ids: readonly string[], id: string) {
  return ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id];
}
