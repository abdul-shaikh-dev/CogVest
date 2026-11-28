import { Pressable, StyleSheet, View } from "react-native";

import { interaction, spacing, useTheme } from "@/src/theme";
import { AppText } from "./AppText";
import { androidRipple, getPressedStateStyle, minimumTouchTargetStyle } from "./pressableStyles";

export type RangeOption<T extends string> = {
  accessibilityLabel?: string;
  label: string;
  testID: string;
  value: T;
};

/**
 * The one range selector for every chart (DESIGN.md §4 Charts, #864): a row of
 * short ranges, the chosen one filled with the primary/inverse pair. Each option
 * keeps a 48dp target.
 */
export function RangeSelector<T extends string>({
  accessibilityLabel,
  onSelect,
  options,
  selected,
}: {
  accessibilityLabel?: string;
  onSelect: (value: T) => void;
  options: RangeOption<T>[];
  selected: T;
}) {
  const { colors } = useTheme();
  return (
    <View accessibilityLabel={accessibilityLabel} style={styles.row}>
      {options.map((option) => {
        const isSelected = option.value === selected;
        return (
          <Pressable
            accessibilityLabel={option.accessibilityLabel ?? option.label}
            accessibilityRole="button"
            accessibilityState={{ selected: isSelected }}
            android_ripple={androidRipple(isSelected ? interaction.primaryRippleColor : interaction.rippleColor)}
            key={option.value}
            onPress={() => onSelect(option.value)}
            style={({ pressed }) => [
              styles.option,
              minimumTouchTargetStyle,
              isSelected && { backgroundColor: colors.primary },
              getPressedStateStyle({ pressed }),
            ]}
            testID={option.testID}
          >
            <AppText color={isSelected ? "inverse" : "secondary"} variant="caption" weight="bold">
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
    borderRadius: 999,
    flexBasis: "auto",
    flexGrow: 1,
    flexShrink: 0,
    justifyContent: "center",
    minHeight: 48,
    minWidth: 48,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
    padding: spacing.xs,
  },
});
