import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { AppText, DisclosureButton, MaskedValue, PremiumCard } from "@/src/components/common";
import type { UnrealisedReport } from "@/src/domain/capitalGains";
import { formatDate, formatINR } from "@/src/domain/formatters";
import { spacing, createThemedStyles } from "@/src/theme";
import type { Asset } from "@/src/types";

import { FixSection } from "./CapitalGainsSections";
import { CategoryCard, HeroLine, SummaryHero } from "./CapitalGainsSummary";
import { netOfTotals, totalsRows } from "./capitalGainsView";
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

/** Unrealised gains on what is still held (#925), laid out like the realised view (#926). */
export function UnrealisedView({ assets, masked, report }: { assets: readonly Asset[]; masked: boolean; report: UnrealisedReport }) {
  const styles = useStyles();
  const [holdingsOpen, setHoldingsOpen] = useState(false);
  const groups = totalsRows(report);
  const rows = unrealisedHoldingRows(report, assets);
  const { equity } = report;
  const hasEquity = groups.some((group) => group.category === "listedEquity" || group.category === "equityFund");
  return (
    <>
      {groups.length === 0 ? (
        <PremiumCard section testID="unrealised-totals">
          <AppText color="secondary" testID="unrealised-no-totals">
            {report.holdings.length === 0 ? "No holdings to show." : "Nothing can be valued yet. See what to check below."}
          </AppText>
        </PremiumCard>
      ) : (
        <SummaryHero label="Unrealised gain" masked={masked} testID="unrealised-totals" value={netOfTotals(report.totals)}>
          {hasEquity ? (
            <View style={styles.group} testID="unrealised-equity-exemption">
              <HeroLine label="Long-term equity" masked={masked} testID="unrealised-equity-net" value={equity.unrealisedLongTermNet} />
              {equity.exemptionLeft === null ? null : (
                <HeroLine label="Exemption left this year" masked={masked} testID="unrealised-exemption-left" value={equity.exemptionLeft} />
              )}
              <AppText color="secondary" variant="caption">
                Long-term equity gains up to the exemption left can be sold this year without tax.
              </AppText>
            </View>
          ) : null}
        </SummaryHero>
      )}
      <FixSection items={unrealisedFixItems(report, assets)} />
      <CategoryCard masked={masked} testIDPrefix="unrealised-" title="By category" totals={report.totals} />
      {rows.length === 0 ? null : (
        <PremiumCard section style={styles.group} testID="unrealised-holdings">
          <DisclosureButton
            expanded={holdingsOpen}
            onPress={() => setHoldingsOpen((open) => !open)}
            testID="unrealised-holdings-toggle"
            title={`Holdings, lot by lot · ${rows.length}`}
          />
          {holdingsOpen ? rows.map((row) => (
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
          )) : null}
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
