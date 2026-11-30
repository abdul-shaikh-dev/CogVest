import { StyleSheet, View } from "react-native";

import { AppText, MaskedValue, PremiumCard, SectionHeader } from "@/src/components/common";
import type { UnrealisedReport } from "@/src/domain/capitalGains";
import { formatDate, formatINR } from "@/src/domain/formatters";
import { spacing, createThemedStyles } from "@/src/theme";
import type { Asset } from "@/src/types";

import { FixSection } from "./CapitalGainsSections";
import { totalsRows } from "./capitalGainsView";
import { unrealisedFixItems, unrealisedHoldingRows, unrealisedLotSummary } from "./unrealisedView";

const unitsLabel = (quantity: number) => `${quantity} unit${quantity === 1 ? "" : "s"}`;

function Line({ label, masked, testID, value }: { label: string; masked: boolean; testID?: string; value: number }) {
  const styles = useStyles();
  return (
    <View style={styles.line}>
      <AppText color="secondary">{label}</AppText>
      <MaskedValue masked={masked} testID={testID} value={formatINR(value)} weight="medium" />
    </View>
  );
}

const gainLabel = (value: number) => (value < 0 ? "Loss" : "Gain");

/** Unrealised gains on what is still held (#925). */
export function UnrealisedView({ assets, masked, report }: { assets: readonly Asset[]; masked: boolean; report: UnrealisedReport }) {
  const styles = useStyles();
  const groups = totalsRows(report);
  const rows = unrealisedHoldingRows(report, assets);
  const { equity } = report;
  const hasEquity = groups.some((group) => group.category === "listedEquity" || group.category === "equityFund");
  return (
    <>
      <PremiumCard section style={styles.group} testID="unrealised-totals">
        <SectionHeader title="If sold today" />
        {groups.length === 0 ? (
          <AppText color="secondary" testID="unrealised-no-totals">
            {report.holdings.length === 0 ? "No holdings to show." : "Nothing can be valued yet. See what to check below."}
          </AppText>
        ) : groups.map((group) => (
          <View key={group.category} style={styles.group} testID={`unrealised-total-${group.category}`}>
            <AppText weight="bold">{group.title}</AppText>
            {group.rows.map((row) => (
              <View key={row.key} style={styles.term}>
                <AppText weight="medium">{row.label}</AppText>
                <Line label="Gains" masked={masked} testID={`unrealised-${row.key}-gains`} value={row.gains} />
                <Line label="Losses" masked={masked} testID={`unrealised-${row.key}-losses`} value={row.losses} />
                <Line label="Net" masked={masked} testID={`unrealised-${row.key}-net`} value={row.net} />
              </View>
            ))}
          </View>
        ))}
        {hasEquity ? (
          <View style={styles.term} testID="unrealised-equity-exemption">
            <AppText weight="bold">Long-term equity</AppText>
            <Line label="Unrealised long-term net" masked={masked} testID="unrealised-equity-net" value={equity.unrealisedLongTermNet} />
            {equity.exemptionLeft === null ? null : (
              <Line label="Exemption left this year" masked={masked} testID="unrealised-exemption-left" value={equity.exemptionLeft} />
            )}
            <AppText color="secondary" variant="caption">
              The yearly exemption less long-term equity gains already realised this year. Selling more long-term gains than this
              before the year ends would be above the exemption.
            </AppText>
          </View>
        ) : null}
      </PremiumCard>
      <FixSection items={unrealisedFixItems(report, assets)} />
      {rows.length === 0 ? null : (
        <PremiumCard section style={styles.group} testID="unrealised-holdings">
          <SectionHeader title="Holdings" />
          {rows.map((row) => (
            <View key={row.assetId} style={styles.holding} testID={`unrealised-holding-${row.assetId}`}>
              <AppText weight="bold">{row.title}</AppText>
              <AppText color="secondary" variant="caption">{row.category}</AppText>
              <Line label="Value" masked={masked} value={row.value} />
              <Line label={gainLabel(row.gain)} masked={masked} testID={`unrealised-holding-${row.assetId}-gain`} value={row.gain} />
              {row.lots.map((lot, index) => (
                <View key={`${lot.recordId}-${index}`} style={styles.lot}>
                  <AppText variant="caption">
                    {lot.acquiredOn ? `Bought ${formatDate(lot.acquiredOn)}` : "Purchase date not recorded"} · {unitsLabel(lot.quantity)}
                    {lot.source === "bonus" ? " · bonus" : lot.source === "demerger" ? " · demerger" : lot.source === "opening" ? " · opening position" : ""}
                  </AppText>
                  <AppText color="secondary" variant="caption">{unrealisedLotSummary(lot)}</AppText>
                  {lot.costUsed === null ? null : <Line label="Cost" masked={masked} value={lot.costUsed} />}
                  {lot.jan2018Value === undefined ? null : (
                    <AppText color="secondary" variant="caption">
                      {masked ? "31 Jan 2018 close counts toward cost" : `31 Jan 2018 close ${formatINR(lot.jan2018Value)} counts toward cost`}
                    </AppText>
                  )}
                  {lot.gain === null ? null : <Line label={gainLabel(lot.gain)} masked={masked} value={lot.gain} />}
                </View>
              ))}
            </View>
          ))}
        </PremiumCard>
      )}
    </>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  group: { gap: spacing.sm },
  holding: { borderBottomColor: colors.border.subtle, borderBottomWidth: StyleSheet.hairlineWidth, gap: spacing.xs, paddingBottom: spacing.md },
  line: { alignItems: "center", flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, justifyContent: "space-between" },
  lot: { borderLeftColor: colors.border.subtle, borderLeftWidth: 2, gap: spacing.xs, paddingLeft: spacing.sm },
  term: { gap: spacing.xs },
}));
