import { useState, type Dispatch, type SetStateAction } from "react";
import { Ionicons } from "@expo/vector-icons";
import { Pressable, View } from "react-native";

import {
  AppText,
  DisclosureButton,
  MaskedValue,
  PremiumCard,
  ValuePair,
  type AdaptiveLayoutMode,
} from "@/src/components/common";
import { formatMonthYear } from "@/src/domain/dates";
import {
  formatCompactINR,
  formatINR,
  formatPercentage,
} from "@/src/domain/formatters";
import { useTheme } from "@/src/theme";

import { useStyles } from "./dashboardStyles";
import { DashboardXirrDetails, DashboardXirrTile } from "./DashboardXirr";
import {
  formatPendingPricesLabel,
  formatSignedCompactINR,
  formatSignedINR,
  getMonthlyActivitySummary,
  getQuoteStatus,
  returnsPointDifferentWays,
} from "./dashboardViewModel";
import type { DashboardState } from "./useDashboard";

const PRICE_ROW_HIT_SLOP = { bottom: 8, top: 8 };

type DashboardPortfolioHeroProps = {
  adaptiveLayoutMode: AdaptiveLayoutMode;
  currentDate: Date;
  dashboard: DashboardState;
  hasCompleteValuation: boolean;
  isMinimalMode: boolean;
  onReviewPayouts?: (assetId: string) => void;
  onConfirmPayouts?: () => void;
  onOpenProgress?: () => void;
  onSetBasis?: () => void;
  pendingFuturesCount: number;
  setShowPerformance: Dispatch<SetStateAction<boolean>>;
  setShowPriceDetails: Dispatch<SetStateAction<boolean>>;
  showPerformance: boolean;
  showPriceDetails: boolean;
};

/**
 * The Dashboard's answer at a glance (#782, #875): the portfolio value, then
 * invested and P&L as a labelled pair, return and this month as two tiles, and
 * price status as a chip. When P&L and XIRR point different ways, one line says
 * what each measures. Explanations sit one tap away.
 */
export function DashboardPortfolioHero({
  adaptiveLayoutMode,
  currentDate,
  dashboard,
  hasCompleteValuation,
  isMinimalMode,
  onReviewPayouts,
  onConfirmPayouts,
  onOpenProgress,
  onSetBasis,
  pendingFuturesCount,
  setShowPerformance,
  setShowPriceDetails,
  showPerformance,
  showPriceDetails,
}: DashboardPortfolioHeroProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [showXirrDetails, setShowXirrDetails] = useState(false);
  const dayChangeAmount = formatSignedINR(dashboard.dayChange.absolute);
  const totalInvested = dashboard.rollupTotals.totalInvested;
  const totalPnL = dashboard.rollupTotals.pnl;
  const totalPnLPct = dashboard.rollupTotals.pnlPct;
  const pendingHoldings = dashboard.rollupTotals.valuationCoverage.pendingHoldings;
  const pnlScope = dashboard.futuresContributions.length || dashboard.epfSummary.accountCount ? "Portfolio" : "Holdings";
  // While a holding has no price, the invested amount is the number that is
  // known; the hero shows it instead of a status heading.
  const showInvestedHero = dashboard.totalValue === null && pendingFuturesCount === 0
    && dashboard.investedCapitalComplete;
  const showPerformanceArea = !isMinimalMode || showPerformance;
  const stackTiles = adaptiveLayoutMode !== "standard";
  const investedLabel = pendingFuturesCount > 0 ? "Known invested"
    : pnlScope === "Holdings" ? "Invested in holdings" : "Invested";
  const returnsDiffer = showPerformanceArea && !showInvestedHero
    && returnsPointDifferentWays(totalPnL, dashboard.wholePortfolioXirr);
  const quoteStatus = getQuoteStatus({
    hasFutures: dashboard.futuresContributions.length > 0,
    isRefreshing: dashboard.isRefreshing,
    quoteFailed: dashboard.quoteFailed.length,
    quoteFreshness: dashboard.quoteFreshness,
    quoteTimedOut: dashboard.quoteTimedOut.length,
    refreshError: dashboard.refreshError,
  });

  return (
    <PremiumCard section style={styles.heroCard} testID="dashboard-portfolio-hero">
      <AppText color="secondary" variant="caption" weight="bold">
        {showInvestedHero ? "Invested" : "Portfolio value"}
      </AppText>
      <MaskedValue
        adjustsFontSizeToFit
        exactValue={showInvestedHero ? formatINR(totalInvested)
          : dashboard.totalValue === null ? undefined : formatINR(dashboard.totalValue)}
        masked={dashboard.maskWealthValues && (showInvestedHero || dashboard.totalValue !== null)}
        minimumFontScale={0.74}
        numberOfLines={1}
        testID="dashboard-hero-value"
        value={showInvestedHero ? formatCompactINR(totalInvested)
          : dashboard.totalValue === null ? "Valuation pending" : formatCompactINR(dashboard.totalValue)}
        variant="hero"
        weight="bold"
      />
      {showInvestedHero ? (
        <AppText color="secondary" variant="caption">Current value needs every price</AppText>
      ) : null}
      {!hasCompleteValuation && pendingFuturesCount > 0 ? (
        <AppText color="secondary" style={styles.heroContextText} variant="caption">
          {`${pendingFuturesCount} Futures wallet${pendingFuturesCount === 1 ? "" : "s"} pending. Review below to complete the total.`}
        </AppText>
      ) : null}
      {!hasCompleteValuation && pendingFuturesCount === 0 && pendingHoldings > 0 ? (
        <Pressable
          accessibilityHint="Refreshes prices"
          accessibilityRole="button"
          hitSlop={PRICE_ROW_HIT_SLOP}
          onPress={() => { void dashboard.refresh(); }}
          style={styles.statusChip}
          testID="dashboard-pending-prices"
        >
          <Ionicons color={colors.warning} name="alert-circle-outline" size={16} />
          <AppText style={[styles.priceDisclosureLabel, styles.warningText]} variant="caption" weight="medium">
            {`${formatPendingPricesLabel(pendingHoldings)} · Refresh`}
          </AppText>
        </Pressable>
      ) : null}
      {isMinimalMode ? (
        <DisclosureButton
          expanded={showPerformance}
          onPress={() => setShowPerformance((visible) => !visible)}
          testID="dashboard-performance-toggle"
          title="Invested & returns"
        />
      ) : null}
      {showPerformanceArea && !showInvestedHero ? (
        // Each figure is labelled before its signed colour (#875, principle 6).
        <ValuePair
          end={{
            label: `${pnlScope} P&L`,
            children: totalPnL === null ? (
              <AppText color="secondary" variant="section" weight="bold">Unavailable</AppText>
            ) : (
              <>
                <MaskedValue
                  exactValue={formatSignedINR(totalPnL)}
                  masked={dashboard.maskWealthValues}
                  style={totalPnL >= 0 ? styles.positiveText : styles.negativeText}
                  testID="dashboard-pnl"
                  value={formatSignedCompactINR(totalPnL)}
                  variant="section"
                  weight="bold"
                />
                {totalPnLPct !== null ? (
                  <AppText
                    accessibilityLabel={`${pnlScope} P&L percentage ${formatPercentage(totalPnLPct)}`}
                    style={totalPnLPct >= 0 ? styles.positiveText : styles.negativeText}
                    testID="dashboard-pnl-percent"
                    variant="caption"
                    weight="bold"
                  >
                    {formatPercentage(totalPnLPct)}
                  </AppText>
                ) : null}
              </>
            ),
          }}
          start={{
            label: investedLabel,
            testID: "dashboard-invested-context",
            children: dashboard.investedCapitalComplete ? (
              <MaskedValue
                exactValue={formatINR(totalInvested)}
                masked={dashboard.maskWealthValues}
                testID="dashboard-invested"
                value={formatCompactINR(totalInvested)}
                variant="section"
                weight="bold"
              />
            ) : (
              <AppText color="secondary" testID="dashboard-invested" variant="section" weight="bold">Unknown</AppText>
            ),
          }}
          testID="dashboard-top-metrics"
        />
      ) : null}
      {showPerformanceArea ? (
        <View style={[styles.glanceTiles, stackTiles && styles.glanceTilesStacked]}>
          <DashboardXirrTile
            expanded={showXirrDetails}
            onToggle={() => setShowXirrDetails((visible) => !visible)}
            stacked={stackTiles}
            summary={dashboard.wholePortfolioXirr}
          />
          {!isMinimalMode ? <MonthTile currentDate={currentDate} dashboard={dashboard} stacked={stackTiles} /> : null}
        </View>
      ) : null}
      {returnsDiffer ? (
        <AppText color="secondary" testID="dashboard-returns-differ" variant="caption">
          These differ: P&amp;L compares today&apos;s value with what you paid. XIRR also counts Cash and when each amount moved.
        </AppText>
      ) : null}
      {showPerformanceArea && showXirrDetails ? (
        <DashboardXirrDetails
          masked={dashboard.maskWealthValues}
          names={dashboard.xirrNames}
          onConfirmPayouts={onConfirmPayouts}
          onOpenProgress={onOpenProgress}
          onReviewPayouts={onReviewPayouts}
          onSetBasis={onSetBasis}
          scope={dashboard.wholePortfolioXirrScope}
          summary={dashboard.wholePortfolioXirr}
        />
      ) : null}
      <View testID="dashboard-quote-card" accessibilityLiveRegion="polite">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Price details. ${quoteStatus.title}`}
          accessibilityState={{ expanded: showPriceDetails }}
          hitSlop={PRICE_ROW_HIT_SLOP}
          onPress={() => setShowPriceDetails((visible) => !visible)}
          style={styles.statusChip}
          testID="dashboard-price-details-toggle"
        >
          <AppText color="secondary" style={[styles.priceDisclosureLabel, quoteStatus.prominent && styles.warningText]} variant="caption" weight="medium">
            {quoteStatus.title}
          </AppText>
          <Ionicons
            color={quoteStatus.prominent ? colors.warning : colors.text.secondary}
            name={showPriceDetails ? "chevron-up" : "chevron-down"}
            size={14}
          />
        </Pressable>
        {showPriceDetails ? (
          <View style={styles.priceDetails} testID="dashboard-price-details">
            {(dashboard.isRefreshing || dashboard.quoteFailed.length > 0 || dashboard.quoteTimedOut.length > 0) && (
              dashboard.quoteFreshness.stale > 0 || dashboard.quoteFreshness.manual > 0 || dashboard.quoteFreshness.missing > 0
            ) ? (
              <AppText color="secondary" variant="caption">
                {[
                  dashboard.quoteFreshness.stale > 0 ? "Older prices remain in use" : "",
                  dashboard.quoteFreshness.manual > 0 ? "Manual prices included" : "",
                  dashboard.quoteFreshness.missing > 0 ? "Some prices are missing" : "",
                ].filter(Boolean).join(". ")}
              </AppText>
            ) : null}
            <AppText color="secondary" variant="caption">
              Current holdings, cash and recorded {dashboard.epfSummary.accountCount ? "PPF/EPF" : "PPF"} balances, using available prices. Not a month-end snapshot.
            </AppText>
            <AppText color="secondary" variant="caption">{quoteStatus.detail}</AppText>
            {hasCompleteValuation && dashboard.quoteFreshness.total > 0 ? (
              <AppText color="secondary" variant="caption">
                {dashboard.maskWealthValues
                  ? `${formatPercentage(dashboard.dayChange.percentage)} at saved quotes`
                  : `${dayChangeAmount} (${formatPercentage(dashboard.dayChange.percentage)}) at saved quotes`}
              </AppText>
            ) : null}
            <AppText color="secondary" variant="caption">
              Saved-quote movement is not your portfolio return and may cover different price dates.
            </AppText>
            {!dashboard.maskWealthValues && dashboard.totalValue !== null ? (
              <AppText color="secondary" testID="dashboard-exact-values" variant="caption">
                Exact values: portfolio {formatINR(dashboard.totalValue)} · invested {dashboard.investedCapitalComplete ? formatINR(totalInvested) : "unknown"}
                {totalPnL === null ? "" : ` · ${pnlScope.toLowerCase()} P&L ${formatSignedINR(totalPnL)}`}
              </AppText>
            ) : null}
          </View>
        ) : null}
      </View>
    </PremiumCard>
  );
}

/** Money put in this month, as a tile beside the return (#782, #875). */
function MonthTile({ currentDate, dashboard, stacked }: { currentDate: Date; dashboard: DashboardState; stacked: boolean }) {
  const styles = useStyles();
  const { cashChange, investment } = dashboard.monthlyMetrics;
  const summary = getMonthlyActivitySummary({ cashChange, investment });
  const quiet = summary.invested === null && summary.cash === null;
  return (
    <View
      accessibilityLabel={`${formatMonthYear(currentDate)} activity`}
      style={[styles.glanceTile, stacked && styles.glanceTileFull]}
      testID="dashboard-monthly-context"
    >
      <AppText color="secondary" variant="caption">{`Put in · ${formatMonthYear(currentDate)}`}</AppText>
      {quiet && !dashboard.maskWealthValues ? (
        <>
          <AppText color="secondary" weight="bold">Nothing yet</AppText>
          <AppText color="secondary" variant="caption">No purchases or Cash moves</AppText>
        </>
      ) : null}
      {summary.invested !== null || dashboard.maskWealthValues ? (
        <AppText testID="dashboard-month-invested">
          <MaskedValue
            exactValue={formatINR(investment)}
            masked={dashboard.maskWealthValues}
            value={formatCompactINR(investment)}
            weight="bold"
          />
          <AppText color="secondary" variant="caption"> invested</AppText>
        </AppText>
      ) : null}
      {summary.cash !== null || dashboard.maskWealthValues ? (
        <AppText color="secondary" testID="dashboard-month-cash" variant="caption">
          {"Cash "}
          <MaskedValue
            color="secondary"
            exactValue={formatSignedINR(cashChange)}
            masked={dashboard.maskWealthValues}
            value={formatSignedCompactINR(cashChange)}
            variant="caption"
          />
        </AppText>
      ) : null}
    </View>
  );
}
