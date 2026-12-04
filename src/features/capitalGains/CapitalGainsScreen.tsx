import { StyleSheet, View } from "react-native";
import type { StoreApi } from "zustand/vanilla";

import {
  AppButton, AppText, BottomSheet, GroupedListRow, IconButton, ScreenContainer, ScreenHeader, SegmentedControl, type SegmentedOption,
} from "@/src/components/common";
import { useMemo, useState } from "react";
import {
  buildItrExport, capitalGainsCsv, capitalGainsCsvFileName, financialYearRange, firstItrExportYear, itrFileNames, itrSummaryCsv,
  july2024ChangeDate, schedule112ACsv,
} from "@/src/domain/capitalGains";
import { formatLocalCalendarDate } from "@/src/domain/dates";
import { formatDate } from "@/src/domain/formatters";
import { saveCapitalGainsCsv, saveCapitalGainsFiles } from "@/src/services/import-export/capitalGainsCsvFile";
import { getPortfolioStore, type PortfolioStoreState } from "@/src/store";
import { spacing, createThemedStyles } from "@/src/theme";

import { RealisedView } from "./CapitalGainsSections";
import { ItrExportSheet } from "./ItrExportSheet";
import { AboutSheet, SlabRateSheet } from "./CapitalGainsSummary";
import { UnrealisedView } from "./UnrealisedSections";
import { useCapitalGains, type CapitalGainsMode, type FetchHistoricalPrice } from "./useCapitalGains";

export const capitalGainsDisclaimer =
  "A summary of your recorded sales to check before filing. Not tax advice. The tax shown is an estimate: it doesn't apply surcharge, cess, rebates, carry-forward of losses or set-off across categories.";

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
  saveFiles = saveCapitalGainsFiles,
  store = getPortfolioStore(),
}: {
  fetchHistoricalPrice?: FetchHistoricalPrice;
  now?: Date;
  onClose: () => void;
  saveCsv?: (fileName: string, text: string) => Promise<string | undefined>;
  saveFiles?: (files: readonly { name: string; text: string }[]) => Promise<string[] | undefined>;
  store?: StoreApi<PortfolioStoreState>;
}) {
  const styles = useStyles();
  const view = useCapitalGains({ fetchHistoricalPrice, now, store });
  const assets = view.assets;
  const [sheet, setSheet] = useState<"export" | "itr" | "slab" | "about" | null>(null);
  const [exportMessage, setExportMessage] = useState<string>();
  const [saving, setSaving] = useState(false);
  const yearIndex = view.years.indexOf(view.year);
  const range = financialYearRange(view.year);
  const report = view.report;
  const today = formatLocalCalendarDate(now);
  const firstYear = yearIndex === view.years.length - 1;
  const trades = view.trades;
  const itr = useMemo(
    () => (report.status === "ready" && view.year >= firstItrExportYear ? buildItrExport(report, assets, trades) : null),
    [assets, report, trades, view.year],
  );

  async function exportItr() {
    if (report.status !== "ready" || itr?.status !== "ready" || saving) return;
    setSaving(true);
    try {
      const names = itrFileNames(report);
      const saved = await saveFiles([
        { name: names.schedule112A, text: schedule112ACsv(itr.rows) },
        { name: names.summary, text: itrSummaryCsv(report, itr) },
      ]);
      setExportMessage(saved ? `Saved ${saved.join(" and ")}.` : "Not saved.");
    } catch (error) {
      setExportMessage(error instanceof Error ? error.message : "The tax return files couldn't be saved.");
    } finally {
      setSaving(false);
      setSheet(null);
    }
  }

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
      setSheet(null);
    }
  }

  const fetching = view.fetchingJan2018 ? (
    <AppText color="secondary" testID="capital-gains-fetching" variant="caption">Fetching 31 Jan 2018 prices…</AppText>
  ) : null;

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
              If sold on {formatDate(today)} at the latest prices on Holdings.
            </AppText>
            {fetching}
            {view.unrealised ? <UnrealisedView assets={assets} masked={view.masked} onSetCategories={view.setTaxCategories} report={view.unrealised} /> : null}
          </>
        ) : (
          <>
            <View style={styles.yearRow}>
              <IconButton
                accessibilityLabel="Earlier year"
                disabled={firstYear}
                icon="chevron-back"
                onPress={() => view.setYear(view.years[yearIndex + 1])}
                testID="capital-gains-year-earlier"
              />
              <View style={styles.yearLabel}>
                <AppText accessibilityLiveRegion="polite" testID="capital-gains-year" variant="section" weight="bold">{range.label}</AppText>
                <AppText color="secondary" variant="caption">{formatDate(range.from)} to {formatDate(range.to)}</AppText>
              </View>
              <IconButton
                accessibilityLabel="Later year"
                disabled={yearIndex <= 0}
                icon="chevron-forward"
                onPress={() => view.setYear(view.years[yearIndex - 1])}
                testID="capital-gains-year-later"
              />
            </View>
            {firstYear ? (
              <AppText color="secondary" testID="capital-gains-first-year" variant="caption">
                Reports start at FY 2024-25. Earlier years used different rates, exemptions and indexation, so they aren't covered.
              </AppText>
            ) : null}
            {fetching}
            {report.status === "ready" ? (
              <RealisedView
                onSetCategories={view.setTaxCategories}
                assets={assets}
                exportMessage={exportMessage}
                masked={view.masked}
                onChooseSlab={() => setSheet("slab")}
                onExport={() => {
                  setExportMessage(undefined);
                  setSheet("export");
                }}
                onExportItr={itr ? () => {
                  setExportMessage(undefined);
                  setSheet("itr");
                } : undefined}
                onViewUnrealised={() => view.setMode("unrealised")}
                report={report}
                slabRate={view.slabRate}
              />
            ) : (
              <AppText color="secondary">This year isn't supported.</AppText>
            )}
          </>
        )}

        <GroupedListRow
          icon="information-circle-outline"
          meta="Not tax advice · how it's worked out"
          onPress={() => setSheet("about")}
          showChevron
          testID="capital-gains-about"
          title="About this report"
        />
      </View>

      <BottomSheet
        closeLabel="Close export"
        dismissible={!saving}
        onRequestClose={() => setSheet(null)}
        testID="capital-gains-export-sheet"
        visible={sheet === "export"}
      >
        <View style={styles.group}>
          <AppText variant="section" weight="bold">Export {range.label}?</AppText>
          <AppText color="secondary">
            The CSV lists every matched lot with its amounts, even while values are hidden. Save it only somewhere you trust.
          </AppText>
          <AppButton disabled={saving} onPress={exportCsv} testID="capital-gains-export-confirm" title={saving ? "Saving…" : "Choose folder and save"} />
          <AppButton disabled={saving} onPress={() => setSheet(null)} testID="capital-gains-export-cancel" title="Cancel" variant="secondary" />
        </View>
      </BottomSheet>
      <ItrExportSheet
        assets={assets}
        itr={itr}
        onClose={() => setSheet(null)}
        onSave={exportItr}
        saving={saving}
        visible={sheet === "itr"}
        yearLabel={range.label}
      />
      <SlabRateSheet
        onClose={() => setSheet(null)}
        onSelect={(rate) => {
          view.setSlabRate(rate);
          setSheet(null);
        }}
        selected={view.slabRate}
        visible={sheet === "slab"}
      />
      <AboutSheet onClose={() => setSheet(null)} visible={sheet === "about"}>
        <AppText testID="capital-gains-disclaimer">{capitalGainsDisclaimer}</AppText>
        <AppText color="secondary">
          Sales are matched to purchases first in, first out. Purchase and sale fees count; imported taxes such as STT are left out.
        </AppText>
        <AppText color="secondary">
          Each sale uses the rules on its date. Rates and holding periods changed on {formatDate(july2024ChangeDate)}.
          Shares and equity funds bought before 1 February 2018 use the 31 January 2018 price where it's higher than cost.
        </AppText>
        <AppText color="secondary">
          Unrealised gains use the same matching on the units you still hold, valued at the latest prices on Holdings.
        </AppText>
      </AboutSheet>
    </ScreenContainer>
  );
}

const useStyles = createThemedStyles(() => StyleSheet.create({
  content: { gap: spacing.cardGap, paddingTop: spacing.md },
  group: { gap: spacing.sm },
  yearLabel: { alignItems: "center", flex: 1, gap: 2 },
  yearRow: { alignItems: "center", flexDirection: "row", justifyContent: "space-between" },
}));
