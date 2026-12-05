import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { AppText, DisclosureButton, MASKED_INR_VALUE, PremiumCard } from "@/src/components/common";
import { formatCompactINR, formatDate } from "@/src/domain/formatters";
import { createThemedStyles, spacing } from "@/src/theme";

import { coastFiText, fireAssumptionsText, futureFiNumberText } from "./fireGoalViewModel";
import { GoalProgress } from "./GoalProgress";
import { goalVerdict, noAverageText } from "./goalVerdict";
import type { SavingsGoalView } from "./useSavingsGoals";

const summaryIds = { bar: "goal-summary-bar", reached: "goal-summary-reached", target: "goal-summary-target", value: "goal-summary-value" };

/** Data problems stay in view: they change what the figures mean. */
function CountWarnings({ excludedNonInrCount, missingItemCount }: { excludedNonInrCount: number; missingItemCount: number }) {
  return (
    <>
      {excludedNonInrCount > 0 ? (
        <AppText color="secondary" variant="caption">
          {excludedNonInrCount === 1 ? "1 chosen holding is" : `${excludedNonInrCount} chosen holdings are`} not in INR and not counted.
        </AppText>
      ) : null}
      {missingItemCount > 0 ? (
        <AppText color="secondary" variant="caption">
          {missingItemCount === 1 ? "1 chosen item is" : `${missingItemCount} chosen items are`} no longer held and not counted.
        </AppText>
      ) : null}
    </>
  );
}

function averageBasis(view: SavingsGoalView) {
  const addition = view.kind === "fire" ? view.projection.monthlyAddition : view.monthlyAddition;
  return addition.status === "known"
    ? `The monthly figure is your average net new money over the last ${addition.months} months of saved month-end records.`
    : noAverageText(addition);
}

/** How the estimate is worked out: closed by default, so the answer reads first. */
function Workings({ lines }: { lines: { key: string; testID?: string; text: string }[] }) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.workings}>
      <DisclosureButton expanded={open} onPress={() => setOpen((value) => !value)} testID="goal-workings-toggle"
        title="How this is worked out" />
      {open ? lines.map((line) => (
        <AppText color="secondary" key={line.key} testID={line.testID} variant="caption">{line.text}</AppText>
      )) : null}
    </View>
  );
}

function Verdict({ masked, view }: { masked: boolean; view: SavingsGoalView }) {
  const verdict = goalVerdict(view, masked);
  return (
    <View>
      <AppText testID="goal-summary-status" weight="bold">{verdict.headline}</AppText>
      {verdict.detail ? <AppText color="secondary" testID="goal-summary-detail">{verdict.detail}</AppText> : null}
    </View>
  );
}

const overlapLine = { key: "overlap", testID: "goal-overlap", text: "Shares holdings with another goal, so the same money counts toward both." };

/** An amount goal (#767), led by its verdict (#955). */
export function AmountGoalSummary({ masked, view }: { masked: boolean; view: Extract<SavingsGoalView, { kind: "amount" }> }) {
  const styles = useStyles();
  const { goal, progress } = view;
  const lines = [
    ...(progress.status === "inProgress" && progress.projectedValueInr !== null ? [{
      key: "growth",
      testID: "goal-summary-projection",
      text: `Growth alone: today's value grows to about ${masked ? MASKED_INR_VALUE : formatCompactINR(progress.projectedValueInr)} ` +
        `by ${formatDate(goal.targetDate)} at ${goal.assumedAnnualReturnPct}% a year.`,
    }] : []),
    { key: "average", testID: "goal-summary-average", text: averageBasis(view) },
    { key: "rupees", text: "Amounts are in today's rupees, with no inflation adjustment." },
    ...(view.overlaps ? [overlapLine] : []),
  ];
  return (
    <PremiumCard style={styles.card} testID="goal-summary">
      <GoalProgress ids={summaryIds} large masked={masked} view={view} />
      <Verdict masked={masked} view={view} />
      <CountWarnings excludedNonInrCount={progress.excludedNonInrCount} missingItemCount={progress.missingItemCount} />
      {progress.status === "inProgress" ? <Workings lines={lines} /> : null}
    </PremiumCard>
  );
}

/** A FIRE goal (#916), led by its verdict (#955); every future amount names its year's rupees. */
export function FireGoalSummary({ masked, view }: { masked: boolean; view: Extract<SavingsGoalView, { kind: "fire" }> }) {
  const styles = useStyles();
  const { goal, projection } = view;
  const fiDate = projection.fiDate?.reached ? projection.fiDate : null;
  const target = projection.target && !projection.target.pastDue ? projection.target : null;
  const coast = coastFiText(projection);
  const lines = [
    ...(fiDate ? [{ key: "then", testID: "goal-fi-then",
      text: `FI number around ${fiDate.month.slice(0, 4)}: ${futureFiNumberText(fiDate.fiNumberThenInr, fiDate.month, projection, masked)}.` }] : []),
    ...(target ? [{ key: "target-then", testID: "goal-fi-target-then",
      text: `FI number by ${formatDate(target.targetDate)}: ${futureFiNumberText(target.fiNumberThenInr, target.targetDate, projection, masked)}.` }] : []),
    ...(target?.requiredMonthlyInr ? [{ key: "rupees", text: "The monthly amount needed is in each month's rupees." }] : []),
    ...(coast ? [{ key: "coast", testID: "goal-fi-coast", text: coast }] : []),
    { key: "average", testID: "goal-fi-addition", text: averageBasis(view) },
    { key: "assumptions", testID: "goal-fi-assumptions", text: fireAssumptionsText(goal, masked) },
    ...(view.countsLockedMoney ? [{ key: "locked", testID: "goal-fi-locked",
      text: "Counts PPF, EPF or fixed deposits, which may not be withdrawable yet." }] : []),
    ...(view.overlaps ? [overlapLine] : []),
  ];
  return (
    <PremiumCard style={styles.card} testID="goal-summary">
      <GoalProgress ids={summaryIds} large masked={masked} view={view} />
      <Verdict masked={masked} view={view} />
      <CountWarnings excludedNonInrCount={projection.excludedNonInrCount} missingItemCount={projection.missingItemCount} />
      {projection.status === "inProgress" ? <Workings lines={lines} /> : null}
    </PremiumCard>
  );
}

const useStyles = createThemedStyles(() => StyleSheet.create({
  card: { gap: spacing.md },
  workings: { gap: spacing.xs },
}));
