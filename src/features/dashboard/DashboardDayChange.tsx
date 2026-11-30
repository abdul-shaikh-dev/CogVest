import { StyleSheet, View } from "react-native";

import { AppText, MaskedValue } from "@/src/components/common";
import type { PortfolioDayChangeSummary } from "@/src/domain/dayChange";
import { formatPercentage } from "@/src/domain/formatters";
import { createThemedStyles, spacing } from "@/src/theme";

import { formatDayChangeLabel, formatDayChangeScope, formatSignedINR } from "./dashboardViewModel";

/**
 * Today's change under the portfolio value (#901): labelled with its day,
 * signed so it doesn't rely on colour, and scoped when it covers only some
 * holdings. Masking hides the amount and keeps the percentage.
 */
export function DashboardDayChange({ masked, summary }: { masked: boolean; summary: PortfolioDayChangeSummary }) {
  const styles = useStyles();
  if (summary.status !== "available") return null;
  const tone = summary.absolute > 0 ? styles.gain : summary.absolute < 0 ? styles.loss : undefined;
  const scope = formatDayChangeScope(summary);
  return (
    <View style={styles.block} testID="dashboard-day-change">
      <View style={styles.row}>
        <AppText color="secondary" testID="dashboard-day-change-label" variant="caption" weight="bold">
          {formatDayChangeLabel(summary.date, summary.isToday)}
        </AppText>
        <MaskedValue
          masked={masked}
          style={tone}
          testID="dashboard-day-change-amount"
          value={formatSignedINR(summary.absolute)}
          variant="caption"
          weight="bold"
        />
        <AppText style={tone} testID="dashboard-day-change-percent" variant="caption" weight="bold">
          ({formatPercentage(summary.percentage)})
        </AppText>
      </View>
      {scope ? <AppText color="secondary" testID="dashboard-day-change-scope" variant="caption">{scope}</AppText> : null}
    </View>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  block: { gap: 2 },
  gain: { color: colors.profit },
  loss: { color: colors.loss },
  row: { alignItems: "center", flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
}));
