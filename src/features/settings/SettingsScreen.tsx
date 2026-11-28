import * as Haptics from "expo-haptics";
import Constants from "expo-constants";
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import { router } from "expo-router";
import type { StoreApi } from "zustand/vanilla";

import {
  AppText,
  MASKED_INR_VALUE,
  GroupedListRow,
  PremiumCard,
  ScreenContainer,
  ScreenHeader,
  SectionHeader,
  getAdaptiveLayoutMode,
} from "@/src/components/common";
import { getPortfolioStore, type PortfolioStoreState } from "@/src/store";
import { BackupReminderSettings } from "@/src/features/backup/BackupReminderSettings";
import type { BackupStatusState } from "@/src/services/backup/backupStatus";
import { AppLockSettings } from "@/src/features/security";
import type { AppLockState } from "@/src/services/security/appLock";
import { interaction, radii, spacing, useTheme, createThemedStyles } from "@/src/theme";

import { useSettings } from "./useSettings";

type SettingsScreenProps = {
  store?: StoreApi<PortfolioStoreState>;
  /** Last backup and the reminder setting show only when this is given (#759). */
  backupStatusStore?: StoreApi<BackupStatusState>;
  /** The App lock setting shows only when this is given (#761). */
  appLockStore?: StoreApi<AppLockState>;
};

const displayOptions = [
  {
    description: "Monthly activity, portfolio insights and optional guidance.",
    label: "Standard",
    value: "standard" as const,
  },
  {
    description: "Value, allocation and one portfolio trend. Returns and breakdowns on demand; warnings and actions stay available.",
    label: "Minimal",
    value: "minimal" as const,
  },
];

export function SettingsScreen({
  store = getPortfolioStore(),
  backupStatusStore,
  appLockStore,
}: SettingsScreenProps) {
  const { colors } = useTheme();
  const styles = useStyles();
  const { fontScale } = useWindowDimensions();
  const stacked = getAdaptiveLayoutMode(fontScale) !== "standard";
  const [isPrivacyDetailsExpanded, setIsPrivacyDetailsExpanded] =
    useState(false);
  const [isPriceDetailsExpanded, setIsPriceDetailsExpanded] = useState(false);
  const {
    allocationTargets,
    sipTemplates,
    appearance,
    blockScreenCapture,
    setAppearance,
    displayMode,
    maskWealthValues,
    quoteStatus,
    setDisplayMode,
    showWidgetValue,
    toggleBlockScreenCapture,
    toggleMaskWealthValues,
    toggleShowWidgetValue,
  } = useSettings({ store });

  async function handleToggleMasking() {
    toggleMaskWealthValues();
    await Haptics.selectionAsync();
  }

  async function handleToggleScreenCapture() {
    toggleBlockScreenCapture();
    await Haptics.selectionAsync();
  }

  async function handleDisplayModeChange(nextMode: "minimal" | "standard") {
    if (displayMode === nextMode) return;
    setDisplayMode(nextMode);
    await Haptics.selectionAsync();
  }

  const quoteSourceMeta =
    quoteStatus.quoteSourceLabel === "Mixed"
      ? "Saved provider prices and prices you entered."
      : quoteStatus.quoteSourceLabel === "Live"
        ? "Saved provider prices; freshness is shown on Dashboard."
        : quoteStatus.quoteSourceLabel === "Manual"
          ? "Prices you entered yourself."
          : "No separate price updates saved yet.";
  const priceSourceLabel = quoteStatus.quoteSourceLabel === "Live"
    ? "Provider"
    : quoteStatus.quoteSourceLabel === "Waiting"
      ? "None yet"
      : quoteStatus.quoteSourceLabel;

  return (
    <ScreenContainer scroll testID="settings-screen">
      <View style={styles.content}>
        <ScreenHeader compact title="Settings" />

        <Pressable
          accessibilityLabel="Toggle value masking"
          accessibilityHint="Hides portfolio amounts. Quantities, percentages, and per-unit prices stay visible, except Futures position details."
          accessibilityRole="switch"
          accessibilityState={{ checked: maskWealthValues }}
          onPress={() => {
            void handleToggleMasking();
          }}
          style={({ pressed }) => [
            styles.toggleRow,
            pressed && styles.pressed,
          ]}
          testID="value-mask-toggle"
        >
          <View style={styles.toggleCopy}>
            <AppText weight="bold">
              Value masking
            </AppText>
            <AppText color="secondary">
              Hide portfolio amounts. Preview {MASKED_INR_VALUE}
            </AppText>
            <AppText color="secondary" variant="caption">
              Quantities, percentages, and per-unit prices stay visible, except Futures position details.
            </AppText>
          </View>
          <View accessible={false} importantForAccessibility="no-hide-descendants" style={[styles.switchTrack, maskWealthValues && styles.switchOn]}>
            <View
              style={[
                styles.switchThumb,
                maskWealthValues && styles.switchThumbOn,
              ]}
            />
          </View>
        </Pressable>

        <Pressable
          accessibilityLabel="Toggle screenshot blocking"
          accessibilityHint="Blocks screenshots, screen recording and the recent-apps preview of CogVest."
          accessibilityRole="switch"
          accessibilityState={{ checked: blockScreenCapture }}
          onPress={() => {
            void handleToggleScreenCapture();
          }}
          style={({ pressed }) => [styles.toggleRow, pressed && styles.pressed]}
          testID="screen-capture-toggle"
        >
          <View style={styles.toggleCopy}>
            <AppText weight="bold">Block screenshots</AppText>
            <AppText color="secondary">
              Hide CogVest from screenshots, screen recording and the recent-apps preview.
            </AppText>
            <AppText color="secondary" variant="caption">
              Off by default. Turn it off to take a screenshot for a bug report.
            </AppText>
          </View>
          <View accessible={false} importantForAccessibility="no-hide-descendants" style={[styles.switchTrack, blockScreenCapture && styles.switchOn]}>
            <View style={[styles.switchThumb, blockScreenCapture && styles.switchThumbOn]} />
          </View>
        </Pressable>

        <Pressable
          accessibilityLabel="Show value on home-screen widget"
          accessibilityHint="Lets the CogVest widget show your portfolio value. Masking and App lock still hide it."
          accessibilityRole="switch"
          accessibilityState={{ checked: showWidgetValue }}
          onPress={toggleShowWidgetValue}
          style={({ pressed }) => [styles.toggleRow, pressed && styles.pressed]}
          testID="widget-value-toggle"
        >
          <View style={styles.toggleCopy}>
            <AppText weight="bold">Show value on widget</AppText>
            <AppText color="secondary">
              Let the home-screen widget show your portfolio value and its change.
            </AppText>
            <AppText color="secondary" variant="caption">
              Off by default. Masking and App lock hide it, whatever this says.
            </AppText>
          </View>
          <View accessible={false} importantForAccessibility="no-hide-descendants" style={[styles.switchTrack, showWidgetValue && styles.switchOn]}>
            <View style={[styles.switchThumb, showWidgetValue && styles.switchThumbOn]} />
          </View>
        </Pressable>

        {appLockStore ? <AppLockSettings appLockStore={appLockStore} /> : null}

        <PremiumCard section testID="appearance-settings">
          <SectionHeader title="Appearance" />
          <View accessibilityLabel="Appearance" accessibilityRole="radiogroup">
            {([
              { value: "system", label: "Follow system" },
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
            ] as const).map((option) => (
              <Pressable key={option.value} accessibilityRole="radio"
                accessibilityLabel={`${option.label} appearance`}
                accessibilityState={{ checked: appearance === option.value }}
                testID={`appearance-${option.value}`}
                onPress={() => setAppearance(option.value)}
                style={({ pressed }) => [styles.appearanceOption, pressed && styles.pressed]}>
                <AppText style={styles.appearanceLabel}>{option.label}</AppText>
                <Ionicons accessible={false} name={appearance === option.value ? "radio-button-on" : "radio-button-off"}
                  size={24} color={appearance === option.value ? colors.primary : colors.text.secondary} />
              </Pressable>
            ))}
          </View>
        </PremiumCard>

        <PremiumCard section testID="display-mode-settings">
          <SectionHeader title="Display" />
          <View testID="display-mode-options" accessibilityLabel="Display mode" accessibilityRole="radiogroup" style={[styles.modeOptions, stacked && styles.modeOptionsStacked]}>
            {displayOptions.map((option) => {
              const selected = displayMode === option.value;

              return (
                <Pressable
                  accessibilityLabel={`${option.label} display mode`}
                  accessibilityHint={option.description}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  key={option.value}
                  onPress={() => {
                    void handleDisplayModeChange(option.value);
                  }}
                  style={({ pressed }) => [
                    styles.modeOption,
                    selected && styles.modeOptionSelected,
                    pressed && styles.pressed,
                  ]}
                  testID={`display-mode-${option.value}`}
                >
                  <Ionicons
                    accessible={false}
                    importantForAccessibility="no-hide-descendants"
                    name={selected ? "radio-button-on" : "radio-button-off"}
                    size={24}
                    color={selected ? colors.primary : colors.text.secondary}
                    style={styles.controlIcon}
                  />
                  <AppText style={styles.modeLabel} weight="bold">{option.label}</AppText>
                </Pressable>
              );
            })}
          </View>
          <AppText color="secondary" variant="caption" accessibilityLiveRegion="polite" testID="display-mode-description">
            {displayOptions.find((option) => option.value === displayMode)?.description}
          </AppText>
        </PremiumCard>

        <PremiumCard section testID="futures-settings-card">
          <SectionHeader title="Investment tools" />
          <GroupedListRow
            icon="swap-horizontal-outline"
            title="Binance USDT futures"
            meta="Manually record cross-margin, one-way positions and wallet activity."
            onPress={() => router.push("/futures")}
            showChevron
            testID="open-futures-action"
          />
          <GroupedListRow
            icon="pie-chart-outline"
            title="Target allocation"
            meta={allocationTargets
              ? `Equity ${allocationTargets.equity}% · Debt ${allocationTargets.debt}% · Crypto ${allocationTargets.crypto}% · Cash ${allocationTargets.cash}%`
              : "Set the mix you aim for and see the drift on the Dashboard."}
            onPress={() => router.push("/allocation-targets")}
            showChevron
            testID="open-allocation-targets"
          />
          <GroupedListRow
            icon="repeat-outline"
            title="SIPs"
            meta={sipTemplates.length
              ? `${sipTemplates.length === 1 ? "1 SIP" : `${sipTemplates.length} SIPs`}. The Dashboard asks you to confirm each instalment.`
              : "Get a monthly reminder to confirm each SIP purchase."}
            onPress={() => router.push("/sips")}
            showChevron
            testID="open-sips"
          />
          <GroupedListRow
            icon="document-attach-outline"
            title="Import a file"
            meta="CAS, Zerodha tradebook, EPF or PPF statement, or a CogVest CSV. CogVest opens the matching review."
            onPress={() => router.push("/import-file")}
            showChevron
            testID="open-import-file"
          />
        </PremiumCard>

        <PremiumCard section testID="backup-settings-card">
          <SectionHeader title="Portfolio backup" />
          <GroupedListRow
            icon="save-outline"
            meta="Save a copy to a location you choose, protected with a passphrase if you like."
            onPress={() => router.push("/backup?mode=export")}
            showChevron
            testID="backup-portfolio-action"
            title="Back up portfolio"
          />
          <GroupedListRow
            icon="arrow-undo-outline"
            meta="Review a backup before it replaces this device's portfolio."
            onPress={() => router.push("/backup?mode=restore")}
            showChevron
            testID="restore-backup-action"
            title="Restore backup"
          />
          {backupStatusStore ? <BackupReminderSettings backupStatusStore={backupStatusStore} /> : null}
        </PremiumCard>

        <View style={styles.informationGroup}>
          <SectionHeader title="App information" />
          <PremiumCard section testID="privacy-storage-card">
            <Pressable
              accessibilityLabel="Privacy and storage details"
              accessibilityRole="button"
              accessibilityState={{ expanded: isPrivacyDetailsExpanded }}
              onPress={() => setIsPrivacyDetailsExpanded((expanded) => !expanded)}
              style={({ pressed }) => [
                styles.disclosureRow,
                pressed && styles.pressed,
              ]}
              testID="privacy-details-toggle"
            >
              <View style={styles.disclosureCopy}>
                <AppText weight="medium">Privacy & storage</AppText>
                <AppText color="secondary" variant="caption">
                  No account • No cloud sync • No analytics
                </AppText>
              </View>
              <Ionicons accessible={false} importantForAccessibility="no-hide-descendants"
                name={isPrivacyDetailsExpanded ? "chevron-up" : "chevron-down"}
                size={20} color={colors.text.secondary} style={styles.controlIcon} />
            </Pressable>
            {isPrivacyDetailsExpanded ? (
              <View style={styles.privacyDetails} testID="privacy-storage-details">
                <AppText color="secondary" variant="caption">
                  Records stay in app-private Android storage, protected by device security; CogVest adds no encryption of its own.
                </AppText>
                <AppText color="secondary" variant="caption">
                  Backups are not encrypted unless you protect them with a passphrase: save them only somewhere you trust.
                </AppText>
                <GroupedListRow
                  icon="cloud-offline-outline"
                  title="Android backup"
                  meta="Cloud backup, device-to-device, and cross-platform transfer are disabled."
                  testID="settings-android-backup"
                  value="Excluded"
                />
                <GroupedListRow
                  icon="person-circle-outline"
                  title="Account"
                  meta="No sign-in or online profile required."
                  value="Not required"
                />
                <GroupedListRow
                  icon="cloud-offline-outline"
                  title="Cloud sync"
                  meta="No portfolio data is sent to a backend."
                  value="Off"
                />
                <GroupedListRow
                  icon="analytics-outline"
                  title="Analytics"
                  meta="CogVest does not collect usage analytics."
                  value="Off"
                />
              </View>
            ) : null}
          </PremiumCard>

          <PremiumCard section testID="settings-prices-card">
            <Pressable
              accessibilityLabel="Price information"
              accessibilityRole="button"
              accessibilityState={{ expanded: isPriceDetailsExpanded }}
              onPress={() => setIsPriceDetailsExpanded((expanded) => !expanded)}
              style={({ pressed }) => [styles.disclosureRow, pressed && styles.pressed]}
              testID="settings-price-details-toggle"
            >
              <View style={styles.disclosureCopy}>
                <AppText weight="medium">Price information</AppText>
                <AppText color="secondary" variant="caption">
                  Sources and dates of price updates
                </AppText>
              </View>
              <Ionicons accessible={false} importantForAccessibility="no-hide-descendants"
                name={isPriceDetailsExpanded ? "chevron-up" : "chevron-down"}
                size={20} color={colors.text.secondary} style={styles.controlIcon} />
            </Pressable>
            {isPriceDetailsExpanded ? (
              <View style={styles.privacyDetails} testID="settings-price-details">
                <AppText color="secondary" variant="caption">
                  These are separate price updates. Prices entered with initial holdings may also be in use; check Dashboard for valuation coverage.
                </AppText>
                <View style={styles.priceDate} testID="settings-newest-price-date">
                  <AppText weight="bold">Newest price update date</AppText>
                  <AppText color="secondary">{quoteStatus.latestQuoteLabel}</AppText>
                  <AppText color="secondary" variant="caption">
                    {`${quoteStatus.quoteCount} price update${
                      quoteStatus.quoteCount === 1 ? "" : "s"
                    }. Other prices may be older. This is not a refresh time.`}
                  </AppText>
                </View>
                <GroupedListRow
                  icon="pulse-outline"
                  title="Price sources"
                  meta={quoteSourceMeta}
                  value={priceSourceLabel}
                />
                <GroupedListRow
                  icon="cloud-offline-outline"
                  testID="settings-manual-price-updates"
                  title="Manual price updates"
                  meta="You can enter a price when automatic pricing is unavailable."
                  value={`${quoteStatus.manualFallbackCount} price update${
                    quoteStatus.manualFallbackCount === 1 ? "" : "s"
                  }`}
                />
              </View>
            ) : null}
          </PremiumCard>

          <PremiumCard section>
            <GroupedListRow
              icon="cash-outline"
              testID="settings-base-currency"
              title="Base currency"
              meta="Portfolio totals are reported in INR."
              value="INR"
            />
            <GroupedListRow
              icon="phone-portrait-outline"
              title="Version"
              meta="CogVest for Android."
              value={Constants.expoConfig?.version ?? "Not available"}
            />
          </PremiumCard>
        </View>
      </View>
    </ScreenContainer>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  appearanceOption: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: interaction.minimumTouchTarget, paddingVertical: spacing.sm },
  appearanceLabel: { flex: 1 },
  controlIcon: {
    flexShrink: 0,
  },
  priceDate: {
    gap: spacing.xs,
    paddingVertical: spacing.sm,
  },
  informationGroup: { gap: spacing.xs, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border.subtle, paddingTop: spacing.md },
  content: {
    gap: spacing.cardGap,
    paddingBottom: spacing.lg,
    // Same top as the other tabs, so the title sits in one place (#866).
    paddingTop: spacing.sm,
  },
  disclosureCopy: {
    flex: 1,
    gap: spacing.xs,
  },
  disclosureRow: {
    alignItems: "center",
    flexDirection: "row",
    gap: spacing.md,
    minHeight: interaction.minimumTouchTarget,
    paddingVertical: spacing.xs,
  },
  modeOption: {
    flex: 1,
    alignItems: "center",
    borderRadius: radii.button,
    flexDirection: "row",
    gap: spacing.md,
    justifyContent: "center",
    minHeight: interaction.minimumTouchTarget,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  modeOptionSelected: {
    backgroundColor: colors.surface.elevated,
  },
  modeOptions: {
    flexDirection: "row",
    backgroundColor: colors.surface.card,
    borderRadius: radii.button,
    padding: spacing.xs,
    gap: spacing.xs,
  },
  modeOptionsStacked: { flexDirection: "column" },
  modeLabel: { flexShrink: 1 },
  pressed: {
    opacity: interaction.pressedOpacity,
  },
  privacyDetails: {
    gap: spacing.xs,
    paddingTop: spacing.xs,
  },
  switchOn: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  switchThumb: {
    backgroundColor: colors.text.primary,
    borderRadius: 9,
    height: 18,
    width: 18,
  },
  switchThumbOn: {
    backgroundColor: colors.text.inverse,
    alignSelf: "flex-end",
  },
  // The off track's 1dp outline meets non-text contrast (#669).
  switchTrack: {
    flexShrink: 0,
    backgroundColor: colors.surface.elevated,
    borderColor: colors.border.strong,
    borderRadius: radii.pill,
    borderWidth: 1,
    justifyContent: "center",
    padding: 3,
    width: 44,
  },
  toggleCopy: {
    flex: 1,
    gap: spacing.xs,
  },
  toggleRow: {
    paddingHorizontal: spacing.xs,
    paddingVertical: spacing.md,
    alignItems: "center",
    flexDirection: "row",
    gap: spacing.sm,
    justifyContent: "space-between",
  },
}));
