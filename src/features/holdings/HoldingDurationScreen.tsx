import { useMemo, useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import type { StoreApi } from "zustand/vanilla";
import {
  AppButton,
  AppText,
  EmptyState,
  IconButton,
  PremiumCard,
  ScreenContainer,
  ScreenHeader,
} from "@/src/components/common";
import { buildHoldingTerms } from "@/src/domain/capitalGains";
import { formatLocalCalendarDate } from "@/src/domain/dates";
import { formatDate } from "@/src/domain/formatters";
import { getPortfolioStore, type PortfolioStoreState } from "@/src/store";
import { spacing, createThemedStyles } from "@/src/theme";
import { usePortfolioFields } from "@/src/hooks";

import { durationRows, HOLDING_DURATION_SOURCE, summaryText } from "./holdingDurationView";

export function HoldingDurationScreen({
  onClose,
  store = getPortfolioStore(),
  now = new Date(),
}: {
  onClose: () => void;
  store?: StoreApi<PortfolioStoreState>;
  now?: Date;
}) {
  const styles = useStyles();
  const state = usePortfolioFields(store, ["assets", "openingPositions", "preferences", "trades", "updatePreferences"]);
  const [sourceError, setSourceError] = useState(false);
  const masked = state.preferences.maskWealthValues;
  const minimal = state.preferences.displayMode === "minimal";
  const asOf = formatLocalCalendarDate(now);
  // The same FIFO lots as Capital gains (#972): units and dates only.
  const report = useMemo(
    () => buildHoldingTerms({ assets: state.assets, asOf, openingPositions: state.openingPositions, trades: state.trades }),
    [asOf, state.assets, state.openingPositions, state.trades],
  );
  const names = useMemo(() => new Map(state.assets.map((asset) => [asset.id, asset.name])), [state.assets]);
  const rows = durationRows(report.holdings, names);
  const empty = rows.length === 0 && report.issues.length === 0;
  return (
    <ScreenContainer scroll testID="holding-duration-screen">
      <View style={styles.content}>
        <ScreenHeader
          title="Holding duration"
          leading={
            <IconButton
              icon="arrow-back"
              accessibilityLabel="Back"
              onPress={onClose}
              testID="duration-back"
            />
          }
          action={
            <IconButton
              plain
              icon={masked ? "eye-off-outline" : "eye-outline"}
              accessibilityLabel={masked ? "Show values" : "Hide values"}
              onPress={() =>
                state.updatePreferences({ maskWealthValues: !masked })
              }
              testID="duration-mask"
            />
          }
        />
        <AppText color="secondary">
          Long-term or short-term if sold today, from your purchase records, oldest units first. Not a tax eligibility check.
        </AppText>
        {minimal ? (
          <EmptyState
            title="Optional analysis is paused"
            message="Minimal Mode keeps this reference out of view."
            actionLabel="Done"
            actionTestID="holding-duration-paused-done"
            onAction={onClose}
          />
        ) : masked ? (
          <AppText color="secondary">
            Holdings and acquisition dates are hidden while values are masked.
          </AppText>
        ) : empty ? (
          <EmptyState
            title="No holdings with a holding period"
            message="Shares, ETFs, mutual funds and crypto appear here. Cash, deposits, EPF and PPF have no holding period."
            actionLabel="Back to Holdings"
            onAction={onClose}
          />
        ) : (
          <>
            <AppText testID="duration-summary" weight="bold">{summaryText(rows, asOf)}</AppText>
            {rows.map((row) => (
              <PremiumCard
                section
                key={row.assetId}
                style={[styles.group, styles.holding]}
                testID={`duration-${row.assetId}`}
              >
                <AppText weight="bold">{row.name}</AppText>
                <AppText variant="title" weight="bold">{row.headline}</AppText>
                {row.details.map((line) => (
                  <AppText key={line}>{line}</AppText>
                ))}
                <AppText color="secondary" variant="caption">{row.caption}</AppText>
              </PremiumCard>
            ))}
            {report.issues.map((issue) => (
              <PremiumCard
                section
                key={issue.assetId}
                style={[styles.group, styles.holding]}
                testID={`duration-${issue.assetId}`}
              >
                <AppText weight="bold">{names.get(issue.assetId) ?? "Holding"}</AppText>
                <AppText weight="medium">Couldn&apos;t work out its holding period</AppText>
                <AppText color="secondary">{issue.message}</AppText>
              </PremiumCard>
            ))}
          </>
        )}
        <PremiumCard section style={styles.group}>
          <AppText weight="bold">About this reference</AppText>
          <AppText color="secondary">
            {HOLDING_DURATION_SOURCE.jurisdiction} · rules reviewed{" "}
            {formatDate(HOLDING_DURATION_SOURCE.rulesAsOf)}. Units are matched
            oldest first, as in Capital gains, with the same tax categories and
            holding periods: more than 12 calendar months for shares and
            equity funds, not a fixed number of days. A category marked
            suggested can be confirmed in Capital gains. Exceptions can change
            tax treatment.
          </AppText>
          <AppButton
            title="Read official guidance"
            variant="secondary"
            onPress={() => {
              setSourceError(false);
              void Linking.openURL(HOLDING_DURATION_SOURCE.sourceUrl).catch(
                () => setSourceError(true),
              );
            }}
          />
          {sourceError ? (
            <AppText accessibilityLiveRegion="polite">
              Could not open the guidance. Try again when a browser is
              available.
            </AppText>
          ) : null}
          <AppText color="secondary" variant="caption">
            Informational only, not financial or tax advice. Verify against your
            broker records and applicable rules before relying on a tax
            classification.
          </AppText>
        </PremiumCard>
        {!minimal ? (
          <AppButton title="Done" variant="secondary" onPress={onClose} />
        ) : null}
      </View>
    </ScreenContainer>
  );
}
const useStyles = createThemedStyles((colors) => StyleSheet.create({
  content: { gap: spacing.cardGap, paddingTop: spacing.md },
  group: { gap: spacing.sm },
  holding: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border.subtle, paddingBottom: spacing.lg },
}));
