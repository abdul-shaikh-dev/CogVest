import { StyleSheet } from "react-native";

import { radii, spacing, createThemedStyles } from "@/src/theme";

export const useStyles = createThemedStyles((colors) => StyleSheet.create({
  xirrLine: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  xirrBlocker: { gap: spacing.xs },
  xirrCaptionRow: { alignItems: "center", flexDirection: "row", gap: spacing.xs },
  benchmarkChart: { gap: spacing.xs, paddingBottom: spacing.xs, paddingTop: spacing.xs },
  benchmarkLegend: { flexDirection: "row", flexWrap: "wrap", columnGap: spacing.md },
  legendItem: { alignItems: "center", flexDirection: "row", gap: spacing.xs },
  legendLine: { borderTopWidth: 2, width: 14 },
  legendLineDashed: { borderStyle: "dashed" },
  benchmarkFull: { gap: spacing.xs },
  benchmarkProgressTrack: { backgroundColor: colors.border.subtle, borderRadius: radii.pill, height: 4, overflow: "hidden" },
  benchmarkProgressFill: { backgroundColor: colors.primary, height: 4 },
  benchmark: {
    borderTopColor: colors.border.subtle,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: spacing.xs,
    paddingTop: spacing.sm,
  },
  xirrBlockerAction: { alignSelf: "flex-start", justifyContent: "center", minHeight: 48 },
  xirrBlockers: { gap: spacing.md },
  xirrLabel: {
    flex: 1,
    minWidth: 160,
  },
  priceDisclosure: {
    minHeight: 48,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  // Last row of the borderless hero card. A wrapping row ignores alignItems for
  // its line, so without alignContent the text sat at the top of a 48dp row
  // over a blank band. hitSlop keeps the 48dp touch target.
  priceStatusRow: {
    minHeight: 32,
    flexDirection: "row",
    flexWrap: "wrap",
    alignContent: "center",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  priceDisclosureLabel: {
    flexShrink: 1,
  },
  priceDetails: {
    gap: spacing.sm,
  },
  // Glance row (#782, #904): XIRR and the month as one quiet row between
  // hairlines, not two filled tiles. Stacked at large font sizes.
  glanceTiles: {
    borderBottomColor: colors.border.subtle,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border.subtle,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    gap: spacing.md,
  },
  glanceTilesStacked: {
    flexDirection: "column",
    gap: 0,
  },
  glanceTile: {
    flex: 1,
    flexBasis: 0,
    justifyContent: "center",
    minHeight: 56,
    minWidth: 0,
    paddingVertical: spacing.sm,
  },
  glanceTileFull: {
    flexBasis: "auto",
  },
  // The second item in the row starts after a divider, like the value pair.
  glanceTileDivider: {
    borderLeftColor: colors.border.subtle,
    borderLeftWidth: StyleSheet.hairlineWidth,
    paddingLeft: spacing.md,
  },
  glanceTileDividerStacked: {
    borderLeftWidth: 0,
    borderTopColor: colors.border.subtle,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingLeft: 0,
  },
  // The prices line under the hero (#904): plain secondary text, no pill.
  // 32dp plus the 8dp hit slop above and below keeps a 48dp touch target.
  priceLine: {
    alignItems: "center",
    alignSelf: "flex-start",
    flexDirection: "row",
    gap: spacing.xs,
    maxWidth: "100%",
    minHeight: 32,
  },
  // A tappable status pill: neutral, with warning text when it needs attention.
  statusChip: {
    alignItems: "center",
    alignSelf: "flex-start",
    backgroundColor: colors.surface.elevated,
    borderRadius: radii.pill,
    flexDirection: "row",
    gap: spacing.xs,
    maxWidth: "100%",
    minHeight: 32,
    paddingHorizontal: spacing.cardInner,
    paddingVertical: spacing.xs,
  },
  allocationStackedBar: {
    backgroundColor: colors.surface.elevated,
    borderRadius: radii.pill,
    flexDirection: "row",
    gap: 0,
    height: 10,
    overflow: "hidden",
  },
  allocationHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
  },
  allocationHeaderStacked: {
    alignItems: "flex-start",
    flexDirection: "column",
    gap: spacing.xs,
  },
  allocationTitle: {
    flexShrink: 1,
  },
  allocationLegend: {
    gap: spacing.xs,
  },
  allocationItem: {
    gap: spacing.xs,
  },
  // Crypto's Spot / Futures detail sits under the label, past the 20dp icon (#904).
  cryptoBreakdown: {
    borderLeftColor: colors.border.subtle,
    borderLeftWidth: 2,
    marginLeft: 20 + spacing.sm,
    paddingLeft: spacing.sm,
  },
  allocationLegendLabel: {
    alignItems: "center",
    flex: 1,
    flexDirection: "row",
    gap: spacing.sm,
  },
  allocationLegendRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: spacing.sm,
    justifyContent: "space-between",
    minHeight: 40,
  },
  allocationLegendValue: {
    alignItems: "center",
    flexDirection: "row",
    gap: spacing.md,
  },
  allocationPercentage: {
    minWidth: 72,
    textAlign: "right",
    fontVariant: ["tabular-nums"],
  },
  allocationAmount: {
    minWidth: 64,
    textAlign: "right",
    fontVariant: ["tabular-nums"],
  },
  content: {
    gap: spacing.cardGap,
    paddingBottom: spacing.lg,
    paddingTop: spacing.sm,
  },
  compactSection: { paddingVertical: spacing.sm },
  heroCard: {
    gap: spacing.sm,
  },
  heroContextRow: {
    alignItems: "flex-start",
    flexDirection: "column",
  },
  heroContextText: {
    flexShrink: 1,
    width: "100%",
  },
  heroMetricCell: {
    flex: 1,
    flexBasis: 0,
    gap: spacing.xs,
    minWidth: 0,
  },
  heroMetricCellFull: {
    flexBasis: "100%",
  },
  heroMetricCellHalf: {
    flexBasis: "45%",
  },
  heroMetrics: {
    flexDirection: "row",
    gap: spacing.cardInner,
  },
  heroMetricsWrapped: {
    flexWrap: "wrap",
  },
  infoCardCopy: {
    flex: 1,
    gap: spacing.xs,
  },
  infoCardRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: spacing.cardInner,
  },
  liabilityCard: {
    gap: spacing.cardInner,
  },
  liabilityCopy: {
    flex: 1,
    gap: spacing.xs,
  },
  liabilityHeader: {
    flexDirection: "row",
  },
  inlineAction: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
    paddingHorizontal: spacing.sm,
  },
  negativeText: {
    color: colors.loss,
  },
  positiveText: {
    color: colors.profit,
  },
  warningText: {
    color: colors.warning,
  },
}));
