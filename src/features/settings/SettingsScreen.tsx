import * as Haptics from "expo-haptics";
import Constants from "expo-constants";
import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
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
  SegmentedControl,
} from "@/src/components/common";
import { getPortfolioStore, type PortfolioStoreState } from "@/src/store";
import { AutoBackupSettingsRow } from "@/src/features/backup/AutoBackupSettings";
import { BackupReminderSettings } from "@/src/features/backup/BackupReminderSettings";
import type { AutoBackupStoreState } from "@/src/services/backup/autoBackup";
import type { BackupStatusState } from "@/src/services/backup/backupStatus";
import { AppLockSettings } from "@/src/features/security";
import type { AppLockState } from "@/src/services/security/appLock";
import { interaction, radii, spacing, useTheme, createThemedStyles } from "@/src/theme";

import { QuoteProviderStatusList } from "./QuoteProviderStatusList";
import { useSettings } from "./useSettings";

type SettingsScreenProps = {
  store?: StoreApi<PortfolioStoreState>;
  /** Last backup and the reminder setting show only when this is given (#759). */
  backupStatusStore?: StoreApi<BackupStatusState>;
  /** The App lock setting shows only when this is given (#761). */
  appLockStore?: StoreApi<AppLockState>;
  /** The automatic backup row shows only when this is given (#899). */
  autoBackupStore?: StoreApi<AutoBackupStoreState>;
};

// Short labels so the three fit one segmented row (#880).
const appearanceOptions = [
  { accessibilityLabel: "Follow system appearance", label: "System", testID: "appearance-system", value: "system" as const },
  { accessibilityLabel: "Light appearance", label: "Light", testID: "appearance-light", value: "light" as const },
  { accessibilityLabel: "Dark appearance", label: "Dark", testID: "appearance-dark", value: "dark" as const },
];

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
  autoBackupStore,
}: SettingsScreenProps) {
  const { colors } = useTheme();
  const styles = useStyles();
  const [isPrivacyDetailsExpanded, setIsPrivacyDetailsExpanded] =
    useState(false);
  const [isPriceDetailsExpanded, setIsPriceDetailsExpanded] = useState(false);
  const {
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
          <SegmentedControl
            accessibilityLabel="Appearance"
            onSelect={setAppearance}
            options={appearanceOptions}
            selected={appearance}
          />
        </PremiumCard>

        <PremiumCard section testID="display-mode-settings">
          <SectionHeader title="Display" />
          <SegmentedControl
            accessibilityLabel="Display mode"
            onSelect={(mode) => {
              void handleDisplayModeChange(mode);
            }}
            options={displayOptions.map((option) => ({
              accessibilityHint: option.description,
              accessibilityLabel: `${option.label} display mode`,
              label: option.label,
              testID: `display-mode-${option.value}`,
              value: option.value,
            }))}
            selected={displayMode}
            testID="display-mode-options"
          />
          <AppText color="secondary" variant="caption" accessibilityLiveRegion="polite" testID="display-mode-description">
            {displayOptions.find((option) => option.value === displayMode)?.description}
          </AppText>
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
          {autoBackupStore ? <AutoBackupSettingsRow store={autoBackupStore} /> : null}
          <GroupedListRow
            icon="people-outline"
            meta="A short list of where your money is and roughly how much, for a family records app. It doesn't include your transactions."
            onPress={() => router.push("/family-summary")}
            showChevron
            testID="family-summary-action"
            title="Summary for family"
          />
          {backupStatusStore ? <BackupReminderSettings backupStatusStore={backupStatusStore} /> : null}
        </PremiumCard>

        <PremiumCard section testID="statement-check-card">
          <SectionHeader title="Check your records" />
          <GroupedListRow
            icon="git-compare-outline"
            meta="Compare your holdings with your CDSL statement, read on this phone."
            onPress={() => router.push("/depository-check")}
            showChevron
            testID="depository-check-action"
            title="Check against your depository statement"
          />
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
                <QuoteProviderStatusList />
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
            <GroupedListRow
              icon="bug-outline"
              meta="Unexpected errors, kept on this phone without your data."
              onPress={() => router.push("/error-log")}
              showChevron
              testID="settings-error-log"
              title="Error log"
            />
          </PremiumCard>
        </View>
      </View>
    </ScreenContainer>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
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
