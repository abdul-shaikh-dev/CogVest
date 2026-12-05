import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { StoreApi } from "zustand/vanilla";

import {
  AppButton,
  AppText,
  DisclosureButton,
  PremiumCard,
  SectionHeader,
  androidRipple,
  getPressedStateStyle,
} from "@/src/components/common";
import { formatDate } from "@/src/domain/formatters";
import type { PortfolioStoreState } from "@/src/store";
import { spacing, createThemedStyles } from "@/src/theme";

import { GoalProgress } from "./GoalProgress";
import { goalVerdict } from "./goalVerdict";
import { useSavingsGoals, type SavingsGoalView } from "./useSavingsGoals";

/**
 * Savings goals on Progress (#767). Minimal Mode keeps them folded away until
 * the user opens them.
 */
export function GoalsSection({ now, onOpenGoal, store }: {
  now?: Date;
  onOpenGoal: (goalId?: string) => void;
  store?: StoreApi<PortfolioStoreState>;
}) {
  const styles = useStyles();
  const { displayMode, goals, maskWealthValues } = useSavingsGoals({ now, store });
  const [expanded, setExpanded] = useState(false);
  const minimal = displayMode === "minimal";
  const open = !minimal || expanded;

  return (
    <View style={styles.section} testID="goals-section">
      <SectionHeader title="Goals" />
      {minimal ? (
        <DisclosureButton
          expanded={expanded}
          onPress={() => setExpanded((value) => !value)}
          testID="goals-toggle"
          title={goals.length ? `Show goals (${goals.length})` : "Show goals"}
        />
      ) : null}
      {open ? (
        <>
          {goals.length === 0 ? (
            <AppText color="secondary" testID="goals-empty">
              Set a target amount and date, such as a house, or a yearly payout for financial independence, and see what it
              takes to get there.
            </AppText>
          ) : (
            goals.map((view) => (
              <GoalCard key={view.goal.id} masked={maskWealthValues} onPress={() => onOpenGoal(view.goal.id)} view={view} />
            ))
          )}
          {goals.length < 20 ? (
            <AppButton onPress={() => onOpenGoal()} testID="goals-add" title="Add a goal" variant="secondary" />
          ) : null}
        </>
      ) : null}
    </View>
  );
}

function GoalCard({ masked, onPress, view }: { masked: boolean; onPress: () => void; view: SavingsGoalView }) {
  const styles = useStyles();
  const { goal } = view;
  const ids = { bar: `goal-bar-${goal.id}`, reached: `goal-reached-${goal.id}`, target: `goal-target-${goal.id}`, value: `goal-value-${goal.id}` };
  return (
    <Pressable
      accessibilityHint="Opens the goal"
      accessibilityRole="button"
      android_ripple={androidRipple()}
      onPress={onPress}
      style={({ pressed }) => getPressedStateStyle({ pressed })}
      testID={`goal-card-${goal.id}`}
    >
      <PremiumCard style={styles.card}>
        <View style={styles.titleRow}>
          <AppText style={styles.title} weight="bold">{goal.name}</AppText>
          {goal.targetDate ? <AppText color="secondary" variant="caption">by {formatDate(goal.targetDate)}</AppText> : null}
        </View>
        <GoalProgress ids={ids} masked={masked} view={view} />
        <AppText color="secondary" testID={`goal-status-${goal.id}`} variant="caption">{goalVerdict(view, masked).headline}</AppText>
      </PremiumCard>
    </Pressable>
  );
}

const useStyles = createThemedStyles(() => StyleSheet.create({
  card: { gap: spacing.sm },
  section: { gap: spacing.sm },
  title: { flex: 1 },
  titleRow: { alignItems: "baseline", flexDirection: "row", gap: spacing.sm, justifyContent: "space-between" },
}));
