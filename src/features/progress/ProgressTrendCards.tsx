import { useState } from "react";
import { View } from "react-native";

import { AppText, FadeInView, PremiumCard, SectionHeader, Skeleton } from "@/src/components/common";
import type {
  MonthlyChartCustomRange,
  MonthlyChartRange,
  MonthlyProgressChartData,
} from "@/src/domain/calculations";

import {
  ChartCardHeader,
  ChartRangeContext,
  ChartRangeSelector,
  CustomMonthRangeControls,
} from "./ProgressChartRange";
import { useStyles } from "./progressStyles";
import { TrendChart } from "./ProgressTrendChart";

const CHART_SKELETON_HEIGHTS = [36, 52, 44, 68, 60, 84];

export function ProgressTrendCards({
  assetChartData,
  chartCustomRange,
  chartRange,
  isReducedMotionEnabled,
  isHistoryBuilding,
  maskWealthValues,
  onCustomRangeChange,
  onRangeChange,
  onSelectMonth,
  portfolioChartData,
  minimal,
  ppfExcludedHistory,
  selectedMonth,
  showDetails = true,
}: {
  assetChartData: MonthlyProgressChartData;
  chartCustomRange: MonthlyChartCustomRange;
  chartRange: MonthlyChartRange;
  isReducedMotionEnabled: boolean;
  isHistoryBuilding: boolean;
  maskWealthValues: boolean;
  onCustomRangeChange: (range: MonthlyChartCustomRange) => void;
  onRangeChange: (range: MonthlyChartRange) => void;
  /** Moves the whole Progress screen to a month (#878). */
  onSelectMonth: (month: string) => void;
  portfolioChartData: MonthlyProgressChartData;
  minimal: boolean;
  ppfExcludedHistory: { estimatedMonths: string[]; missingMonths: string[] } | null;
  selectedMonth: string;
  showDetails?: boolean;
}) {
  const styles = useStyles();
  const [customRangeOpen, setCustomRangeOpen] = useState(false);
  const rangeKey = `${chartRange}:${chartCustomRange.startMonth}:${chartCustomRange.endMonth}`;

  if (isHistoryBuilding) {
    return (
      <PremiumCard testID="progress-trends-building">
        <SectionHeader title="Trend history is still building" />
        {/* A still outline of the chart to come (#783). */}
        <View
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={styles.chartSkeleton}
          testID="progress-trends-skeleton"
        >
          {CHART_SKELETON_HEIGHTS.map((height, index) => (
            <Skeleton height={height} key={index} style={styles.chartSkeletonBar} width="auto" />
          ))}
        </View>
        <AppText color="secondary" align="center">
          Charts will appear when CogVest finishes checking the stored months.
        </AppText>
      </PremiumCard>
    );
  }

  if (
    portfolioChartData.availableMonths.length < 2 &&
    assetChartData.availableMonths.length < 2
  ) {
    return (
      <PremiumCard>
        <SectionHeader title="Trend history is still building" />
        <View style={styles.chartPlaceholder}>
          <AppText color="secondary" align="center">
            {ppfExcludedHistory
              ? "PPF is excluded: earlier balances are unknown. At least 2 consecutive valued months of market and cash records are needed for this chart. Missing prices must be resolved before a trend can be shown."
              : "Record at least 2 monthly snapshots to compare portfolio and asset trends."}
          </AppText>
        </View>
      </PremiumCard>
    );
  }

  return (
    <FadeInView style={styles.chartReveal}>
      {ppfExcludedHistory ? (
        <PremiumCard testID="ppf-excluded-chart-notice">
          <SectionHeader title="Market and cash history" />
          <AppText color="secondary">
            PPF is excluded from every month in these charts because its earlier balances are unknown.
            These are reconstructed values, not complete portfolio snapshots.
          </AppText>
          {ppfExcludedHistory.estimatedMonths.length > 0 ? (
            <AppText color="secondary" variant="caption">
              Some months use estimated prices, not confirmed historical closes.
            </AppText>
          ) : null}
          {ppfExcludedHistory.missingMonths.length > 0 ? (
            <AppText color="secondary" variant="caption">
              Some months could not be valued. Only the latest uninterrupted history is shown; missing months are not joined across.
            </AppText>
          ) : null}
        </PremiumCard>
      ) : null}
      {/* One range for both charts (#878, principle 4). */}
      <View style={styles.trendsHeader} testID="progress-trends-range">
        <SectionHeader title="Trends" />
        <ChartRangeSelector
          onChange={onRangeChange}
          onOpenCustom={() => setCustomRangeOpen(true)}
          selectedRange={chartRange}
          testIDPrefix="portfolio-monthly-chart-range"
        />
        <ChartRangeContext
          monthLabels={portfolioChartData.monthLabels}
          hasGaps={portfolioChartData.gapAfterIndices.length > 0}
          testID="portfolio-chart-context"
        />
      </View>
      <PremiumCard section>
        <ChartCardHeader
          subtitle={ppfExcludedHistory ? "Market holdings + cash · PPF excluded" : showDetails ? "Portfolio and invested capital · not investment return" : "Month-end portfolio value · includes cash"}
          title={ppfExcludedHistory ? "Tracked Growth" : "Portfolio Growth"}
        />
        {portfolioChartData.hasEnoughHistory ? (
          <TrendChart
            partialHistory={ppfExcludedHistory !== null}
            portfolioLabel={ppfExcludedHistory ? "Market + cash" : "Portfolio, incl. Cash"}
            key={`${rangeKey}:${portfolioChartData.monthLabels.join("|")}`}
            months={portfolioChartData.months}
            onSelectMonth={onSelectMonth}
            selectedMonth={selectedMonth}
            isReducedMotionEnabled={isReducedMotionEnabled}
            maskWealthValues={maskWealthValues}
            minimal={minimal}
            summaryOnly={!showDetails}
            monthLabels={portfolioChartData.monthLabels}
            estimatedIndices={portfolioChartData.estimatedIndices}
            gapAfterIndices={portfolioChartData.gapAfterIndices}
            series={ppfExcludedHistory ? portfolioChartData.portfolioSeries.filter(item => item.label !== "Invested") : portfolioChartData.portfolioSeries}
            investedComparisons={portfolioChartData.investedComparisons}
            testIDPrefix="portfolio-trend"
          />
        ) : (
          <View style={styles.chartPlaceholder}>
            <AppText color="secondary" align="center">
              Select at least 2 available months to show this trend.
            </AppText>
          </View>
        )}
      </PremiumCard>
      {showDetails ? <PremiumCard section>
        <ChartCardHeader
          subtitle={ppfExcludedHistory ? "Cash and PPF excluded · includes money added or withdrawn" : "Cash excluded · includes money added or withdrawn"}
          title="Value by asset class"
        />
        {assetChartData.hasEnoughHistory ? (
          <>
            <TrendChart
              partialHistory={ppfExcludedHistory !== null}
              key={`${rangeKey}:${assetChartData.monthLabels.join("|")}`}
              months={assetChartData.months}
              onSelectMonth={onSelectMonth}
              selectedMonth={selectedMonth}
              isReducedMotionEnabled={isReducedMotionEnabled}
              maskWealthValues={maskWealthValues}
              minimal={minimal}
              monthLabels={assetChartData.monthLabels}
              estimatedIndices={assetChartData.estimatedIndices}
              gapAfterIndices={assetChartData.gapAfterIndices}
              series={assetChartData.assetSeries}
              testIDPrefix="asset-trend"
            />
          </>
        ) : (
          <View style={styles.chartPlaceholder}>
            <AppText color="secondary" align="center">
              Select at least 2 available months to show this trend.
            </AppText>
          </View>
        )}
      </PremiumCard> : null}
      {customRangeOpen ? (
        <CustomMonthRangeControls
          appliedRange={chartCustomRange}
          availableMonths={portfolioChartData.availableMonths}
          chartTitle="Trends"
          onCancel={() => setCustomRangeOpen(false)}
          onApply={(range) => {
            onCustomRangeChange(range);
            onRangeChange("Custom");
            setCustomRangeOpen(false);
          }}
          testIDPrefix="portfolio-custom-range"
        />
      ) : null}
    </FadeInView>
  );
}
