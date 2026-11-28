import { StyleSheet, View, type ViewProps } from "react-native";

import { radii, spacing, createThemedStyles } from "@/src/theme";
import { AppText } from "./AppText";

/**
 * Status and provenance, such as a stale or manual price (DESIGN.md §4 Badges,
 * #869): a quiet filled pill, never outlined.
 */
export function StatusBadge({ label, testID }: { label: string; testID?: ViewProps["testID"] }) {
  const styles = useStyles();
  return (
    <View style={styles.badge} testID={testID}>
      <AppText color="secondary" variant="caption">{label}</AppText>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  badge: {
    alignSelf: "flex-start",
    backgroundColor: colors.surface.elevated,
    borderRadius: radii.pill,
    maxWidth: "100%",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
}));
