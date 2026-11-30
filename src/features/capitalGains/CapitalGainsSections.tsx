import { StyleSheet, View } from "react-native";

import { AppText, MaskedValue, PremiumCard, SectionHeader } from "@/src/components/common";
import { formatDate, formatINR } from "@/src/domain/formatters";
import { spacing, createThemedStyles } from "@/src/theme";
import type { Asset } from "@/src/types";

import { lotSummary, saleTitle, totalsRows, type FixItem, type ReadyReport } from "./capitalGainsView";

const unitsLabel = (quantity: number) => `${quantity} unit${quantity === 1 ? "" : "s"}`;

function Amount({ masked, testID, value }: { masked: boolean; testID?: string; value: number }) {
  return <MaskedValue masked={masked} testID={testID} value={formatINR(value)} weight="medium" />;
}

function Line({ label, masked, testID, value }: { label: string; masked: boolean; testID?: string; value: number }) {
  const styles = useStyles();
  return (
    <View style={styles.line}>
      <AppText color="secondary">{label}</AppText>
      <Amount masked={masked} testID={testID} value={value} />
    </View>
  );
}

export function TotalsSection({ masked, report }: { masked: boolean; report: ReadyReport }) {
  const styles = useStyles();
  const groups = totalsRows(report);
  const hasEquity = groups.some((group) => group.category === "listedEquity" || group.category === "equityFund");
  return (
    <PremiumCard section style={styles.group} testID="capital-gains-totals">
      <SectionHeader title="Totals" />
      {groups.length === 0 ? (
        <AppText color="secondary" testID="capital-gains-no-totals">
          {report.sales.length === 0
            ? `No sales recorded in ${report.year.label}.`
            : "No sales can be counted yet. See what to check below."}
        </AppText>
      ) : groups.map((group) => (
        <View key={group.category} style={styles.group} testID={`capital-gains-total-${group.category}`}>
          <AppText weight="bold">{group.title}</AppText>
          {group.rows.map((row) => (
            <View key={row.key} style={styles.term}>
              <AppText weight="medium">{row.label}</AppText>
              <Line label="Gains" masked={masked} testID={`${row.key}-gains`} value={row.gains} />
              <Line label="Losses" masked={masked} testID={`${row.key}-losses`} value={row.losses} />
              <Line label="Net" masked={masked} testID={`${row.key}-net`} value={row.net} />
            </View>
          ))}
        </View>
      ))}
      {hasEquity ? <View style={styles.term} testID="capital-gains-equity-exemption">
        <AppText weight="bold">Long-term equity</AppText>
        <Line label="Net long-term gain" masked={masked} testID="capital-gains-equity-net" value={report.equityLongTerm.net} />
        <Line label="Yearly exemption" masked={masked} testID="capital-gains-equity-exemption-amount" value={report.equityLongTerm.exemption} />
        <Line label="Above the exemption" masked={masked} testID="capital-gains-equity-above" value={report.equityLongTerm.aboveExemption} />
        <AppText color="secondary" variant="caption">
          Shares and equity funds share one exemption. Losses from other categories aren't set off here.
        </AppText>
      </View> : null}
    </PremiumCard>
  );
}

export function FixSection({ items }: { items: FixItem[] }) {
  const styles = useStyles();
  if (items.length === 0) return null;
  return (
    <PremiumCard section style={styles.group} testID="capital-gains-fixes">
      <SectionHeader title="To check" />
      {items.map((item) => (
        <View key={item.key} style={styles.fix} testID={`capital-gains-fix-${item.key}`}>
          <AppText weight="medium">{item.title}</AppText>
          <AppText color="secondary" variant="caption">{item.detail}</AppText>
        </View>
      ))}
    </PremiumCard>
  );
}

export function SalesSection({ assets, masked, report }: { assets: readonly Asset[]; masked: boolean; report: ReadyReport }) {
  const styles = useStyles();
  if (report.sales.length === 0) return null;
  return (
    <PremiumCard section style={styles.group} testID="capital-gains-sales">
      <SectionHeader title="Sales" />
      {report.sales.map((sale) => (
        <View key={sale.tradeId} style={styles.sale} testID={`capital-gains-sale-${sale.tradeId}`}>
          <AppText weight="bold">{saleTitle(sale, assets)}</AppText>
          <AppText color="secondary" variant="caption">
            {sale.status === "transferOut" ? "Transferred out" : "Sold"} {formatDate(sale.soldOn)} · {unitsLabel(sale.quantity)}
          </AppText>
          {sale.status === "transferOut" ? null : <Line label="Sale value" masked={masked} value={sale.saleValue} />}
          {sale.lots.map((lot, index) => (
            <View key={`${lot.recordId}-${index}`} style={styles.lot}>
              <AppText variant="caption">
                {lot.acquiredOn ? `Bought ${formatDate(lot.acquiredOn)}` : "Purchase date not recorded"} · {unitsLabel(lot.quantity)}
                {lot.source === "bonus" ? " · bonus" : lot.source === "demerger" ? " · demerger" : lot.source === "opening" ? " · opening position" : ""}
              </AppText>
              <AppText color="secondary" variant="caption">{lotSummary(lot)}</AppText>
              {lot.costUsed === null ? null : <Line label="Cost" masked={masked} value={lot.costUsed} />}
              {lot.jan2018Value === undefined ? null : (
                <AppText color="secondary" variant="caption">
                  {masked ? "31 Jan 2018 close used in place of the day's high" : `31 Jan 2018 close ${formatINR(lot.jan2018Value)}, used in place of the day's high`}
                </AppText>
              )}
              {lot.gain === null ? null : <Line label={lot.gain < 0 ? "Loss" : "Gain"} masked={masked} value={lot.gain} />}
              {lot.rate ? <AppText color="secondary" variant="caption">Rate shown for reference: {lot.rate}</AppText> : null}
            </View>
          ))}
        </View>
      ))}
    </PremiumCard>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  fix: { gap: spacing.xs },
  group: { gap: spacing.sm },
  line: { alignItems: "center", flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, justifyContent: "space-between" },
  lot: { borderLeftColor: colors.border.subtle, borderLeftWidth: 2, gap: spacing.xs, paddingLeft: spacing.sm },
  sale: { borderBottomColor: colors.border.subtle, borderBottomWidth: StyleSheet.hairlineWidth, gap: spacing.xs, paddingBottom: spacing.md },
  term: { gap: spacing.xs },
}));
