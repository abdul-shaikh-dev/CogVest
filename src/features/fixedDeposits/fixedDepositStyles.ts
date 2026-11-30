import { StyleSheet } from "react-native";

import { createThemedStyles, interaction, spacing } from "@/src/theme";

export const useStyles = createThemedStyles((colors) => StyleSheet.create({
  actions: { gap: spacing.sm },
  content: { gap: spacing.cardGap, paddingTop: spacing.sm },
  detailRow: {
    alignItems: "center",
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.md,
    justifyContent: "space-between",
    minHeight: interaction.minimumTouchTarget,
  },
  detailValue: { flexShrink: 1, textAlign: "right" },
  error: { color: colors.loss },
  flex: { flex: 1 },
  formSection: { gap: spacing.sm, paddingVertical: spacing.sm },
  valueCard: { gap: spacing.xs },
}));
