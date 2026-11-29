import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { StoreApi } from "zustand/vanilla";

import {
  AppButton,
  AppText,
  IconButton,
  PremiumCard,
  ScreenContainer,
  ScreenHeader,
  SectionHeader,
} from "@/src/components/common";
import { FormTextField } from "@/src/components/forms";
import { autoBackupKeepOptions, type AutoBackupKeep } from "@/src/domain/autoBackup";
import { useFocusedBackHandler } from "@/src/hooks";
import {
  useAutoBackup,
  type AutoBackupFolder,
  type AutoBackupRunResult,
  type AutoBackupStoreState,
} from "@/src/services/backup/autoBackup";
import { interaction, spacing, useTheme } from "@/src/theme";

import { autoBackupSetupProblem, autoBackupStatus, keepLabel } from "./autoBackupView";

function runMessage(result: AutoBackupRunResult) {
  switch (result.kind) {
    case "saved": return "Backup saved.";
    case "failed": return undefined; // The status card explains it.
    case "skipped":
      switch (result.reason) {
        case "busy": return "A backup is already being saved.";
        case "recovery-pending": return "Restart CogVest to finish local data recovery first.";
        case "not-ready": return "Your records aren't ready yet. Try again in a moment.";
        default: return undefined;
      }
  }
}

/** Automatic encrypted backup to a folder the user chose (#899). */
export function AutoBackupScreen({ onBack, store }: { onBack: () => void; store: StoreApi<AutoBackupStoreState> }) {
  const { colors } = useTheme();
  const state = useAutoBackup(store);
  const { settings, running } = state;
  const status = autoBackupStatus(settings);
  const [folder, setFolder] = useState<AutoBackupFolder>();
  const [passphrase, setPassphrase] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [problem, setProblem] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [confirmOff, setConfirmOff] = useState(false);

  useFocusedBackHandler(() => {
    if (!running) onBack();
  });

  const chooseFolder = async () => {
    const picked = await state.chooseFolder();
    if (picked) {
      setFolder(picked);
      setProblem(undefined);
    }
    return picked;
  };

  const turnOn = async () => {
    const issue = autoBackupSetupProblem({ folderChosen: Boolean(folder), passphrase, confirmation });
    if (issue || !folder) {
      setProblem(issue);
      return;
    }
    setProblem(undefined);
    setMessage(undefined);
    const outcome = await state.enable(folder, passphrase);
    if (outcome.ok) {
      setPassphrase("");
      setConfirmation("");
      setFolder(undefined);
      setMessage("Automatic backup is on. The first backup is saved.");
    } else {
      setProblem(outcome.message);
    }
  };

  const changeFolder = async () => {
    const picked = await state.chooseFolder();
    if (!picked) return;
    const result = await state.changeFolder(picked);
    setMessage(result.kind === "saved" ? `Backups now go to ${picked.label}.` : result.kind === "failed"
      ? "CogVest couldn't save a backup in that folder, so backups still go to the old one."
      : runMessage(result));
  };

  const turnOff = () => {
    try {
      state.disable();
      setConfirmOff(false);
      setMessage("Automatic backup is off. Files already saved stay in the folder.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Automatic backup couldn't be turned off. Try again.");
    }
  };

  const setKeep = (keep: AutoBackupKeep) => {
    try {
      state.setKeep(keep);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The setting couldn't be saved. Try again.");
    }
  };

  return (
    <ScreenContainer scroll testID="auto-backup-screen">
      <View style={styles.content}>
        <ScreenHeader
          leading={<IconButton accessibilityLabel="Back" disabled={running} icon="chevron-back" onPress={onBack} testID="auto-backup-back" />}
          subtitle="Encrypted copies saved to a folder you choose"
          title="Automatic backup"
        />

        {message ? (
          <PremiumCard testID="auto-backup-message">
            <AppText accessibilityLiveRegion="polite" color="secondary">{message}</AppText>
          </PremiumCard>
        ) : null}

        {settings ? (
          <>
            <PremiumCard style={styles.card} testID="auto-backup-status">
              <AppText testID="auto-backup-status-title" weight="bold">{status.title}</AppText>
              {status.kind === "failing" ? (
                <>
                  <AppText style={{ color: colors.loss }} testID="auto-backup-failure">{status.message}</AppText>
                  <AppText color="secondary" variant="caption">
                    {status.lastSuccess ? `Last successful backup: ${status.lastSuccess}.` : "No automatic backup has been saved yet."}
                  </AppText>
                  {status.fix === "choose-folder" ? (
                    <AppButton disabled={running} onPress={() => void changeFolder()} testID="auto-backup-fix" title="Choose another folder" />
                  ) : status.fix === "retry" ? (
                    <AppButton
                      disabled={running}
                      onPress={() => void state.runNow().then((result) => setMessage(runMessage(result)))}
                      testID="auto-backup-fix"
                      title="Try again"
                    />
                  ) : (
                    <AppButton disabled={running} onPress={turnOff} testID="auto-backup-fix" title="Set up again" />
                  )}
                </>
              ) : null}
              <AppText color="secondary" testID="auto-backup-folder" variant="caption">Folder: {settings.folderLabel}</AppText>
              {settings.lastFileName ? (
                <AppText color="secondary" testID="auto-backup-file" variant="caption">Latest file: {settings.lastFileName}</AppText>
              ) : null}
              <AppText color="secondary" variant="caption">
                CogVest saves a backup when your records change and at least once a week, while the app is open or just
                after you leave it. One file is kept for each day.
              </AppText>
              <AppButton
                disabled={running}
                onPress={() => void state.runNow().then((result) => setMessage(runMessage(result)))}
                testID="auto-backup-run-now"
                title="Back up now"
                variant="secondary"
              />
            </PremiumCard>

            <PremiumCard style={styles.card} testID="auto-backup-keep">
              <SectionHeader title="Keep backups for" />
              <View accessibilityLabel="Keep backups for" accessibilityRole="radiogroup">
                {autoBackupKeepOptions.map((keep) => {
                  const selected = settings.keep === keep;
                  return (
                    <Pressable
                      accessibilityLabel={`Keep backups for ${keepLabel(keep)}`}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      key={keep}
                      onPress={() => setKeep(keep)}
                      style={({ pressed }) => [styles.option, pressed && styles.pressed]}
                      testID={`auto-backup-keep-${keep}`}
                    >
                      <AppText style={styles.label}>{keepLabel(keep)}</AppText>
                      <Ionicons
                        accessible={false}
                        color={selected ? colors.primary : colors.text.secondary}
                        name={selected ? "radio-button-on" : "radio-button-off"}
                        size={24}
                      />
                    </Pressable>
                  );
                })}
              </View>
              <AppText color="secondary" variant="caption">
                Older automatic backups are removed. Manual backups and other files in the folder are never touched.
              </AppText>
            </PremiumCard>

            <PremiumCard style={styles.card}>
              {/* The failure card already offers this when the folder is the problem. */}
              {status.kind === "failing" && status.fix === "choose-folder" ? null : (
                <AppButton
                  disabled={running}
                  onPress={() => void changeFolder()}
                  testID="auto-backup-change-folder"
                  title="Choose another folder"
                  variant="secondary"
                />
              )}
              {confirmOff ? (
                <View style={styles.card} testID="auto-backup-off-confirm">
                  <AppText color="secondary">
                    Turn off automatic backup? Files already saved stay in the folder. The saved key is deleted, so
                    turning it on again needs your passphrase.
                  </AppText>
                  <View style={styles.actions}>
                    <AppButton onPress={turnOff} testID="auto-backup-off-confirm-yes" title="Turn off" variant="destructive" />
                    <AppButton onPress={() => setConfirmOff(false)} testID="auto-backup-off-confirm-no" title="Keep on" variant="ghost" />
                  </View>
                </View>
              ) : (
                <AppButton disabled={running} onPress={() => setConfirmOff(true)} testID="auto-backup-off" title="Turn off" variant="ghost" />
              )}
            </PremiumCard>
          </>
        ) : (
          <PremiumCard style={styles.card} testID="auto-backup-setup">
            <SectionHeader title="Set up automatic backup" />
            <AppText color="secondary">
              CogVest is the only copy of your portfolio. Automatic backup saves an encrypted copy to a folder you
              choose, so a lost or reset phone doesn&apos;t lose your records.
            </AppText>
            <AppText color="secondary" variant="caption">
              Choose a folder you trust, ideally one your phone syncs or copies elsewhere. CogVest does not upload it.
            </AppText>
            <AppButton
              disabled={running}
              onPress={() => void chooseFolder()}
              testID="auto-backup-choose-folder"
              title={folder ? "Choose a different folder" : "Choose folder"}
              variant="secondary"
            />
            {folder ? <AppText testID="auto-backup-chosen-folder" weight="bold">Folder: {folder.label}</AppText> : null}
            <FormTextField
              label="Passphrase"
              onChangeText={(value) => {
                setPassphrase(value);
                setProblem(undefined);
              }}
              secretName="passphrase"
              secureTextEntry
              testID="auto-backup-passphrase"
              value={passphrase}
            />
            <FormTextField
              label="Confirm passphrase"
              onChangeText={(value) => {
                setConfirmation(value);
                setProblem(undefined);
              }}
              secretName="passphrase"
              secureTextEntry
              testID="auto-backup-passphrase-confirm"
              value={confirmation}
            />
            <AppText color="secondary" variant="caption">
              Every automatic backup opens with this passphrase. CogVest keeps a key made from it on this phone, never
              the passphrase itself. If you forget it, the backups can&apos;t be opened.
            </AppText>
            {problem ? (
              <AppText accessibilityLiveRegion="polite" style={{ color: colors.loss }} testID="auto-backup-problem">{problem}</AppText>
            ) : null}
            <AppButton
              disabled={running}
              onPress={() => void turnOn()}
              testID="auto-backup-enable"
              title="Turn on automatic backup"
            />
          </PremiumCard>
        )}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  card: { gap: spacing.sm },
  content: { gap: spacing.lg },
  label: { flex: 1 },
  option: {
    alignItems: "center",
    flexDirection: "row",
    gap: spacing.md,
    minHeight: interaction.minimumTouchTarget,
    paddingVertical: spacing.sm,
  },
  pressed: { opacity: interaction.pressedOpacity },
});
