import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { AppText, DisclosureButton, PremiumCard } from "@/src/components/common";
import type { UnrealisedReport } from "@/src/domain/capitalGains";
import { spacing, createThemedStyles } from "@/src/theme";
import type { Asset } from "@/src/types";

import { FixSection, type SetCategories } from "./FixSection";
import { CategoryCard, HeroLine, SummaryHero } from "./CapitalGainsSummary";
import { netOfTotals, totalsRows } from "./capitalGainsView";
import { UnrealisedHoldingList } from "./UnrealisedHoldings";
import { unrealisedFixItems, unrealisedHoldingRows } from "./unrealisedView";

/** Unrealised gains on what is still held (#925), laid out like the realised view (#926). */
export function UnrealisedView({ assets, masked, onSetCategories, report }: {
  assets: readonly Asset[]; masked: boolean; onSetCategories: SetCategories; report: UnrealisedReport;
}) {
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
      <FixSection items={unrealisedFixItems(report, assets)} onSetCategories={onSetCategories} />
      <CategoryCard masked={masked} testIDPrefix="unrealised-" title="By category" totals={report.totals} />
      {rows.length === 0 ? null : (
        <PremiumCard section style={styles.group} testID="unrealised-holdings">
          <DisclosureButton
            expanded={holdingsOpen}
            onPress={() => setHoldingsOpen((open) => !open)}
            testID="unrealised-holdings-toggle"
            title={`By holding · ${rows.length}`}
          />
          {holdingsOpen ? <UnrealisedHoldingList masked={masked} rows={rows} /> : null}
        </PremiumCard>
      )}
    </>
  );
}

const useStyles = createThemedStyles(() => StyleSheet.create({
  group: { gap: spacing.sm },
}));
