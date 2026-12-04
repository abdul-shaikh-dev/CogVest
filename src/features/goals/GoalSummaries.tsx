import { StyleSheet, View } from "react-native";

import { AppText, MASKED_INR_VALUE, MaskedValue, PremiumCard } from "@/src/components/common";
import { formatCompactINR, formatDate, formatINR } from "@/src/domain/formatters";
import { spacing, createThemedStyles } from "@/src/theme";

import {
  coastFiText,
  fireAdditionText,
  fireAssumptionsText,
  fireReachedText,
  fireRequiredText,
  fireStatusText,
  fiNumberTodayText,
  futureFiNumberText,
} from "./fireGoalViewModel";
import { formatEstimateINR, goalStatusText, monthsLeftText, reachedText } from "./goalViewModel";
import type { SavingsGoalView } from "./useSavingsGoals";

function CurrentValue({ masked, value }: { masked: boolean; value: number | null }) {
  return value === null ? (
    <AppText color="secondary">Waiting for prices</AppText>
  ) : (
    <MaskedValue
      exactValue={formatINR(value)}
      masked={masked}
      testID="goal-summary-value"
      value={formatCompactINR(value)}
      variant="title"
      weight="bold"
    />
  );
}

function CountNotes({ excludedNonInrCount, missingItemCount, overlaps }: {
  excludedNonInrCount: number;
  missingItemCount: number;
  overlaps: boolean;
}) {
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
      {overlaps ? (
        <AppText color="secondary" variant="caption">
          Shares holdings with another goal, so the same money counts toward both.
        </AppText>
      ) : null}
    </>
  );
}

/** An amount goal's progress (#767). */
export function AmountGoalSummary({ masked, view }: { masked: boolean; view: Extract<SavingsGoalView, { kind: "amount" }> }) {
  const { goal, progress } = view;
  return (
    <PremiumCard testID="goal-summary">
      <CurrentValue masked={masked} value={progress.currentValueInr} />
      <AppText color="secondary">
        {reachedText(progress)} · {monthsLeftText(progress.monthsLeft)}
      </AppText>
      <AppText testID="goal-summary-status">{goalStatusText(goal, progress, masked)}</AppText>
      {progress.status === "inProgress" && progress.projectedValueInr !== null ? (
        <AppText color="secondary" testID="goal-summary-projection" variant="caption">
          {`At ${goal.assumedAnnualReturnPct}% a year, today's value grows to about `}
          {masked ? MASKED_INR_VALUE : formatEstimateINR(progress.projectedValueInr)}
          {` by ${formatDate(goal.targetDate)} without more investment.`}
        </AppText>
      ) : null}
      <CountNotes
        excludedNonInrCount={progress.excludedNonInrCount}
        missingItemCount={progress.missingItemCount}
        overlaps={view.overlaps}
      />
    </PremiumCard>
  );
}

/**
 * A FIRE goal's figures (#916), in the contract's order: FI number today,
 * progress, years to FI, monthly amount needed, Coast FI, then assumptions.
 */
export function FireGoalSummary({ masked, view }: { masked: boolean; view: Extract<SavingsGoalView, { kind: "fire" }> }) {
  const styles = useStyles();
  const { goal, projection } = view;
  const fiDate = projection.fiDate;
  const required = fireRequiredText(projection, masked);
  const coast = coastFiText(projection);
  return (
    <PremiumCard testID="goal-summary">
      <View style={styles.block}>
        <AppText color="secondary" variant="caption" weight="medium">FI number</AppText>
        <AppText testID="goal-fi-number" variant="title" weight="bold">{fiNumberTodayText(projection, masked)}</AppText>
      </View>
      <View style={styles.block}>
        <CurrentValue masked={masked} value={projection.currentValueInr} />
        <AppText color="secondary" testID="goal-fi-reached">{fireReachedText(projection)}</AppText>
      </View>
      <AppText testID="goal-summary-status">{fireStatusText(projection)}</AppText>
      {fiDate?.reached ? (
        <AppText color="secondary" testID="goal-fi-then" variant="caption">
          {`FI number then: ${futureFiNumberText(fiDate.fiNumberThenInr, fiDate.month, projection, masked)}.`}
        </AppText>
      ) : null}
      {projection.status === "inProgress" ? (
        <AppText color="secondary" testID="goal-fi-addition" variant="caption">{fireAdditionText(projection, masked)}</AppText>
      ) : null}
      {required ? <AppText testID="goal-fi-required">{required}</AppText> : null}
      {projection.target && !projection.target.pastDue ? (
        <AppText color="secondary" testID="goal-fi-target-then" variant="caption">
          {`FI number by then: ${futureFiNumberText(projection.target.fiNumberThenInr, projection.target.targetDate, projection, masked)}.`}
        </AppText>
      ) : null}
      {coast ? <AppText color="secondary" testID="goal-fi-coast" variant="caption">{coast}</AppText> : null}
      <AppText color="secondary" testID="goal-fi-assumptions" variant="caption">{fireAssumptionsText(goal, masked)}</AppText>
      {view.countsLockedMoney ? (
        <AppText color="secondary" testID="goal-fi-locked" variant="caption">
          Counts PPF, EPF or fixed deposits, which may not be withdrawable yet.
        </AppText>
      ) : null}
      <CountNotes
        excludedNonInrCount={projection.excludedNonInrCount}
        missingItemCount={projection.missingItemCount}
        overlaps={view.overlaps}
      />
    </PremiumCard>
  );
}

const useStyles = createThemedStyles(() => StyleSheet.create({
  block: { gap: spacing.xs },
}));
