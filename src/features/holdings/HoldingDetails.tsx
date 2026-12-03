import { useRef, type RefObject } from "react";
import { Modal, ScrollView, type ScrollViewInstance, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  AppButton,
  AppText,
  CategoryIcon,
  GroupedListRow,
  IconButton,
  MaskedValue,
  PremiumCard,
  SectionHeader,
  StatusBadge,
  ValuePair,
} from "@/src/components/common";
import { useReducedMotionPreference } from "@/src/hooks";
import { instrumentTypeLabel } from "@/src/domain/assets";
import { formatCompactINR, formatDate, formatINR, formatPercentage } from "@/src/domain/formatters";
import { getHoldingQuoteContext } from "@/src/services/quotes";
import { canRecordPayouts, payoutsSummary } from "@/src/features/payouts/payoutForm";
import type { Asset, Distribution, DistributionCoverage, OpeningPosition, QuoteCache, Trade } from "@/src/types";

import type { XirrSummary } from "@/src/domain/xirrSummary";

import { AssetHistoryPanel } from "./AssetHistoryPanel";
import { HoldingXirrPanel, HoldingXirrRate, HoldingXirrReason } from "./HoldingXirrPanel";
import { getFirstRecordedPurchase, type HoldingReviewItem } from "./holdingsReview";
import { useStyles } from "./holdingsStyles";
import { formatClassification, formatQuantity, formatSignedINR } from "./holdingsViewModel";

export type HoldingDetailsProps = {
  allocationAvailable: boolean;
  assets: Asset[];
  item: HoldingReviewItem;
  masked: boolean;
  minimal: boolean;
  now: Date;
  openingPositions: OpeningPosition[];
  /** Dividends and other payouts, shown for holdings that can pay them. */
  payouts?: { coverage: readonly DistributionCoverage[]; distributions: readonly Distribution[] };
  /** Saved quotes: the label needs the fetch time to tell a fresh close from a stale one (#938). */
  quoteCache?: QuoteCache;
  recordsVisible: boolean;
  trades: Trade[];
  /** Annualised return; Minimal mode keeps it behind the records disclosure. */
  xirr?: XirrSummary;
  onToggleRecords: () => void;
  onReviewOpeningPosition?: (id: string) => void;
  onReviewTrades?: (id: string) => void;
  onSellRedeem?: (id: string) => void;
  onRecordPurchase?: (assetId?: string) => void;
  onReviewPayouts?: (assetId: string) => void;
};

type HoldingDetailModalProps = Omit<HoldingDetailsProps, "item" | "recordsVisible" | "onToggleRecords" | "xirr"> & {
  closeDetail: () => void;
  detailScrollOffsetRef: RefObject<number>;
  isActive: boolean;
  selectedItem: HoldingReviewItem;
  selectedRecordsVisible: boolean;
  setSelectedRecordsVisible: (update: (visible: boolean) => boolean) => void;
  statusMessage?: string;
  toggleMaskWealthValues: () => void;
  xirrFor?: (assetId: string) => XirrSummary;
};

/** The full-screen detail for one holding, opened from a Holdings row. */
export function HoldingDetailModal({
  allocationAvailable,
  assets,
  closeDetail,
  detailScrollOffsetRef,
  isActive,
  masked: maskWealthValues,
  minimal: isMinimalMode,
  now: observedAt,
  onRecordPurchase,
  onReviewOpeningPosition,
  onReviewPayouts,
  onReviewTrades,
  onSellRedeem,
  openingPositions,
  payouts,
  quoteCache,
  selectedItem,
  selectedRecordsVisible,
  setSelectedRecordsVisible,
  statusMessage,
  toggleMaskWealthValues,
  trades,
  xirrFor,
}: HoldingDetailModalProps) {
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const isReducedMotionEnabled = useReducedMotionPreference();
  const detailScrollRef = useRef<ScrollViewInstance>(null);
  return (
    <Modal
      animationType={isReducedMotionEnabled ? "none" : "fade"}
      visible={isActive}
      onRequestClose={closeDetail}
      onShow={() =>
        detailScrollRef.current?.scrollTo({
          animated: false,
          y: detailScrollOffsetRef.current,
        })
      }
      testID="holding-detail-modal"
    >
      <View
        accessibilityViewIsModal
        style={[
          styles.detailScreen,
          { paddingTop: insets.top, paddingBottom: insets.bottom },
        ]}
      >
        <View style={styles.detailHeader}>
          <IconButton
            accessibilityLabel="Back to holdings"
            icon="arrow-back"
            onPress={closeDetail}
            testID="holding-detail-back"
          />
          <AppText style={styles.flex} weight="bold">
            Holding details
          </AppText>
          <IconButton
            accessibilityLabel={
              maskWealthValues ? "Show values" : "Hide values"
            }
            icon={maskWealthValues ? "eye-off-outline" : "eye-outline"}
            onPress={toggleMaskWealthValues}
            plain
            testID="holding-detail-mask"
          />
        </View>
        {statusMessage ? (
          <View
            accessibilityLiveRegion="polite"
            style={styles.detailStatus}
            testID="holding-detail-status-message"
          >
            <PremiumCard style={styles.statusCard}>
              <AppText style={styles.positiveText} weight="bold">
                {statusMessage}
              </AppText>
            </PremiumCard>
          </View>
        ) : null}
        <ScrollView
          contentContainerStyle={styles.detailContent}
          onScroll={(event) => {
            detailScrollOffsetRef.current = event.nativeEvent.contentOffset.y;
          }}
          ref={detailScrollRef}
          scrollEventThrottle={16}
          testID="holding-detail-scroll"
        >
          <HoldingDetails
            key={selectedItem.holding.asset.id}
            allocationAvailable={allocationAvailable}
            item={selectedItem}
            assets={assets}
            masked={maskWealthValues}
            minimal={isMinimalMode}
            now={observedAt}
            openingPositions={openingPositions}
            payouts={payouts}
            quoteCache={quoteCache}
            recordsVisible={selectedRecordsVisible}
            trades={trades}
            xirr={xirrFor?.(selectedItem.holding.asset.id)}
            onToggleRecords={() =>
              setSelectedRecordsVisible((visible) => !visible)
            }
            onReviewOpeningPosition={
              onReviewOpeningPosition
                ? (id) => onReviewOpeningPosition(id)
                : undefined
            }
            onReviewTrades={
              onReviewTrades
                ? (id) => onReviewTrades(id)
                : undefined
            }
            onSellRedeem={
              onSellRedeem
                ? (id) => onSellRedeem(id)
                : undefined
            }
            onRecordPurchase={onRecordPurchase}
            onReviewPayouts={onReviewPayouts}
          />
        </ScrollView>
      </View>
    </Modal>
  );
}

export function HoldingDetails({
  allocationAvailable,
  assets,
  item,
  masked,
  minimal,
  now,
  openingPositions,
  payouts,
  quoteCache,
  recordsVisible,
  onReviewOpeningPosition,
  onReviewPayouts,
  onReviewTrades,
  onSellRedeem,
  onRecordPurchase,
  onToggleRecords,
  trades,
  xirr,
}: HoldingDetailsProps) {
  const styles = useStyles();
  const { holding } = item;
  const isPending = holding.valuation.status === "pending";
  const positive = (holding.unrealisedPnL ?? 0) >= 0;
  const assetOpeningPositions = openingPositions.filter(
    (position) => position.assetId === holding.asset.id,
  );
  const assetTrades = trades.filter((trade) => trade.assetId === holding.asset.id);
  const firstPurchase = getFirstRecordedPurchase(assetOpeningPositions, assetTrades);
  const quoteContext = getHoldingQuoteContext(holding, quoteCache?.[holding.asset.id], now);
  const showXirr = Boolean(xirr) && (!minimal || recordsVisible) &&
    holding.asset.assetClass !== "cash" && holding.asset.instrumentType !== "ppf";
  const currentValueText = holding.currentValue === null
    ? "Valuation pending"
    : formatINR(holding.currentValue);
  return (
    <View
      style={styles.expandedSection}
      testID={`holding-expanded-${holding.asset.id}`}
    >
      {/* Answer (#877, #875): identity and value, invested beside P&L, then XIRR. */}
      <View style={styles.detailIdentity}>
        <CategoryIcon assetClass={holding.asset.assetClass} size={28} />
        <View style={styles.flex}>
          <AppText variant="title" weight="bold">
            {holding.asset.name}
          </AppText>
          <AppText color="secondary" variant="caption">
            {holding.asset.symbol} ·{" "}
            {instrumentTypeLabel(holding.asset.instrumentType ?? "other")} · INR
          </AppText>
        </View>
      </View>
      <View style={styles.detailValuation} testID="holding-detail-valuation">
        <View style={styles.detailValueHeader}>
          <AppText color="secondary" variant="caption">
            Current value
          </AppText>
          <StatusBadge label={quoteContext.label} testID={`holding-quote-context-${holding.asset.id}`} />
        </View>
        <MaskedValue
          masked={masked && !isPending}
          value={currentValueText}
          variant={holding.currentValue !== null && currentValueText.length > 14 ? "title" : "hero"}
          weight="bold"
        />
        {/* Invested and the P&L it produced, each labelled first (#875). */}
        <ValuePair
          end={{
            label: "Unrealised P&L",
            children: (
              <>
                <View testID="holding-detail-pnl">
                  <MaskedValue
                    masked={masked && holding.unrealisedPnL !== null}
                    style={[
                      styles.holdingNumber,
                      isPending ? undefined : positive ? styles.positiveText : styles.negativeText,
                    ]}
                    value={holding.unrealisedPnL === null ? "Unavailable" : formatSignedINR(holding.unrealisedPnL)}
                    variant="section"
                    weight="bold"
                  />
                </View>
                {holding.unrealisedPnLPct !== null ? (
                  <View testID="holding-detail-pnl-percent">
                    <AppText
                      style={[styles.holdingNumber, positive ? styles.positiveText : styles.negativeText]}
                      variant="caption"
                      weight="bold"
                    >
                      {formatPercentage(holding.unrealisedPnLPct)}
                    </AppText>
                  </View>
                ) : null}
              </>
            ),
          }}
          start={{
            label: "Invested in remaining units",
            testID: "holding-detail-invested",
            children: (
              <MaskedValue
                masked={masked}
                style={styles.holdingNumber}
                value={formatINR(holding.totalInvested)}
                variant="section"
                weight="bold"
              />
            ),
          }}
          testID="holding-detail-pair"
        />
        {showXirr && xirr ? (
          <View style={styles.detailXirrLine}>
            <AppText color="secondary" variant="caption">Annualised (XIRR)</AppText>
            <HoldingXirrRate summary={xirr} />
          </View>
        ) : null}
        {showXirr && xirr ? <HoldingXirrReason summary={xirr} /> : null}
      </View>

      {/* Evidence: history, position, then how the XIRR was worked out. */}
      <AssetHistoryPanel asset={holding.asset} assets={assets} openingPositions={openingPositions} trades={trades} masked={masked} minimal={minimal} />
      <View style={styles.detailPosition} testID="holding-detail-position">
        <SectionHeader title="Your position" />
        <View style={styles.detailGrid}>
          <Detail
            label="Quantity"
            testID={`holding-quantity-${holding.asset.id}`}
            value={formatQuantity(holding.totalUnits)}
          />
          <Detail label="Avg cost" value={formatINR(holding.averageCostPrice)} />
          <Detail
            label="Current price"
            value={
              holding.currentPrice === null
                ? "Unavailable"
                : formatINR(holding.currentPrice)
            }
          />
          <Detail
            label="Market holdings share"
            value={
              allocationAvailable && !isPending
                ? `${item.allocationPct.toFixed(1)}%`
                : "Unavailable"
            }
          />
          <Detail
            label="First recorded purchase"
            value={firstPurchase ? formatDate(firstPurchase) : "Unknown"}
          />
        </View>
      </View>
      {showXirr && xirr ? (
        <HoldingXirrPanel assetId={holding.asset.id} masked={masked} summary={xirr} />
      ) : null}

      {/* Actions, in one group; records open in place below it. */}
      <View style={styles.detailActions} testID="holding-primary-actions">
        <SectionHeader title="Actions" />
        {isPending && onReviewOpeningPosition && assetOpeningPositions[0] ? (
          <GroupedListRow
            title="Enter manual price"
            meta="Value this holding until a quote is available"
            showChevron
            testID={`holding-enter-manual-price-${holding.asset.id}`}
            onPress={() => onReviewOpeningPosition(assetOpeningPositions[0].id)}
          />
        ) : null}
        {onRecordPurchase ? <GroupedListRow title="Record purchase" meta="Add units funded from Cash" showChevron
          testID={`holding-record-purchase-${holding.asset.id}`} onPress={() => onRecordPurchase(holding.asset.id)} /> : null}
        {onReviewPayouts && payouts && canRecordPayouts(holding.asset) ? (
          <GroupedListRow
            title="Dividends and payouts"
            meta={payoutsSummary(
              payouts.distributions,
              payouts.coverage.find((item) => item.assetId === holding.asset.id),
              holding.asset.id,
            )}
            showChevron
            testID={`holding-payouts-${holding.asset.id}`}
            onPress={() => onReviewPayouts(holding.asset.id)}
          />
        ) : null}
        {onSellRedeem ? (
          <GroupedListRow
            title="Sell / redeem"
            meta="Record a disposal and its cash proceeds"
            showChevron
            testID={`holding-sell-redeem-${holding.asset.id}`}
            onPress={() => onSellRedeem(holding.asset.id)}
          />
        ) : null}
        {(onReviewOpeningPosition && assetOpeningPositions.length > 0) ||
        (onReviewTrades && assetTrades.length > 0) ? (
          <GroupedListRow
            title={recordsVisible ? "Hide records" : "View records"}
            meta="Opening positions and corrections"
            expanded={recordsVisible}
            testID="holding-view-records"
            onPress={onToggleRecords}
          />
        ) : null}
      </View>
      {recordsVisible && onReviewOpeningPosition && assetOpeningPositions.length > 0 ? (
        <View style={styles.openingRecords}>
          <AppText color="secondary" variant="caption" weight="bold">
            Opening {assetOpeningPositions.length === 1 ? "record" : "records"}
          </AppText>
          {assetOpeningPositions.map((position) => (
            <View key={position.id} style={styles.openingRecordRow}>
              <View style={styles.openingRecordCopy}>
                <AppText variant="caption" weight="bold">
                  {position.date === null
                    ? "First purchase date unknown"
                    : formatDate(position.date)}
                </AppText>
                <AppText color="secondary" variant="caption">
                  {formatQuantity(position.quantity)} units · avg{" "}
                  {formatCompactINR(position.averageCostPrice)}
                </AppText>
              </View>
              <AppButton
                title="Review"
                variant="secondary"
                testID={`review-opening-position-${position.id}`}
                onPress={() => onReviewOpeningPosition(position.id)}
              />
            </View>
          ))}
        </View>
      ) : null}

      {recordsVisible && onReviewTrades && assetTrades.length > 0 ? (
        <AppButton
          title={`Review ${assetTrades.length} ${assetTrades.length === 1 ? "transaction" : "transactions"}`}
          variant="secondary"
          testID={`review-transactions-${holding.asset.id}`}
          onPress={() => onReviewTrades(holding.asset.id)}
        />
      ) : null}

      <AppText color="secondary" variant="caption">
        {formatClassification(item)}. Market holdings share excludes cash and PPF.
        Purchase date is based on recorded history.
      </AppText>
    </View>
  );
}

export function Detail({
  label,
  masked,
  subdued,
  testID,
  tone,
  value,
}: {
  label: string;
  masked?: boolean;
  subdued?: boolean;
  testID?: string;
  tone?: "negative" | "positive";
  value: string;
}) {
  const styles = useStyles();
  return (
    <View style={styles.detail} testID={testID}>
      <AppText color="secondary" variant="caption">
        {label}
      </AppText>
      <MaskedValue
        color={subdued ? "secondary" : undefined}
        masked={masked}
        style={
          tone === "positive"
            ? styles.positiveText
            : tone === "negative"
              ? styles.negativeText
              : undefined
        }
        value={value}
        variant="caption"
        weight={subdued ? "medium" : "bold"}
      />
    </View>
  );
}
