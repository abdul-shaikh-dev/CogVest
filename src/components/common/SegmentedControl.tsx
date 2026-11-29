import { Pressable, StyleSheet, View } from "react-native";

import { interaction, radii, spacing, useTheme } from "@/src/theme";
import { AppText } from "./AppText";
import { androidRipple, getPressedStateStyle } from "./pressableStyles";

export type SegmentedOption<T extends string> = {
  /** Spoken name for the option; defaults to the label. */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  label: string;
  testID: string;
  value: T;
};

/**
 * Two or three mutually exclusive short options on one line (DESIGN.md §5
 * Choice controls, #880). Exposed as a radio group, so screen readers and
 * Maestro read the chosen option as checked. Options wrap at large font
 * rather than truncating.
 */
export function SegmentedControl<T extends string>({
  accessibilityLabel,
  onSelect,
  options,
  selected,
  testID,
}: {
  accessibilityLabel: string;
  onSelect: (value: T) => void;
  options: SegmentedOption<T>[];
  selected: T;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="radiogroup"
      style={[styles.track, { backgroundColor: colors.surface.elevated }]}
      testID={testID}
    >
      {options.map((option) => {
        const isSelected = option.value === selected;
        return (
          <Pressable
            accessibilityHint={option.accessibilityHint}
            accessibilityLabel={option.accessibilityLabel ?? option.label}
            accessibilityRole="radio"
            accessibilityState={{ checked: isSelected }}
            android_ripple={androidRipple(isSelected ? interaction.primaryRippleColor : interaction.rippleColor)}
            key={option.value}
            onPress={() => onSelect(option.value)}
            style={({ pressed }) => [
              styles.option,
              isSelected && { backgroundColor: colors.primary },
              getPressedStateStyle({ pressed }),
            ]}
            testID={option.testID}
          >
            <AppText color={isSelected ? "inverse" : "secondary"} weight="bold">
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  option: {
    alignItems: "center",
    borderRadius: radii.pill,
    flexBasis: 0,
    flexGrow: 1,
    justifyContent: "center",
    minHeight: interaction.minimumTouchTarget,
    minWidth: 88,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  track: {
    borderRadius: radii.pill,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
    padding: spacing.xs,
  },
});
