import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, View } from "react-native";

import { spacing, useTheme } from "@/src/theme";
import { AppText } from "./AppText";

/**
 * The label of a navigation link (DESIGN.md principle 5, #870): neutral text
 * with a chevron, not green. The Pressable around it owns the 48dp target,
 * role and testID.
 */
export function LinkLabel({ children }: { children: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <AppText variant="caption" weight="bold">{children}</AppText>
      <Ionicons
        accessible={false}
        color={colors.text.secondary}
        importantForAccessibility="no-hide-descendants"
        name="chevron-forward"
        size={14}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: "center", flexDirection: "row", gap: spacing.xs },
});
