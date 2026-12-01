import { useSyncExternalStore } from "react";
import { StyleSheet, View } from "react-native";

import { AppText } from "@/src/components/common";
import { formatDayMonthYear } from "@/src/domain/formatters";
import { quoteProviderStatusRows } from "@/src/domain/quoteProviderStatus";
import {
  getQuoteProviderStatusStore,
  type QuoteProviderStatusStore,
} from "@/src/services/quotes/providerStatus";
import { spacing } from "@/src/theme";

function formatWhen(iso: string) {
  const date = new Date(iso);
  const time = new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit" }).format(date);
  return `${formatDayMonthYear(date)}, ${time}`;
}

/**
 * When each price source last answered, and its last error (#906). Shown
 * only for sources CogVest has asked; the exchanges appear once Yahoo has
 * needed a fallback.
 */
export function QuoteProviderStatusList({
  store = getQuoteProviderStatusStore(),
}: {
  store?: Pick<QuoteProviderStatusStore, "read" | "subscribe">;
}) {
  const status = useSyncExternalStore(store.subscribe, store.read, store.read);
  const rows = quoteProviderStatusRows(status);

  return (
    <View style={styles.group} testID="settings-price-source-status">
      <AppText weight="bold">Price source status</AppText>
      <AppText color="secondary" variant="caption">
        Yahoo Finance prices listed shares first. When Yahoo fails or its price is old, CogVest uses the NSE or BSE closing price and labels it.
      </AppText>
      {rows.length === 0 ? (
        <AppText color="secondary" testID="settings-price-source-status-empty">
          No price refresh yet.
        </AppText>
      ) : rows.map((row) => (
        <View key={row.name} style={styles.row} testID={`settings-price-source-${row.name}`}>
          <AppText weight="medium">{row.label}</AppText>
          <AppText color="secondary" variant="caption">
            {row.lastSuccessAt ? `Last worked ${formatWhen(row.lastSuccessAt)}` : "Has not worked yet"}
          </AppText>
          {row.failingNow && row.lastErrorAt ? (
            <AppText color="secondary" variant="caption" testID={`settings-price-source-${row.name}-error`}>
              {`Last error ${formatWhen(row.lastErrorAt)}: ${row.lastError ?? "failed"}`}
            </AppText>
          ) : null}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.xs, paddingVertical: spacing.sm },
  row: { gap: 2, paddingTop: spacing.xs },
});
