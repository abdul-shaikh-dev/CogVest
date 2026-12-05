import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { AppText, DisclosureButton, MASKED_INR_VALUE, PremiumCard } from "@/src/components/common";
import { formatCompactINR } from "@/src/domain/formatters";
import { createThemedStyles, spacing } from "@/src/theme";

import { monthYearText } from "./fireGoalViewModel";
import { GoalProgress } from "./GoalProgress";
import { goalVerdict, noAverageText, shortDate } from "./goalVerdict";
import type { SavingsGoalView } from "./useSavingsGoals";

const summaryIds = { bar: "goal-summary-bar", reached: "goal-summary-reached", target: "goal-summary-target", value: "goal-summary-value" };

type Row = { label: string; testID?: string; value: string };
type Note = { testID?: string; text: string };

function percent(pct: number) {
  return `${Number.isInteger(pct) ? pct : pct.toFixed(2).replace(/0$/u, "")}%`;
}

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

/** Where the monthly average comes from: a row when known, a note saying why when not. */
function averageFacts(view: SavingsGoalView, testID: string): { notes: Note[]; rows: Row[] } {
  const addition = view.kind === "fire" ? view.projection.monthlyAddition : view.monthlyAddition;
  return addition.status === "known"
    ? { notes: [], rows: [{ label: "Monthly average", testID, value: `Last ${addition.months} months` }] }
    : { notes: [{ testID, text: noAverageText(addition) }], rows: [] };
}

function FactRow({ label, testID, value }: Row) {
  const styles = useStyles();
  return (
    <View style={styles.factRow}>
      <AppText color="secondary" style={styles.factLabel} variant="caption">{label}</AppText>
      <AppText style={styles.factValue} testID={testID} variant="caption" weight="medium">{value}</AppText>
    </View>
  );
}

/** How the estimate is worked out: closed by default, so the answer reads first. */
function Workings({ notes, rows }: { notes: Note[]; rows: Row[] }) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.workings}>
      <DisclosureButton expanded={open} onPress={() => setOpen((value) => !value)} testID="goal-workings-toggle"
        title="How this is worked out" />
      {open ? (
        <>
          {rows.map((row) => <FactRow key={row.label} {...row} />)}
          {notes.map((note) => (
            <AppText color="secondary" key={note.text} testID={note.testID} variant="caption">{note.text}</AppText>
          ))}
        </>
      ) : null}
    </View>
  );
}

/** The verdict, then what you add beside what's needed, and the gap. */
function Verdict({ masked, view }: { masked: boolean; view: SavingsGoalView }) {
  const styles = useStyles();
  const { headline, pace } = goalVerdict(view, masked);
  return (
    <View style={styles.verdict}>
      <AppText testID="goal-summary-status" weight="bold">{headline}</AppText>
      {pace ? (
        <View style={styles.paceRow}>
          <View style={styles.paceCell} testID="goal-pace-added">
            <AppText color="secondary" variant="caption">{pace.added.label}</AppText>
            <AppText weight="medium">{pace.added.value}</AppText>
          </View>
          {pace.needed ? (
            <View style={styles.paceCell} testID="goal-pace-needed">
              <AppText color="secondary" variant="caption">{pace.needed.label}</AppText>
              <AppText weight="medium">{pace.needed.value}</AppText>
            </View>
          ) : null}
        </View>
      ) : null}
      {pace?.gap ? <AppText color="secondary" testID="goal-pace-gap" variant="caption">{pace.gap}</AppText> : null}
    </View>
  );
}

const overlapNote = { testID: "goal-overlap", text: "Shares holdings with another goal, so the same money counts toward both." };

/** An amount goal (#767), led by its verdict (#955). */
export function AmountGoalSummary({ masked, view }: { masked: boolean; view: Extract<SavingsGoalView, { kind: "amount" }> }) {
  const styles = useStyles();
  const { goal, progress } = view;
  const average = averageFacts(view, "goal-summary-average");
  const rows: Row[] = [
    ...(progress.projectedValueInr !== null ? [{
      label: `Growth alone by ${shortDate(goal.targetDate)}`,
      testID: "goal-summary-projection",
      value: masked ? MASKED_INR_VALUE : formatCompactINR(progress.projectedValueInr),
    }] : []),
    { label: "Return", value: `${percent(goal.assumedAnnualReturnPct)} a year` },
    ...average.rows,
  ];
  const notes: Note[] = [
    ...average.notes,
    { text: "Amounts are in today's rupees, with no inflation adjustment." },
    ...(view.overlaps ? [overlapNote] : []),
  ];
  return (
    <PremiumCard style={styles.card} testID="goal-summary">
      <GoalProgress ids={summaryIds} large masked={masked} view={view} />
      <Verdict masked={masked} view={view} />
      <CountWarnings excludedNonInrCount={progress.excludedNonInrCount} missingItemCount={progress.missingItemCount} />
      {progress.status === "inProgress" ? <Workings notes={notes} rows={rows} /> : null}
    </PremiumCard>
  );
}

/** A FIRE goal (#916), led by its verdict (#955); every future amount names its year's rupees. */
export function FireGoalSummary({ masked, view }: { masked: boolean; view: Extract<SavingsGoalView, { kind: "fire" }> }) {
  const styles = useStyles();
  const { goal, projection } = view;
  const fiDate = projection.fiDate?.reached ? projection.fiDate : null;
  const target = projection.target && !projection.target.pastDue ? projection.target : null;
  const money = (value: number) => (masked ? MASKED_INR_VALUE : formatCompactINR(value));
  const average = averageFacts(view, "goal-fi-addition");
  const rows: Row[] = [
    ...(target ? [{ label: `FI number in ${shortDate(target.targetDate)}`, testID: "goal-fi-target-then", value: money(target.fiNumberThenInr) }] : []),
    ...(fiDate ? [{ label: `FI number in ${monthYearText(fiDate.month)}`, testID: "goal-fi-then", value: money(fiDate.fiNumberThenInr) }] : []),
    ...(target ? [{
      label: "With no more money",
      testID: "goal-fi-coast",
      value: target.coastReached ? `Reaches it by ${shortDate(target.targetDate)}` : `Falls short by ${shortDate(target.targetDate)}`,
    }] : []),
    ...average.rows,
    { label: "Payout", testID: "goal-fi-assumptions", value: `${money(goal.fire.yearlyPayoutInr)} a year, today's ₹` },
    {
      label: "Withdrawal · inflation · return",
      value: `${percent(goal.fire.withdrawalRatePct)} · ${percent(goal.fire.inflationPct)} · ${percent(goal.assumedAnnualReturnPct)}`,
    },
  ];
  const notes: Note[] = [
    ...average.notes,
    ...(target || fiDate
      ? [{ text: `Future FI numbers are in that year's rupees, with your inflation figure; today's is ${money(projection.fiNumberTodayInr)}.` }]
      : []),
    ...(target?.requiredMonthlyInr ? [{ text: "The amount needed each month is in that month's rupees." }] : []),
    ...(view.countsLockedMoney ? [{ testID: "goal-fi-locked", text: "Counts PPF, EPF or fixed deposits, which may not be withdrawable yet." }] : []),
    ...(view.overlaps ? [overlapNote] : []),
  ];
  return (
    <PremiumCard style={styles.card} testID="goal-summary">
      <GoalProgress ids={summaryIds} large masked={masked} view={view} />
      <Verdict masked={masked} view={view} />
      <CountWarnings excludedNonInrCount={projection.excludedNonInrCount} missingItemCount={projection.missingItemCount} />
      {projection.status === "inProgress" ? <Workings notes={notes} rows={rows} /> : null}
    </PremiumCard>
  );
}

const useStyles = createThemedStyles(() => StyleSheet.create({
  card: { gap: spacing.md },
  factLabel: { flex: 1 },
  factRow: { alignItems: "baseline", columnGap: spacing.md, flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between" },
  factValue: { textAlign: "right" },
  paceCell: { flex: 1, gap: 2, minWidth: 140 },
  paceRow: { columnGap: spacing.md, flexDirection: "row", flexWrap: "wrap", rowGap: spacing.sm },
  verdict: { gap: spacing.sm },
  workings: { gap: spacing.xs },
}));
