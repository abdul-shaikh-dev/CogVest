import { Ionicons } from "@expo/vector-icons";
import { Pressable, View } from "react-native";

import {
  AppText,
  androidRipple,
  getPressedStateStyle,
  minimumTouchTargetStyle,
  SectionHeader,
} from "@/src/components/common";
import { interaction, useTheme } from "@/src/theme";

import type { HoldingFilter, HoldingSort } from "./holdingsReview";
import { useStyles } from "./holdingsStyles";
import { getFilterLabel, getSortLabel, getVisibleFilterOptions, sortOrder } from "./holdingsViewModel";

export function DestinationTab({
  active,
  label,
  onPress,
  testID,
}: {
  active: boolean;
  label: string;
  onPress: () => void;
  testID: string;
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      android_ripple={androidRipple(
        active ? interaction.primaryRippleColor : interaction.rippleColor,
      )}
      onPress={onPress}
      style={({ pressed }) => [
        styles.destinationTab,
        active && styles.destinationTabActive,
        getPressedStateStyle({ pressed }),
      ]}
      testID={testID}
    >
      <AppText color={active ? "primary" : "secondary"} weight="bold">
        {label}
      </AppText>
    </Pressable>
  );
}

/**
 * The Filter sheet (#860): what to show, one choice at a time, and the order.
 * The list behind updates as soon as a choice is made; the sheet stays open so
 * both can be set before closing it.
 */
export function HoldingsFilterPanel({
  allocationAvailable,
  counts,
  filter,
  onSelectFilter,
  onSelectSort,
  sort,
}: {
  allocationAvailable: boolean;
  counts: Record<HoldingFilter, number>;
  filter: HoldingFilter;
  onSelectFilter: (filter: HoldingFilter) => void;
  onSelectSort: (sort: HoldingSort) => void;
  sort: HoldingSort;
}) {
  const styles = useStyles();
  return (
    <>
      <SectionHeader title="Show" />
      <View accessibilityLabel="Show holdings" accessibilityRole="radiogroup" style={styles.filterGroup}>
        {getVisibleFilterOptions(counts, filter).map((option) => (
          <ChoiceRow
            checked={filter === option}
            count={counts[option]}
            disabled={option === "high-allocation" && !allocationAvailable}
            key={option}
            label={getFilterLabel(option)}
            onPress={() => onSelectFilter(option)}
            testID={`holdings-filter-${option}`}
          />
        ))}
      </View>
      <SectionHeader title="Sort" />
      <View accessibilityLabel="Sort holdings" accessibilityRole="radiogroup" style={styles.filterGroup}>
        {sortOrder.map((option) => (
          <ChoiceRow
            checked={sort === option}
            disabled={option === "weight" && !allocationAvailable}
            key={option}
            label={getSortLabel(option)}
            onPress={() => onSelectSort(option)}
            testID={`holdings-sort-${option}`}
          />
        ))}
      </View>
      {!allocationAvailable ? (
        <AppText color="secondary" variant="caption">
          High allocation and weight order need every market holding priced.
        </AppText>
      ) : null}
    </>
  );
}

function ChoiceRow({ checked, count, disabled, label, onPress, testID }: {
  checked: boolean;
  count?: number;
  disabled: boolean;
  label: string;
  onPress: () => void;
  testID: string;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityLabel={count === undefined ? label : `${label}, ${count}`}
      accessibilityRole="radio"
      accessibilityState={{ checked, disabled }}
      android_ripple={androidRipple(interaction.rippleColor)}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.filterOption,
        minimumTouchTargetStyle,
        disabled && styles.filterOptionDisabled,
        getPressedStateStyle({ pressed }),
      ]}
      testID={testID}
    >
      <AppText style={styles.flex} weight={checked ? "bold" : "regular"}>{label}</AppText>
      {count === undefined ? null : <AppText color="secondary">{count}</AppText>}
      <Ionicons
        accessible={false}
        color={checked ? colors.primary : colors.text.secondary}
        name={checked ? "radio-button-on" : "radio-button-off"}
        size={22}
      />
    </Pressable>
  );
}
