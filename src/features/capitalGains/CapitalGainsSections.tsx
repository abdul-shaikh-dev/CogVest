import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import {
  AppButton, AppText, DisclosureButton, GroupedListRow, MaskedValue, PremiumCard,
} from "@/src/components/common";
import { estimateCapitalGainsTax } from "@/src/domain/capitalGains";
import { formatDate, formatINR } from "@/src/domain/formatters";
import { spacing, createThemedStyles } from "@/src/theme";
import type { Asset, SlabRate } from "@/src/types";

import { FixSection, type SetCategories } from "./FixSection";
import { CategoryCard, EstimateCard, ExemptionMeter, HeroLine, SummaryHero } from "./CapitalGainsSummary";
import { fixItems, lotSummary, netOfTotals, saleTitle, totalsRows, type ReadyReport } from "./capitalGainsView";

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

/** The realised view for one year (#900, #926): a hero, the estimate, what to check, categories, then detail. */
export function RealisedView({
  assets, exportMessage, masked, onChooseSlab, onExport, onExportItr, onSetCategories, onViewUnrealised, report, slabRate,
}: {
  assets: readonly Asset[];
  exportMessage?: string;
  masked: boolean;
  onChooseSlab: () => void;
  onExport: () => void;
  /** Present only for years the tax return export covers (#947). */
  onExportItr?: () => void;
  onSetCategories: SetCategories;
  onViewUnrealised: () => void;
  report: ReadyReport;
  slabRate: SlabRate | undefined;
}) {
  const styles = useStyles();
  const [salesOpen, setSalesOpen] = useState(false);
  const groups = totalsRows(report);
  const hasEquity = groups.some((group) => group.category === "listedEquity" || group.category === "equityFund");
  const estimate = estimateCapitalGainsTax(report, slabRate);
  const saleCount = report.sales.length;
  const fixes = fixItems(report, assets);

  if (saleCount === 0) {
    return (
      <PremiumCard section style={styles.group} testID="capital-gains-no-totals">
        <Ionicons accessible={false} color={styles.icon.color} name="receipt-outline" size={24} />
        <AppText variant="section" weight="bold">No sales in {report.year.label}</AppText>
        <AppText color="secondary">
          {masked ? "The long-term equity exemption is unused." : `The full ${formatINR(report.equityLongTerm.exemption)} long-term equity exemption is unused.`}
          {" "}See what selling today would mean.
        </AppText>
        <AppButton onPress={onViewUnrealised} testID="capital-gains-view-unrealised" title="View unrealised gains" variant="secondary" />
      </PremiumCard>
    );
  }

  return (
    <>
      {groups.length === 0 ? (
        <PremiumCard section testID="capital-gains-no-totals">
          <AppText color="secondary">No sales can be counted yet. See what to check below.</AppText>
        </PremiumCard>
      ) : (
        <SummaryHero
          label={`Net capital gain · ${saleCount} sale${saleCount === 1 ? "" : "s"}`}
          masked={masked}
          testID="capital-gains-hero"
          value={netOfTotals(report.totals)}
        >
          {hasEquity ? (
            <View style={styles.group} testID="capital-gains-equity-exemption">
              <ExemptionMeter
                exemption={report.equityLongTerm.exemption}
                masked={masked}
                net={report.equityLongTerm.net}
                testIDPrefix="capital-gains-equity"
              />
              <HeroLine label="Above the exemption" masked={masked} testID="capital-gains-equity-above" value={report.equityLongTerm.aboveExemption} />
            </View>
          ) : null}
        </SummaryHero>
      )}
      {estimate.lines.length > 0 ? (
        <EstimateCard estimate={estimate} masked={masked} onChooseSlab={onChooseSlab} slabRate={slabRate} />
      ) : null}
      <FixSection items={fixes} onSetCategories={onSetCategories} />
      <CategoryCard masked={masked} title="By category" totals={report.totals} />
      <PremiumCard section style={styles.group}>
        <DisclosureButton
          expanded={salesOpen}
          onPress={() => setSalesOpen((open) => !open)}
          testID="capital-gains-sales-toggle"
          title={`Sales, lot by lot · ${saleCount}`}
        />
        {salesOpen ? <SalesList assets={assets} masked={masked} report={report} /> : null}
        <GroupedListRow
          icon="download-outline"
          meta="Every matched lot, for filing. Includes amounts even while hidden."
          onPress={onExport}
          testID="capital-gains-export"
          title="Export CSV"
        />
        {onExportItr ? (
          <GroupedListRow
            icon="document-text-outline"
            meta="A Schedule 112A file to upload, and totals by schedule. Includes amounts even while hidden."
            onPress={onExportItr}
            testID="itr-export"
            title="Export for the tax return"
          />
        ) : null}
        {exportMessage ? (
          <AppText accessibilityLiveRegion="polite" color="secondary" testID="capital-gains-export-status" variant="caption">
            {exportMessage}
          </AppText>
        ) : null}
      </PremiumCard>
    </>
  );
}

function SalesList({ assets, masked, report }: { assets: readonly Asset[]; masked: boolean; report: ReadyReport }) {
  const styles = useStyles();
  return (
    <View style={styles.group} testID="capital-gains-sales">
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
    </View>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  icon: { color: colors.text.secondary },
  fix: { gap: spacing.xs },
  group: { gap: spacing.sm },
  line: { alignItems: "center", flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, justifyContent: "space-between" },
  lot: { borderLeftColor: colors.border.subtle, borderLeftWidth: 2, gap: spacing.xs, paddingLeft: spacing.sm },
  sale: { borderBottomColor: colors.border.subtle, borderBottomWidth: StyleSheet.hairlineWidth, gap: spacing.xs, paddingBottom: spacing.md },
  term: { gap: spacing.xs },
}));
