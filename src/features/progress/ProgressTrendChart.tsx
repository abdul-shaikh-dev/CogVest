import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";

import {
  AppText,
  IconButton,
  MaskedValue,
  ValuePair,
  getPressedStateStyle,
} from "@/src/components/common";
import type {
  MonthlyProgressChartSeries,
  MonthlyProgressChartData,
} from "@/src/domain/calculations";
import {
  formatCompactINR,
  formatINR,
  formatPercentage,
} from "@/src/domain/formatters";
import { useTheme } from "@/src/theme";

import { ProgressTrendPlot } from "./ProgressTrendPlot";
import { buildProgressTrendModel } from "./progressTrendChartModel";
import { useStyles } from "./progressStyles";
import {
  chartWidth,
  formatChartYLabel,
  formatSignedCompactINR,
  getSelectedChange,
  getSeriesColor,
  getSeriesValue,
} from "./progressViewModel";

function TrendLegend({
  focusedSeries,
  onFocusSeries,
  series,
  testIDPrefix,
  portfolioLabel = "Portfolio",
}: {
  focusedSeries: string | null;
  onFocusSeries: (label: string | null) => void;
  series: MonthlyProgressChartSeries[];
  testIDPrefix: string;
  portfolioLabel?: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  return (
    <View style={styles.chartLegend}>
      {series.map((item) => {
        const isFocused = focusedSeries === item.label;
        const isDimmed = focusedSeries !== null && !isFocused;

        return (
          <Pressable
            accessibilityLabel={`Emphasize ${item.label === "Portfolio" ? portfolioLabel : item.label} series`}
            accessibilityRole="button"
            accessibilityState={{ selected: isFocused }}
            key={item.label}
            onPress={() => onFocusSeries(isFocused ? null : item.label)}
            style={({ pressed }) => [
              styles.legendItem,
              isFocused ? styles.legendItemFocused : null,
              isDimmed ? styles.legendItemDimmed : null,
              getPressedStateStyle({ pressed }),
            ]}
            testID={`${testIDPrefix}-${item.label}`}
          >
            {/* Drawn like its series: solid, or dashed 6/4 as the plot draws it (#878). */}
            {item.label === "Invested" ? (
              <View style={styles.legendDashes} testID={`${testIDPrefix}-${item.label}-dashes`}>
                <View style={[styles.legendDash, { backgroundColor: getSeriesColor(colors, item.label) }]} />
                <View style={[styles.legendDash, { backgroundColor: getSeriesColor(colors, item.label) }]} />
              </View>
            ) : (
              <View style={[styles.legendLine, { backgroundColor: getSeriesColor(colors, item.label) }]} />
            )}
            <AppText color="secondary" variant="caption" weight="medium">
              {item.label === "Portfolio" ? portfolioLabel : item.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

function SelectedMonthPanel({
  maskWealthValues,
  minimal,
  monthLabel,
  previousMonthLabel,
  selectedIndex,
  series,
  testIDPrefix,
  portfolioLabel = "Portfolio",
  partialHistory = false,
  hasPreviousCalendarMonth = true,
  investedComparison,
  summaryOnly = false,
}: {
  maskWealthValues: boolean;
  minimal: boolean;
  monthLabel: string;
  previousMonthLabel?: string;
  selectedIndex: number;
  series: MonthlyProgressChartSeries[];
  testIDPrefix: string;
  portfolioLabel?: string;
  partialHistory?: boolean;
  hasPreviousCalendarMonth?: boolean;
  investedComparison?: MonthlyProgressChartData["investedComparisons"][number];
  summaryOnly?: boolean;
}) {
  const styles = useStyles();
  const isPortfolioChart = testIDPrefix === "portfolio-trend";
  const { fontScale } = useWindowDimensions();

  if (partialHistory || summaryOnly) {
    return (
      <View style={styles.selectedPanel} testID={`${testIDPrefix}-selected-panel`}>
        {series.map((item) => (
          <View key={item.label} style={styles.gapValueRow}>
            <AppText color="secondary" variant="caption">
              {item.label === "Portfolio" ? portfolioLabel : item.label}
            </AppText>
            <MaskedValue
              exactValue={formatINR(item.values[selectedIndex] ?? 0)}
              masked={maskWealthValues}
              value={formatCompactINR(item.values[selectedIndex] ?? 0)}
              variant="caption"
              weight="bold"
            />
          </View>
        ))}
      </View>
    );
  }

  if (isPortfolioChart) {
    // The comparison leaves Cash out, so the panel shows the investments it
    // compares, not the portfolio value: the figures add up (#878).
    const investedValue = getSeriesValue(series, "Invested", selectedIndex);
    const investmentValue = investedComparison?.investmentValue ?? null;
    const difference = investedComparison?.difference ?? null;
    const differencePercentage = investedComparison?.percentage ?? null;
    const unavailableReason = investedValue === 0
      ? "Percentage unavailable: invested value is zero"
      : "Comparison unavailable";
    const direction = (difference ?? 0) >= 0 ? "ahead of invested" : "behind invested";
    const signedStyle = difference === null ? styles.neutralText : difference >= 0 ? styles.gainText : styles.lossText;

    return (
      <View
        accessibilityLabel={
          maskWealthValues
            ? `${monthLabel}. Amounts hidden. ${
                differencePercentage === null
                  ? unavailableReason
                  : `${formatPercentage(differencePercentage)} versus invested, excluding Cash`
              }.`
            : `${monthLabel}. Investments excluding Cash ${
                investmentValue === null ? "unavailable" : formatCompactINR(investmentValue)
              }. Invested ${formatCompactINR(
                investedValue,
              )}. ${difference === null ? "Comparison unavailable" : `${formatSignedCompactINR(difference)} ${direction}`}. ${
                differencePercentage === null
                  ? unavailableReason
                  : `${formatPercentage(differencePercentage)} versus invested`
              }.`
        }
        accessible
        accessibilityLiveRegion="polite"
        style={styles.selectedPanel}
        testID={`${testIDPrefix}-selected-panel`}
      >
        <AppText color="secondary" variant="caption">Vs invested · excludes Cash</AppText>
        <ValuePair
          end={{
            label: "Vs invested",
            children: (
              <>
                <View testID="progress-difference-amount">
                  <MaskedValue
                    exactValue={difference === null ? undefined : formatINR(difference)}
                    masked={maskWealthValues && difference !== null}
                    style={signedStyle}
                    value={difference === null ? "—" : formatSignedCompactINR(difference)}
                    weight={minimal ? "medium" : "bold"}
                  />
                </View>
                <View testID="progress-difference-percent">
                  <AppText style={signedStyle} variant="caption" weight={minimal ? "medium" : "bold"}>
                    {differencePercentage === null ? "Unavailable" : formatPercentage(differencePercentage)}
                  </AppText>
                </View>
              </>
            ),
          }}
          start={{
            label: "Investments",
            testID: "progress-investments-value",
            children: (
              <MaskedValue
                exactValue={investmentValue === null ? undefined : formatINR(investmentValue)}
                masked={maskWealthValues && investmentValue !== null}
                value={investmentValue === null ? "—" : formatCompactINR(investmentValue)}
                weight={minimal ? "medium" : "bold"}
              />
            ),
          }}
          testID="portfolio-comparison-layout"
        />
        <View style={styles.gapValueRow} testID="progress-invested-value">
          <AppText color="secondary" variant="caption">Invested</AppText>
          <MaskedValue style={styles.gapAmount} exactValue={formatINR(investedValue)} masked={maskWealthValues} value={formatCompactINR(investedValue)} variant="caption" weight="bold" />
        </View>
      </View>
    );
  }

  return (
    <View
      accessibilityLabel={
        maskWealthValues
          ? `${monthLabel}. Asset amounts hidden. ${series
              .map((item) => {
                const change = hasPreviousCalendarMonth ? getSelectedChange(item.values, selectedIndex) : null;
                const changeLabel = selectedIndex === 0
                  ? "No prior stored month in this range; change unavailable"
                  : !hasPreviousCalendarMonth
                    ? "Previous calendar month is missing; change unavailable"
                  : change === null
                    ? `Change unavailable: ${previousMonthLabel ?? "prior stored month"} value is zero`
                    : `${formatPercentage(change)} versus ${previousMonthLabel ?? "previous stored month"}`;
                return `${item.label}. ${changeLabel}`;
              })
              .join(". ")}.`
          : `${monthLabel}. ${series
              .map((item) => {
                const change = hasPreviousCalendarMonth ? getSelectedChange(item.values, selectedIndex) : null;
                const changeLabel = selectedIndex === 0
                  ? "No prior stored month in this range; change unavailable"
                  : !hasPreviousCalendarMonth
                    ? "Previous calendar month is missing; change unavailable"
                  : change === null
                    ? `Change unavailable: ${previousMonthLabel ?? "prior stored month"} value is zero`
                    : `${formatPercentage(change)} versus ${previousMonthLabel ?? "previous stored month"}`;
                return `${item.label} ${formatCompactINR(
                  item.values[selectedIndex] ?? 0,
                )}. ${changeLabel}`;
              })
              .join(". ")}.`
      }
      accessible
      accessibilityLiveRegion="polite"
      style={styles.selectedPanel}
      testID={`${testIDPrefix}-selected-panel`}
    >
      <View style={[styles.assetSelectionGrid, fontScale > 1.15 ? styles.assetSelectionStack : null]}>
          {series.map((item) => {
            const change = hasPreviousCalendarMonth ? getSelectedChange(item.values, selectedIndex) : null;

            return (
              <View key={item.label} style={styles.assetSelectionMetric}>
                <AppText color="secondary" variant="caption">
                  {item.label}
                </AppText>
                <MaskedValue
                  exactValue={formatINR(item.values[selectedIndex] ?? 0)}
                  masked={maskWealthValues}
                  value={formatCompactINR(item.values[selectedIndex] ?? 0)}
                  weight="bold"
                />
                <AppText
                  style={
                    change === null
                      ? styles.neutralText
                      : change >= 0
                        ? styles.gainText
                        : styles.lossText
                  }
                  variant="caption"
                >
                  {change === null ? "—" : formatPercentage(change)}
                </AppText>
              </View>
            );
          })}
      </View>
    </View>
  );
}

export function TrendChart({
  isReducedMotionEnabled,
  maskWealthValues,
  minimal,
  monthLabels,
  series,
  testIDPrefix,
  portfolioLabel = "Portfolio",
  partialHistory = false,
  estimatedIndices,
  gapAfterIndices,
  investedComparisons,
  months,
  onSelectMonth,
  selectedMonth,
  summaryOnly = false,
}: {
  isReducedMotionEnabled: boolean;
  maskWealthValues: boolean;
  minimal: boolean;
  monthLabels: string[];
  series: MonthlyProgressChartSeries[];
  testIDPrefix: string;
  portfolioLabel?: string;
  partialHistory?: boolean;
  estimatedIndices: number[];
  gapAfterIndices: number[];
  investedComparisons?: MonthlyProgressChartData["investedComparisons"];
  /** The charted months (YYYY-MM), index for index with monthLabels. */
  months: string[];
  /** The month the whole Progress screen shows (#878). */
  selectedMonth: string;
  onSelectMonth: (month: string) => void;
  summaryOnly?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { fontScale } = useWindowDimensions();
  const [surfaceWidth, setSurfaceWidth] = useState(0);
  const [focusedSeries, setFocusedSeries] = useState<string | null>(null);
  const [focusSummaryOnly, setFocusSummaryOnly] = useState(summaryOnly);
  if (focusSummaryOnly !== summaryOnly) {
    setFocusSummaryOnly(summaryOnly);
    setFocusedSeries(null);
  }
  const isPortfolioChart = testIDPrefix === "portfolio-trend";
  // Memoised so a press-and-hold re-render keeps the same plot model; a new
  // model mid-gesture would reset the press.
  const visibleSeries = useMemo(() => (isPortfolioChart
    ? summaryOnly ? series.filter(item => item.label !== "Invested") : series
    : series.filter(item => item.values.some(value => value !== 0))), [isPortfolioChart, series, summaryOnly]);
  const displayedSeries = useMemo(() => (!isPortfolioChart && focusedSeries
    ? visibleSeries.filter((item) => item.label === focusedSeries)
    : visibleSeries), [focusedSeries, isPortfolioChart, visibleSeries]);
  const yAxisWidth = Math.ceil(52 * Math.max(1, fontScale));
  const plotWidth = surfaceWidth > 0 ? surfaceWidth - yAxisWidth : chartWidth;
  const pointCount = series[0]?.values.length ?? 0;
  // The screen's month, or the latest charted month when it is not charted.
  const monthIndex = months.indexOf(selectedMonth);
  const committedIndex = monthIndex >= 0 ? monthIndex : Math.max(pointCount - 1, 0);
  const selectRef = useRef({ months, onSelectMonth });
  useLayoutEffect(() => {
    selectRef.current = { months, onSelectMonth };
  }, [months, onSelectMonth]);
  // A press-and-hold shows its month live; lifting the finger commits it to
  // the whole screen. The plot only redraws on commit, so the gesture is never
  // reset mid-drag; the callback stays stable for the same reason.
  const [inspecting, setInspecting] = useState<number | null>(null);
  const inspectingRef = useRef<number | null>(null);
  const onInspect = useCallback((index: number | null) => {
    if (index === null) {
      const committed = inspectingRef.current;
      const month = committed === null ? undefined : selectRef.current.months[committed];
      if (month) selectRef.current.onSelectMonth(month);
      inspectingRef.current = null;
    } else {
      inspectingRef.current = index;
    }
    setInspecting(index);
  }, []);
  const safeSelectedIndex = inspecting !== null && inspecting < pointCount ? inspecting : committedIndex;
  const model = useMemo(() => buildProgressTrendModel({
    colors,
    dashedLabels: ["Invested"],
    drawnSeries: isPortfolioChart
      ? (partialHistory || summaryOnly ? series.slice(0, 1) : series.slice(0, 2))
      : displayedSeries,
    endpointsOnly: fontScale > 1.15 && plotWidth < 250,
    // Asset classes get the soft fill only when one is focused; overlapping
    // fills would hide each other and read as a stacked total.
    fillUnderFirst: isPortfolioChart || displayedSeries.length === 1,
    focusedSeries,
    gapAfterIndices,
    monthLabels,
    reducedMotion: isReducedMotionEnabled,
    scaleSeries: displayedSeries,
    selectedIndex: committedIndex,
  }), [colors, displayedSeries, focusedSeries, fontScale, gapAfterIndices, isPortfolioChart,
    isReducedMotionEnabled, monthLabels, partialHistory, plotWidth, committedIndex, series, summaryOnly]);
  const formatYLabel = useCallback(
    (value: number) => formatChartYLabel(value, maskWealthValues),
    [maskWealthValues],
  );
  const plotColors = useMemo(
    () => ({ label: colors.text.secondary, rule: colors.border.subtle }),
    [colors],
  );

  const chartName = isPortfolioChart ? "Portfolio Growth" : "Value by asset class";

  return (
    <View style={styles.chartBlock}>
      <View style={styles.monthNavigation} testID={`${testIDPrefix}-month-navigation`}>
        <IconButton
          accessibilityLabel={`${chartName}: previous stored month`}
          disabled={safeSelectedIndex === 0}
          icon="chevron-back"
          onPress={() => onSelectMonth(months[safeSelectedIndex - 1])}
          plain
          testID={`${testIDPrefix}-previous-month`}
        />
        <View style={styles.monthNavigationLabel}>
          <AppText align="center" variant="caption" weight="bold">
            {monthLabels[safeSelectedIndex] ?? ""}
          </AppText>
          {estimatedIndices.includes(safeSelectedIndex) ? (
            <AppText align="center" color="secondary" variant="caption">Estimated</AppText>
          ) : null}
        </View>
        <IconButton
          accessibilityLabel={`${chartName}: next stored month`}
          disabled={safeSelectedIndex >= pointCount - 1}
          icon="chevron-forward"
          onPress={() => onSelectMonth(months[safeSelectedIndex + 1])}
          plain
          testID={`${testIDPrefix}-next-month`}
        />
      </View>
      {!isPortfolioChart && focusedSeries ? (
        <AppText color="secondary" testID={`${testIDPrefix}-focused-scale`} variant="caption">
          {focusedSeries} scale · Other asset lines hidden
        </AppText>
      ) : null}
      {visibleSeries.length === 0 ? (
        <AppText color="secondary">No asset-class value in this range.</AppText>
      ) : <View style={styles.chartWithAxis} testID={`${testIDPrefix}-plot-region`}>
        <View
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          onLayout={(event) => setSurfaceWidth(event.nativeEvent.layout.width)}
          style={styles.chartSurface}
          testID={`${testIDPrefix}-chart`}
        >
          <ProgressTrendPlot
            colors={plotColors}
            formatYLabel={formatYLabel}
            // The press state is per series, so a new series set needs a fresh plot.
            key={model.lines.map((line) => line.label).join("|")}
            model={model}
            onInspect={onInspect}
          />
        </View>
      </View>}
      <SelectedMonthPanel
        investedComparison={investedComparisons?.[safeSelectedIndex]}
        partialHistory={partialHistory}
        summaryOnly={summaryOnly}
        portfolioLabel={portfolioLabel}
        maskWealthValues={maskWealthValues}
        minimal={minimal}
        monthLabel={monthLabels[safeSelectedIndex] ?? ""}
        previousMonthLabel={
          safeSelectedIndex > 0
            ? monthLabels[safeSelectedIndex - 1]
            : undefined
        }
        selectedIndex={safeSelectedIndex}
        series={visibleSeries}
        hasPreviousCalendarMonth={!gapAfterIndices.includes(safeSelectedIndex - 1)}
        testIDPrefix={testIDPrefix}
      />
      <TrendLegend
        portfolioLabel={portfolioLabel}
        focusedSeries={focusedSeries}
        onFocusSeries={setFocusedSeries}
        series={visibleSeries}
        testIDPrefix={testIDPrefix}
      />
    </View>
  );
}
