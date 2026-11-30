import { memo, type ComponentProps } from "react";
import { Pressable, View, useWindowDimensions } from "react-native";

import {
  AppText,
  MaskedValue,
  Skeleton,
  androidRipple,
  getPressedStateStyle,
} from "@/src/components/common";
import { formatCompactINR, formatINR, formatPercentage } from "@/src/domain/formatters";

import type { HoldingDetailsProps } from "./HoldingDetails";
import { useStyles } from "./holdingsStyles";
import {
  formatHoldingWeight,
  formatSignedCompactINR,
  getHoldingRowAccessibilityLabel,
  getHoldingRowIdentity,
  getHoldingTodayChange,
} from "./holdingsViewModel";
import type { HoldingChangeDay } from "./useHoldings";

export function HoldingRow({
  allocationAvailable,
  changeDay,
  item,
  loadingPrice = false,
  masked,
  minimal,
  onPress,
}: Pick<
  HoldingDetailsProps,
  "allocationAvailable" | "item" | "masked" | "minimal"
> & {
  /**
   * Set when the list shows Today (#901): the trading day covered, or null
   * when no holding has a day change. Undefined shows the overall P&L.
   */
  changeDay?: HoldingChangeDay | null;
  /** Quotes are loading and this holding has no price yet: show placeholders (#783). */
  loadingPrice?: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const { holding } = item;
  const pending = holding.currentValue === null;
  const { width, fontScale } = useWindowDimensions();
  const weightAvailable = allocationAvailable && !pending;
  const identity = getHoldingRowIdentity(holding.asset);
  const stackIdentity = (width < 400 || fontScale > 1.15) &&
    (pending || holding.asset.name.length > 60);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={getHoldingRowAccessibilityLabel({
        changeDay,
        identity,
        item,
        masked,
        minimal,
        weightAvailable,
      })}
      accessibilityHint="Opens a separate holding detail panel"
      android_ripple={androidRipple()}
      onPress={onPress}
      style={({ pressed }) => [
        styles.holdingCard,
        pressed && styles.holdingCardPressed,
        getPressedStateStyle({ pressed }),
      ]}
      testID={`holding-row-${holding.asset.id}`}
    >
      {minimal ? (
        <MinimalRowBody
          identity={identity}
          item={item}
          loadingPrice={loadingPrice}
          masked={masked}
          stackIdentity={stackIdentity}
          weightAvailable={weightAvailable}
        />
      ) : (
        <StandardRowBody
          changeDay={changeDay}
          identity={identity}
          item={item}
          loadingPrice={loadingPrice}
          masked={masked}
          stackIdentity={stackIdentity}
          weightAvailable={weightAvailable}
        />
      )}
      {weightAvailable ? (
        <View
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={styles.holdingWeightTrack}
          testID={`holding-weight-track-${holding.asset.id}`}
        >
          <View
            style={[
              styles.holdingWeightFill,
              { width: `${Math.max(0, Math.min(100, item.allocationPct))}%` },
            ]}
          />
        </View>
      ) : null}
    </Pressable>
  );
}

type RowBodyProps = Pick<HoldingDetailsProps, "item" | "masked"> & {
  changeDay?: HoldingChangeDay | null;
  identity: string;
  loadingPrice: boolean;
  stackIdentity: boolean;
  weightAvailable: boolean;
};

function CurrentValue({ item, loadingPrice, masked, variant }: Pick<RowBodyProps, "item" | "loadingPrice" | "masked"> & {
  variant: "body" | "section";
}) {
  const styles = useStyles();
  const { holding } = item;
  const pending = holding.currentValue === null;
  if (pending && loadingPrice) return <Skeleton height={20} width={88} />;
  return (
    <MaskedValue
      style={styles.holdingNumber}
      variant={pending ? "body" : variant}
      exactValue={pending ? undefined : formatINR(holding.currentValue!)}
      masked={masked && !pending}
      value={pending ? "Valuation pending" : formatCompactINR(holding.currentValue!)}
      weight="bold"
    />
  );
}

/**
 * Standard row (#873): two lines, no repeated labels. Line one is the holding
 * and its current value; line two is identity and weight, then signed P&L.
 * Invested lives in the holding detail sheet.
 */
function StandardRowBody({ changeDay, identity, item, loadingPrice, masked, stackIdentity, weightAvailable }: RowBodyProps) {
  const styles = useStyles();
  const { holding } = item;
  // Today (#901) swaps the overall P&L for the day's change, in the same place.
  const today = changeDay === undefined ? null : getHoldingTodayChange(holding, changeDay);
  const pnl = today ? (today.kind === "value" ? today.amount : null) : holding.unrealisedPnL;
  const pnlPct = today ? (today.kind === "value" ? today.percentage : null) : holding.unrealisedPnLPct;
  const toneStyle = (value: number) => (value >= 0 ? styles.positiveText : styles.negativeText);
  return (
    <View style={styles.holdingLines}>
      <View style={[styles.compactRow, stackIdentity && styles.stackedContent]}>
        <AppText style={styles.flex} weight="medium">{holding.asset.name}</AppText>
        <View style={[styles.valueColumn, stackIdentity && styles.stackedValue]}>
          <CurrentValue item={item} loadingPrice={loadingPrice} masked={masked} variant="section" />
        </View>
      </View>
      <View style={styles.holdingSubline}>
        <View style={styles.holdingSublineStart}>
          <AppText color="secondary" style={styles.holdingSublineIdentity} variant="caption">
            {identity}
            {holding.quoteSource === "manual" ? " · Manual" : ""}
          </AppText>
          <AppText color="secondary" variant="caption">{" · "}</AppText>
          <View testID={`holding-weight-${holding.asset.id}`}>
            <AppText color="secondary" style={styles.holdingNumber} variant="caption">
              {weightAvailable ? formatHoldingWeight(item.allocationPct) : "—"}
            </AppText>
          </View>
        </View>
        {holding.currentValue === null && !loadingPrice ? (
          // No price yet: P&L is unknown, so keep the invested basis visible instead.
          <View style={styles.holdingSublineEnd} testID={`holding-invested-${holding.asset.id}`}>
            <AppText color="secondary" variant="caption">Invested </AppText>
            <MaskedValue
              exactValue={formatINR(holding.totalInvested)}
              masked={masked}
              style={styles.holdingNumber}
              value={formatCompactINR(holding.totalInvested)}
              variant="caption"
              weight="medium"
            />
          </View>
        ) : today?.kind === "note" ? (
          <View style={styles.holdingSublineEnd} testID={`holding-today-note-${holding.asset.id}`}>
            <AppText color="secondary" variant="caption">{today.text}</AppText>
          </View>
        ) : (
        <View style={styles.holdingSublineEnd}>
          <View testID={`holding-pnl-${holding.asset.id}`}>
            {pnl !== null ? (
              <MaskedValue
                exactValue={formatINR(pnl)}
                masked={masked}
                style={[styles.holdingNumber, toneStyle(pnl)]}
                value={formatSignedCompactINR(pnl)}
                variant="caption"
                weight="medium"
              />
            ) : loadingPrice ? <Skeleton height={14} width={56} /> : (
              <AppText color="secondary" variant="caption" weight="medium">—</AppText>
            )}
          </View>
          <AppText color="secondary" variant="caption"> · </AppText>
          <View testID={`holding-pnl-percent-${holding.asset.id}`}>
            {pnlPct !== null ? (
              <AppText style={[styles.holdingNumber, toneStyle(pnlPct)]} variant="caption" weight="medium">
                {formatPercentage(pnlPct)}
              </AppText>
            ) : loadingPrice ? <Skeleton height={14} width={40} /> : (
              <AppText color="secondary" variant="caption" weight="medium">—</AppText>
            )}
          </View>
        </View>
        )}
      </View>
    </View>
  );
}

/** Minimal row: unchanged by #873. */
function MinimalRowBody({ identity, item, loadingPrice, masked, stackIdentity, weightAvailable }: RowBodyProps) {
  const styles = useStyles();
  const { holding } = item;
  return (
    <>
      <View style={[styles.compactRow, stackIdentity && styles.stackedContent]}>
        <View style={styles.assetCopy}>
          <AppText weight="medium">{holding.asset.name}</AppText>
          <AppText color="secondary" variant="caption">
            {identity}
            {holding.quoteSource === "manual" ? " · Manual" : ""}
          </AppText>
        </View>
        <View style={[styles.valueColumn, stackIdentity && styles.stackedValue]}>
          <CurrentValue item={item} loadingPrice={loadingPrice} masked={masked} variant="section" />
        </View>
      </View>
      <View style={styles.holdingMetrics}>
        <View
          style={[styles.holdingMetric, styles.holdingWeightMetric, styles.minimalWeightMetric]}
          testID={`holding-weight-${holding.asset.id}`}
        >
          <AppText color="secondary" variant="caption">
            Weight
          </AppText>
          <AppText color={weightAvailable ? "primary" : "secondary"} style={styles.holdingNumber} weight="medium">
            {weightAvailable ? formatHoldingWeight(item.allocationPct) : "—"}
          </AppText>
        </View>
      </View>
    </>
  );
}

/**
 * A row that re-renders only when its own props change. Holdings re-renders on
 * every tab focus change, and re-rendering 250 rows each time cost ~0.3 s of
 * JS thread on Android (#138). `onSelect` must be stable.
 */
export const SelectableHoldingRow = memo(function SelectableHoldingRow({
  onSelect,
  ...props
}: Omit<ComponentProps<typeof HoldingRow>, "onPress"> & { onSelect: (assetId: string) => void }) {
  return <HoldingRow {...props} onPress={() => onSelect(props.item.holding.asset.id)} />;
});
