import type { ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";

import { spacing, useTheme } from "@/src/theme";
import { AppText } from "./AppText";
import { getAdaptiveLayoutMode } from "./Premium";

export type ValuePairCell = {
  /** Says what the figure measures; shown above it, before any signed colour. */
  label: string;
  children: ReactNode;
  testID?: string;
};

/**
 * Two related figures side by side, each labelled above its value (#875):
 * what was invested and the P&L it produced. Hairlines above and below and
 * between the cells; the cells stack at large font sizes rather than squeeze.
 */
export function ValuePair({ end, start, testID }: { end: ValuePairCell; start: ValuePairCell; testID?: string }) {
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  const stacked = getAdaptiveLayoutMode(fontScale) !== "standard";
  const divider = { borderColor: colors.border.subtle };
  return (
    <View style={[styles.pair, divider, stacked && styles.stacked]} testID={testID}>
      <Cell cell={start} />
      <View style={[stacked ? styles.dividerTop : styles.dividerStart, divider]} />
      <Cell cell={end} />
    </View>
  );
}

function Cell({ cell }: { cell: ValuePairCell }) {
  return (
    <View style={styles.cell} testID={cell.testID}>
      <AppText color="secondary" variant="caption">{cell.label}</AppText>
      {cell.children}
    </View>
  );
}

const styles = StyleSheet.create({
  cell: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  dividerStart: {
    alignSelf: "stretch",
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  dividerTop: {
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  pair: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderTopWidth: StyleSheet.hairlineWidth,
    columnGap: spacing.md,
    flexDirection: "row",
    paddingVertical: spacing.sm,
    rowGap: spacing.sm,
  },
  stacked: {
    flexDirection: "column",
  },
});
