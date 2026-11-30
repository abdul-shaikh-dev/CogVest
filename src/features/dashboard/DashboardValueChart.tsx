import { Circle, DashPathEffect } from "@shopify/react-native-skia";
import { Fragment, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { StoreApi } from "zustand/vanilla";
import { CartesianChart, Line } from "victory-native";

import {
  AppText, DisclosureButton, MaskedValue, PremiumCard, SegmentedControl, getPressedStateStyle, type SegmentedOption,
} from "@/src/components/common";
import type { PortfolioValuePoint } from "@/src/domain/portfolioValueLog";
import { formatDate, formatINR, formatPercentage } from "@/src/domain/formatters";
import type { PortfolioValueLogStorage } from "@/src/services/portfolioValueLogStorage";
import type { PortfolioStoreState } from "@/src/store";
import { spacing, createThemedStyles, useTheme } from "@/src/theme";

import { formatSignedCompactINR } from "./dashboardViewModel";
import { useValueChart } from "./useValueChart";
import type { ValueChartModel, ValueChartRange } from "./valueChartModel";

const rangeOptions: SegmentedOption<ValueChartRange>[] = [
  { accessibilityLabel: "One month", label: "1M", testID: "dashboard-value-range-1M", value: "1M" },
  { accessibilityLabel: "Three months", label: "3M", testID: "dashboard-value-range-3M", value: "3M" },
  { accessibilityLabel: "One year", label: "1Y", testID: "dashboard-value-range-1Y", value: "1Y" },
  { accessibilityLabel: "All time", label: "All", testID: "dashboard-value-range-ALL", value: "ALL" },
];

const dayNumber = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);

/**
 * Portfolio value over time on the Dashboard (#902): observed values only,
 * invested dashed. The header's change includes money added, and says so.
 * Tapping the chart opens Progress. Minimal mode keeps it behind a disclosure.
 */
export function DashboardValueChart({ leavesOut = [], live, logStorage, masked, minimal, onOpenProgress, store, today }: {
  /** Parts of the portfolio Progress leaves out, such as Futures and EPF; the note names them. */
  leavesOut?: readonly string[];
  live: PortfolioValuePoint | null;
  logStorage?: PortfolioValueLogStorage;
  masked: boolean;
  minimal: boolean;
  onOpenProgress?: () => void;
  store: StoreApi<PortfolioStoreState>;
  today: string;
}) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const { model, range, setRange } = useValueChart({ live, logStorage, store, today });
  const body = (
    <>
      <SegmentedControl
        accessibilityLabel="Chart range"
        onSelect={setRange}
        options={rangeOptions}
        selected={range}
        testID="dashboard-value-range"
      />
      {model === null ? <View style={styles.placeholder} /> : <ChartBody leavesOut={leavesOut} masked={masked} model={model} onOpenProgress={onOpenProgress} />}
    </>
  );
  return (
    <PremiumCard section style={styles.card} testID="dashboard-value-chart">
      {minimal ? (
        <>
          <DisclosureButton expanded={open} onPress={() => setOpen((value) => !value)} testID="dashboard-value-toggle" title="Value over time" />
          {open ? body : null}
        </>
      ) : (
        <>
          <AppText variant="section" weight="bold">Value over time</AppText>
          {body}
        </>
      )}
    </PremiumCard>
  );
}

function ChartBody({ leavesOut, masked, model, onOpenProgress }: {
  leavesOut: readonly string[];
  masked: boolean;
  model: ValueChartModel;
  onOpenProgress?: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const chart = useMemo(() => {
    if (model.status !== "ready") return null;
    const withInvested = model.points.every((point) => point.invested !== null);
    const data = model.points.map((point) => ({ x: dayNumber(point.date), value: point.value, invested: point.invested ?? 0 }));
    const values = model.points.flatMap((point) => (withInvested ? [point.value, point.invested ?? 0] : [point.value]));
    const min = Math.min(...values);
    const max = Math.max(...values);
    const pad = Math.max((max - min) * 0.08, max * 0.01, 1);
    return { data, withInvested, y: [Math.max(0, min - pad), max + pad] as [number, number] };
  }, [model]);

  if (model.status !== "ready" || !chart) {
    return (
      <AppText color="secondary" testID="dashboard-value-empty" variant="caption">
        Not enough history for this range yet. CogVest saves your portfolio value each day you open it.
      </AppText>
    );
  }
  const tone = model.change > 0 ? styles.gain : model.change < 0 ? styles.loss : undefined;
  return (
    <View style={styles.body}>
      <View>
        <View style={styles.changeRow}>
          <MaskedValue
            exactValue={formatINR(model.change)}
            masked={masked}
            style={tone}
            testID="dashboard-value-change"
            value={formatSignedCompactINR(model.change)}
            weight="bold"
          />
          {model.changePct === null ? null : (
            <AppText style={tone} testID="dashboard-value-change-percent" weight="bold">({formatPercentage(model.changePct)})</AppText>
          )}
          <AppText color="secondary" variant="caption">since {formatDate(model.from)}</AppText>
        </View>
        <AppText color="secondary" variant="caption">Change including money added</AppText>
      </View>
      <Pressable
        accessibilityHint={onOpenProgress ? "Opens Progress" : undefined}
        accessibilityLabel={`Portfolio value chart from ${formatDate(model.from)} to today`}
        accessibilityRole={onOpenProgress ? "button" : "image"}
        disabled={!onOpenProgress}
        onPress={onOpenProgress}
        style={({ pressed }) => [styles.plot, getPressedStateStyle({ pressed })]}
        testID="dashboard-value-plot"
      >
        <CartesianChart
          data={chart.data}
          domain={{ x: [chart.data[0].x, chart.data.at(-1)!.x], y: chart.y }}
          frame={{ lineWidth: 0 }}
          // Room for a lone point's dot at either edge.
          padding={{ left: 5, right: 5, top: 6, bottom: 6 }}
          xKey="x"
          yKeys={chart.withInvested ? ["value", "invested"] : ["value"]}
        >
          {({ points }) => (
            <>
              {/* Each run of nearby points is joined; a lone point is a dot, so missing months stay a gap. */}
              {model.segments.map(([start, end]) => (
                <Fragment key={`${start}-${end}`}>
                  {chart.withInvested && end > start ? (
                    <Line color={colors.text.secondary} points={points.invested.slice(start, end + 1)} strokeWidth={1.5}>
                      <DashPathEffect intervals={[6, 4]} />
                    </Line>
                  ) : null}
                  {end > start ? (
                    <Line color={colors.primary} points={points.value.slice(start, end + 1)} strokeWidth={2} />
                  ) : typeof points.value[start]?.y === "number" ? (
                    <Circle color={colors.primary} cx={points.value[start].x} cy={points.value[start].y as number} r={3.5} />
                  ) : null}
                </Fragment>
              ))}
            </>
          )}
        </CartesianChart>
      </Pressable>
      <View style={styles.axis}>
        <AppText color="secondary" variant="caption">{formatDate(model.from)}</AppText>
        <AppText color="secondary" variant="caption">Today</AppText>
      </View>
      <AppText color="secondary" testID="dashboard-value-note" variant="caption">
        {chart.withInvested ? "Dashed: invested. " : ""}
        {model.dailyFrom
          ? `Daily values from ${formatDate(model.dailyFrom)}; earlier points are month-ends.`
          : "Each point is a saved value; missing days are left out."}
        {model.segments.length > 1 ? " A break means no value was saved for that stretch." : ""}
        {leavesOut.length > 0 ? ` Leaves out ${leavesOut.join(" and ")}, as Progress does.` : ""}
      </AppText>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  axis: { flexDirection: "row", justifyContent: "space-between" },
  body: { gap: spacing.sm },
  card: { gap: spacing.sm },
  changeRow: { alignItems: "baseline", flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  gain: { color: colors.profit },
  loss: { color: colors.loss },
  placeholder: { height: 160 },
  plot: { height: 140 },
}));
