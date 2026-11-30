import { Ionicons } from "@expo/vector-icons";
import { Pressable, TextInput, useWindowDimensions, View } from "react-native";

import { AppButton, AppText, CategoryIcon, EmptyState, SegmentedControl, type SegmentedOption } from "@/src/components/common";
import { useTheme } from "@/src/theme";
import type { HoldingsChangeBasis } from "@/src/types";

import { HoldingTypeMenu } from "./HoldingsFilters";
import type { HoldingFilter, HoldingSort, HoldingTypeFilter } from "./holdingsReview";
import { useStyles } from "./holdingsStyles";
import { getFilterButtonText, getFilterLabel, getListOrderText, getQuoteStatus } from "./holdingsViewModel";

export function HoldingsSearchField({
  onChange,
  value,
}: {
  onChange: (query: string) => void;
  value: string;
}) {
  const { colors } = useTheme();
  const styles = useStyles();

  return (
    <View style={styles.searchField}>
      <Ionicons
        accessible={false}
        name="search-outline"
        size={20}
        color={colors.text.secondary}
      />
      <TextInput
        accessibilityLabel="Search holdings"
        onChangeText={onChange}
        placeholder="Find a holding"
        placeholderTextColor={colors.text.secondary}
        style={styles.searchInput}
        testID="holdings-search-input"
        value={value}
      />
    </View>
  );
}

export function ResumeSetupRow({
  onResume,
  savedCount,
}: {
  onResume: () => void;
  savedCount: number;
}) {
  const styles = useStyles();

  return (
    <View style={styles.resumeRow} testID="holdings-continue-setup">
      <View style={styles.flex}>
        <AppText weight="bold">Resume setup</AppText>
        <AppText color="secondary" variant="caption">
          {savedCount} saved locally.
        </AppText>
      </View>
      <AppButton
        onPress={onResume}
        testID="holdings-continue-setup-button"
        title="Resume"
        variant="secondary"
      />
    </View>
  );
}

export function QuoteHealthRow({
  onShowDetails,
  quoteStatus,
}: {
  onShowDetails: () => void;
  quoteStatus: ReturnType<typeof getQuoteStatus>;
}) {
  const styles = useStyles();

  return (
    <View
      accessibilityLiveRegion={quoteStatus.prominent ? "polite" : "none"}
      style={[
        styles.quoteStatus,
        quoteStatus.prominent && styles.quoteStatusProminent,
      ]}
      testID="holdings-quote-health"
    >
      <CategoryIcon assetClass="neutral" size={18} />
      <View style={styles.quoteStatusCopy}>
        <AppText
          style={quoteStatus.prominent ? styles.warningText : undefined}
          variant="caption"
          weight="bold"
        >
          {quoteStatus.title}
        </AppText>
      </View>
      <AppButton
        onPress={onShowDetails}
        style={styles.quoteDetailsAction}
        title="Details"
        variant="ghost"
      />
    </View>
  );
}

export function PendingValuationsRow({
  count,
  onRefresh,
}: {
  count: number;
  onRefresh: () => void;
}) {
  const styles = useStyles();
  const { width, fontScale } = useWindowDimensions();

  return (
    <View
      style={[styles.pendingValuationRow, (width < 400 || fontScale > 1.15) && styles.stackedContent]}
      testID="holdings-pending-valuations"
    >
      <View style={styles.pendingValuationCopy}>
        <AppText weight="bold">
          {count} valuation
          {count === 1 ? "" : "s"} pending
        </AppText>
        <AppText color="secondary" variant="caption">
          Invested values remain available. Current totals and allocation
          are incomplete.
        </AppText>
      </View>
      <AppButton
        title="Refresh prices"
        testID="holdings-refresh-pending-prices"
        onPress={onRefresh}
      />
    </View>
  );
}

export function NoHoldingsState({
  onAddTrade,
  onOpenAddPanel,
  onQuickSetup,
  savedCount,
}: {
  onAddTrade?: () => void;
  onOpenAddPanel: () => void;
  onQuickSetup?: () => void;
  savedCount: number;
}) {
  return (
    <EmptyState
      actionLabel={
        onQuickSetup
          ? savedCount > 0
            ? "Continue portfolio setup"
            : "Set up your portfolio"
          : onAddTrade
            ? "Add Holding"
            : undefined
      }
      actionTestID={
        onQuickSetup ? "quick-setup-button" : "add-trade-button"
      }
      message={
        savedCount > 0
          ? `${savedCount} confirmed ${savedCount === 1 ? "holding is" : "holdings are"} saved locally.`
          : onQuickSetup
            ? "Choose manual entry or import holdings and transaction history."
            : "Holdings are created automatically from your portfolio entries."
      }
      title="No holdings yet"
      onAction={onQuickSetup ? onOpenAddPanel : onAddTrade}
      onSecondaryAction={onQuickSetup ? onAddTrade : undefined}
      secondaryActionLabel={onQuickSetup ? "Add one holding" : undefined}
      secondaryActionTestID="add-trade-button"
    />
  );
}

/** The market list's heading, Filter button and insights link (#860). */
const changeBasisOptions: SegmentedOption<HoldingsChangeBasis>[] = [
  { accessibilityLabel: "Overall gain since purchase", label: "Overall", testID: "holdings-change-overall", value: "overall" },
  { accessibilityLabel: "Change on the latest trading day", label: "Today", testID: "holdings-change-today", value: "today" },
];

export function MarketListControls({
  changeBasis,
  filter,
  minimal,
  onOpenFilters,
  onOpenInsights,
  onSelectChangeBasis,
  onSelectType,
  sort,
  type,
  types,
}: {
  /** What each row's P&L shows (#901); the switch appears only where rows show P&L. */
  changeBasis: HoldingsChangeBasis;
  filter: HoldingFilter;
  minimal: boolean;
  onOpenFilters: () => void;
  onOpenInsights: () => void;
  onSelectChangeBasis: (basis: HoldingsChangeBasis) => void;
  onSelectType: (type: HoldingTypeFilter) => void;
  sort: HoldingSort;
  type: HoldingTypeFilter;
  types: HoldingTypeFilter[];
}) {
  const { colors } = useTheme();
  const styles = useStyles();

  return (
    <>
      <View style={styles.listHeading}>
        <AppText
          color="secondary"
          testID="holdings-allocation-scope"
          variant="caption"
        >
          {/* Standard keeps the weight note under the list so the
              controls fit on one line (#874). */}
          {minimal
            ? `${getListOrderText(sort)} · Weight excludes cash and PPF`
            : getListOrderText(sort)}
        </AppText>
        <View style={styles.listActions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Filter and sort holdings. Showing ${getFilterLabel(filter)}, ${getListOrderText(sort)}`}
            onPress={onOpenFilters}
            style={styles.listAction}
            testID="holdings-filter-toggle"
          >
            <Ionicons
              accessible={false}
              name="options-outline"
              size={18}
              color={colors.text.primary}
            />
            <AppText testID="holdings-filter-label" variant="caption" weight="bold">
              {getFilterButtonText(filter)}
            </AppText>
          </Pressable>
          {types.length > 2 || type !== "all" ? (
            <HoldingTypeMenu onSelect={onSelectType} selected={type} types={types} />
          ) : null}
          {!minimal ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Portfolio insights"
              onPress={onOpenInsights}
              style={styles.listAction}
              testID="holdings-insights-button"
            >
              <AppText variant="caption">Insights</AppText>
              <Ionicons
                accessible={false}
                name="chevron-forward"
                size={16}
                color={colors.text.primary}
              />
            </Pressable>
          ) : null}
        </View>
      </View>
      {!minimal ? (
        <SegmentedControl
          accessibilityLabel="Show gain"
          onSelect={onSelectChangeBasis}
          options={changeBasisOptions}
          selected={changeBasis}
          testID="holdings-change-basis"
        />
      ) : null}
    </>
  );
}
