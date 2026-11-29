import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import type { StoreApi } from "zustand/vanilla";

import { AppButton, AppText, GroupedListRow, PremiumCard } from "@/src/components/common";
import { useAutoBackup, type AutoBackupStoreState } from "@/src/services/backup/autoBackup";
import { spacing, useTheme } from "@/src/theme";

import { autoBackupStatus } from "./autoBackupView";

const openAutoBackup = () => router.push("/auto-backup");

/** The "Automatic backup" row in the Settings backup card (#899). */
export function AutoBackupSettingsRow({ store }: { store: StoreApi<AutoBackupStoreState> }) {
  const { settings } = useAutoBackup(store);
  const status = autoBackupStatus(settings);
  return (
    <GroupedListRow
      icon="sync-outline"
      meta={status.rowMeta}
      onPress={openAutoBackup}
      showChevron
      testID="auto-backup-row"
      title="Automatic backup"
    />
  );
}

/**
 * A Dashboard note while automatic backup is failing (#899). Silence would
 * look like safety, so a failure stays visible until a backup succeeds.
 */
export function AutoBackupFailureNote({ onOpen = openAutoBackup, store }: { onOpen?: () => void; store: StoreApi<AutoBackupStoreState> }) {
  const { colors } = useTheme();
  const { settings } = useAutoBackup(store);
  const status = autoBackupStatus(settings);
  if (status.kind !== "failing") return null;
  return (
    <PremiumCard testID="dashboard-auto-backup-failure">
      <AppText weight="bold">{status.title}</AppText>
      <AppText style={{ color: colors.loss }} variant="caption">{status.message}</AppText>
      <View style={styles.actions}>
        <AppButton onPress={onOpen} testID="dashboard-auto-backup-failure-open" title="Fix automatic backup" variant="secondary" />
      </View>
    </PremiumCard>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
});
