import { useState } from "react";
import { StyleSheet, View } from "react-native";
import type { StoreApi } from "zustand/vanilla";

import {
  AppButton, AppText, BottomSheet, IconButton, PremiumCard, ScreenContainer, ScreenHeader, SegmentedControl, type SegmentedOption,
} from "@/src/components/common";
import { capitalGainsCsv, capitalGainsCsvFileName, financialYearRange, july2024ChangeDate } from "@/src/domain/capitalGains";
import { formatLocalCalendarDate } from "@/src/domain/dates";
import { formatDate } from "@/src/domain/formatters";
import { saveCapitalGainsCsv } from "@/src/services/import-export/capitalGainsCsvFile";
import { getPortfolioStore, type PortfolioStoreState } from "@/src/store";
import { spacing, createThemedStyles } from "@/src/theme";

import { FixSection, SalesSection, TotalsSection } from "./CapitalGainsSections";
import { fixItems } from "./capitalGainsView";
import { UnrealisedView } from "./UnrealisedSections";
import { useCapitalGains, type CapitalGainsMode, type FetchHistoricalPrice } from "./useCapitalGains";

export const capitalGainsDisclaimer =
  "A summary of your recorded sales to check before filing. Not tax advice. It doesn't apply loss set-off, carry-forward, slab rates, surcharge or cess.";

const modeOptions: SegmentedOption<CapitalGainsMode>[] = [
  { label: "Realised", testID: "capital-gains-mode-realised", value: "realised" },
  { label: "Unrealised", testID: "capital-gains-mode-unrealised", value: "unrealised" },
];

/** Realised capital gains for one financial year (#900), and unrealised gains on what is still held (#925). Read-only. */
export function CapitalGainsScreen({
  fetchHistoricalPrice,
  now = new Date(),
  onClose,
  saveCsv = saveCapitalGainsCsv,
  store = getPortfolioStore(),
}: {
  fetchHistoricalPrice?: FetchHistoricalPrice;
  now?: Date;
  onClose: () => void;
  saveCsv?: (fileName: string, text: string) => Promise<string | undefined>;
  store?: StoreApi<PortfolioStoreState>;
}) {
  const styles = useStyles();
  const view = useCapitalGains({ fetchHistoricalPrice, now, store });
  const assets = view.assets;
  const [confirmingExport, setConfirmingExport] = useState(false);
  const [exportMessage, setExportMessage] = useState<string>();
  const [saving, setSaving] = useState(false);
  const yearIndex = view.years.indexOf(view.year);
  const label = financialYearRange(view.year).label;
  const report = view.report;
  const today = formatLocalCalendarDate(now);

  async function exportCsv() {
    if (report.status !== "ready" || saving) return;
    setSaving(true);
    try {
      const saved = await saveCsv(capitalGainsCsvFileName(report), capitalGainsCsv(report, assets));
      setExportMessage(saved ? `Saved ${saved}.` : "Not saved.");
    } catch (error) {
      setExportMessage(error instanceof Error ? error.message : "The CSV couldn't be saved.");
    } finally {
      setSaving(false);
      setConfirmingExport(false);
    }
  }

  return (
    <ScreenContainer scroll testID="capital-gains-screen">
      <View style={styles.content}>
        <ScreenHeader
          title="Capital gains"
          leading={<IconButton accessibilityLabel="Back" icon="arrow-back" onPress={onClose} testID="capital-gains-back" />}
          action={(
            <IconButton
              accessibilityLabel={view.masked ? "Show values" : "Hide values"}
              icon={view.masked ? "eye-off-outline" : "eye-outline"}
              onPress={view.toggleMask}
              plain
              testID="capital-gains-mask"
            />
          )}
        />
        <AppText color="secondary" testID="capital-gains-disclaimer">{capitalGainsDisclaimer}</AppText>
        <SegmentedControl
          accessibilityLabel="Gains to show"
          onSelect={view.setMode}
          options={modeOptions}
          selected={view.mode}
          testID="capital-gains-mode"
        />

        {view.mode === "unrealised" ? (
          <>
            <AppText color="secondary" testID="unrealised-as-of" variant="caption">
              As of {formatDate(today)}, at the latest prices on Holdings. Units still held, matched first in, first out.
            </AppText>
            {view.fetchingJan2018 ? (
              <AppText color="secondary" testID="capital-gains-fetching" variant="caption">Fetching 31 Jan 2018 prices…</AppText>
            ) : null}
            {view.unrealised ? <UnrealisedView assets={assets} masked={view.masked} report={view.unrealised} /> : null}
          </>
        ) : (
          <>
            <View style={styles.yearRow}>
              <IconButton
                accessibilityLabel="Earlier year"
                disabled={yearIndex >= view.years.length - 1}
                icon="chevron-back"
                onPress={() => view.setYear(view.years[yearIndex + 1])}
                testID="capital-gains-year-earlier"
              />
              <AppText accessibilityLiveRegion="polite" testID="capital-gains-year" variant="section" weight="bold">{label}</AppText>
              <IconButton
                accessibilityLabel="Later year"
                disabled={yearIndex <= 0}
                icon="chevron-forward"
                onPress={() => view.setYear(view.years[yearIndex - 1])}
                testID="capital-gains-year-later"
              />
            </View>
            <AppText color="secondary" variant="caption">
              {formatDate(financialYearRange(view.year).from)} to {formatDate(financialYearRange(view.year).to)}.
              {view.year === 2024 ? ` Rates and holding periods changed on ${formatDate(july2024ChangeDate)}; each sale uses the rules on its date.` : ""}
              {" "}Matched first in, first out. Fees count; imported taxes such as STT are left out.
            </AppText>
            {yearIndex === view.years.length - 1 ? (
              <AppText color="secondary" testID="capital-gains-first-year" variant="caption">
                Reports start at FY 2024-25. Earlier years used different rates, exemptions and indexation, so they aren't covered.
              </AppText>
            ) : null}
            {view.fetchingJan2018 ? (
              <AppText color="secondary" testID="capital-gains-fetching" variant="caption">Fetching 31 Jan 2018 prices…</AppText>
            ) : null}
    
            {report.status === "ready" ? (
              <>
                <TotalsSection masked={view.masked} report={report} />
                <FixSection items={fixItems(report, assets)} />
                <SalesSection assets={assets} masked={view.masked} report={report} />
                <PremiumCard section style={styles.group}>
                  <AppButton
                    disabled={report.sales.length === 0}
                    onPress={() => {
                      setExportMessage(undefined);
                      setConfirmingExport(true);
                    }}
                    testID="capital-gains-export"
                    title="Export CSV"
                    variant="secondary"
                  />
                  {exportMessage ? (
                    <AppText accessibilityLiveRegion="polite" color="secondary" testID="capital-gains-export-status" variant="caption">
                      {exportMessage}
                    </AppText>
                  ) : null}
                </PremiumCard>
              </>
            ) : (
              <AppText color="secondary">This year isn't supported.</AppText>
            )}
          </>
        )}
      </View>
      <BottomSheet
        closeLabel="Close export"
        dismissible={!saving}
        onRequestClose={() => setConfirmingExport(false)}
        testID="capital-gains-export-sheet"
        visible={confirmingExport}
      >
        <View style={styles.group}>
          <AppText variant="section" weight="bold">Export {label}?</AppText>
          <AppText color="secondary">
            The CSV lists every matched lot with its amounts, even while values are hidden. Save it only somewhere you trust.
          </AppText>
          <AppButton disabled={saving} onPress={exportCsv} testID="capital-gains-export-confirm" title={saving ? "Saving…" : "Choose folder and save"} />
          <AppButton disabled={saving} onPress={() => setConfirmingExport(false)} testID="capital-gains-export-cancel" title="Cancel" variant="secondary" />
        </View>
      </BottomSheet>
    </ScreenContainer>
  );
}

const useStyles = createThemedStyles(() => StyleSheet.create({
  content: { gap: spacing.cardGap, paddingTop: spacing.md },
  group: { gap: spacing.sm },
  yearRow: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
}));
