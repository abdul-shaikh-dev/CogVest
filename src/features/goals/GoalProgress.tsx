import { StyleSheet, View } from "react-native";

import { AppText, MaskedValue } from "@/src/components/common";
import { formatCompactINR, formatINR } from "@/src/domain/formatters";
import { createThemedStyles, radii, spacing } from "@/src/theme";

import { fireReachedText } from "./fireGoalViewModel";
import { reachedText } from "./goalViewModel";
import type { SavingsGoalView } from "./useSavingsGoals";

/**
 * "₹8L of ₹30L", the bar and "26.67% reached" (#955): the same on a goal's
 * screen and its Progress card. The percentage is spelled out, so progress
 * never relies on the bar.
 */
export function GoalProgress({ ids, large = false, masked, view }: {
  ids: { bar: string; reached: string; target: string; value: string };
  large?: boolean;
  masked: boolean;
  view: SavingsGoalView;
}) {
  const styles = useStyles();
  const current = view.kind === "fire" ? view.projection.currentValueInr : view.progress.currentValueInr;
  const target = view.kind === "fire" ? view.projection.fiNumberTodayInr : view.goal.targetAmountInr;
  const reached = view.kind === "fire" ? fireReachedText(view.projection) : reachedText(view.progress);
  const percent = (view.kind === "fire" ? view.projection.reachedPct : view.progress.reachedPct) ?? 0;
  const variant = large ? "title" : "body";
  return (
    <View style={styles.block}>
      <View style={styles.valueRow}>
        {current === null ? (
          <AppText color="secondary" testID={ids.value}>Waiting for prices</AppText>
        ) : (
          <MaskedValue exactValue={formatINR(current)} masked={masked} testID={ids.value} value={formatCompactINR(current)}
            variant={variant} weight="bold" />
        )}
        <AppText color="secondary" variant={variant}> of </AppText>
        <MaskedValue exactValue={formatINR(target)} masked={masked} testID={ids.target} value={formatCompactINR(target)}
          variant={variant} />
      </View>
      {view.kind === "fire" ? (
        <AppText color="secondary" variant="caption">FI number, in today&apos;s ₹</AppText>
      ) : null}
      <View accessibilityLabel={reached} accessible style={styles.track} testID={ids.bar}>
        <View style={[styles.fill, { width: `${percent}%` }]} />
      </View>
      <AppText testID={ids.reached} variant="caption" weight="medium">{reached}</AppText>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  block: { gap: spacing.xs },
  fill: { backgroundColor: colors.primary, borderRadius: radii.pill, height: "100%" },
  track: { backgroundColor: colors.border.subtle, borderRadius: radii.pill, height: 8, overflow: "hidden" },
  valueRow: { alignItems: "baseline", flexDirection: "row", flexWrap: "wrap" },
}));
