import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { AppText, androidRipple, getPressedStateStyle, MaskedValue } from "@/src/components/common";
import { formatDate, formatINR } from "@/src/domain/formatters";
import { spacing, createThemedStyles } from "@/src/theme";

import { SignedAmount } from "./CapitalGainsSummary";
import { lotCountLabel, unrealisedLotSummary, unrealisedLotTitle, type UnrealisedHoldingRow } from "./unrealisedView";

/**
 * Holdings still held, one compact row each (#929). A fund bought by monthly
 * SIP can have dozens of lots, so they stay folded until the holding is opened,
 * and each lot is one line.
 */
export function UnrealisedHoldingList({ masked, rows }: { masked: boolean; rows: readonly UnrealisedHoldingRow[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <View>
      {rows.map((row, index) => (
        <HoldingRow
          divided={index > 0}
          expanded={open === row.assetId}
          key={row.assetId}
          masked={masked}
          onToggle={() => setOpen((current) => (current === row.assetId ? null : row.assetId))}
          row={row}
        />
      ))}
    </View>
  );
}

function HoldingRow({ divided, expanded, masked, onToggle, row }: {
  divided: boolean; expanded: boolean; masked: boolean; onToggle: () => void; row: UnrealisedHoldingRow;
}) {
  const styles = useStyles();
  const id = `unrealised-holding-${row.assetId}`;
  return (
    <View style={[styles.holding, divided && styles.divided]} testID={id}>
      <Pressable
        accessibilityLabel={`${row.title}, ${lotCountLabel(row.lots.length)}`}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        android_ripple={androidRipple()}
        onPress={onToggle}
        style={({ pressed }) => [styles.header, getPressedStateStyle({ pressed })]}
        testID={`${id}-toggle`}
      >
        <View style={styles.titles}>
          <AppText numberOfLines={2} weight="medium">{row.title}</AppText>
          <AppText color="secondary" variant="caption">{row.category} · {lotCountLabel(row.lots.length)}</AppText>
        </View>
        <View style={styles.amounts}>
          <SignedAmount masked={masked} testID={`${id}-gain`} value={row.gain} />
          <MaskedValue color="secondary" masked={masked} value={formatINR(row.value)} variant="caption" />
        </View>
        <Ionicons
          accessible={false}
          color={styles.icon.color}
          importantForAccessibility="no-hide-descendants"
          name={expanded ? "chevron-up" : "chevron-down"}
          size={18}
        />
      </Pressable>
      {expanded ? (
        <View style={styles.detail} testID={`${id}-lots`}>
          {row.longGain === null ? null : <TermLine label="Long-term" masked={masked} value={row.longGain} />}
          {row.shortGain === null ? null : <TermLine label="Short-term" masked={masked} value={row.shortGain} />}
          {row.nextLongTermOn ? (
            <AppText color="secondary" variant="caption">Next lot turns long-term on {formatDate(row.nextLongTermOn)}</AppText>
          ) : null}
          {row.lots.map((lot, index) => (
            <View key={`${lot.recordId}-${index}`} style={styles.lot}>
              <View style={styles.titles}>
                <AppText variant="caption">{unrealisedLotTitle(lot)}</AppText>
                <AppText color="secondary" variant="caption">{unrealisedLotSummary(lot)}</AppText>
                {lot.jan2018Value === undefined ? null : (
                  <AppText color="secondary" variant="caption">
                    {masked ? "31 Jan 2018 close counts toward cost" : `31 Jan 2018 close ${formatINR(lot.jan2018Value)} counts toward cost`}
                  </AppText>
                )}
              </View>
              {lot.gain === null ? null : <SignedAmount masked={masked} value={lot.gain} />}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function TermLine({ label, masked, value }: { label: string; masked: boolean; value: number }) {
  const styles = useStyles();
  return (
    <View style={styles.line}>
      <AppText color="secondary">{label}</AppText>
      <SignedAmount masked={masked} value={value} />
    </View>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  amounts: { alignItems: "flex-end", gap: 2 },
  detail: { gap: spacing.sm, paddingBottom: spacing.md },
  divided: { borderTopColor: colors.border.subtle, borderTopWidth: StyleSheet.hairlineWidth },
  header: { alignItems: "center", flexDirection: "row", gap: spacing.sm, minHeight: 48, paddingVertical: spacing.sm },
  holding: { gap: spacing.xs },
  icon: { color: colors.text.secondary },
  line: { alignItems: "center", flexDirection: "row", gap: spacing.sm, justifyContent: "space-between" },
  lot: {
    alignItems: "center", borderLeftColor: colors.border.subtle, borderLeftWidth: 2, flexDirection: "row",
    gap: spacing.sm, justifyContent: "space-between", paddingLeft: spacing.sm,
  },
  titles: { flex: 1, gap: 2 },
}));
