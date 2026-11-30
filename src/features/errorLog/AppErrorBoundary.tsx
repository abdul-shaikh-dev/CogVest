import { router } from "expo-router";
import { Component, useState, type ErrorInfo, type ReactNode } from "react";
import { Share, StyleSheet, View } from "react-native";
import type { StoreApi } from "zustand/vanilla";

import { AppButton, AppText, PremiumCard, ScreenContainer } from "@/src/components/common";
import { formatErrorLogText, type ErrorLogEntry } from "@/src/domain/errorLog";
import type { AutoBackupRunResult, AutoBackupStoreState } from "@/src/services/backup/autoBackup";
import { getErrorLog, type ErrorLogStore } from "@/src/services/errorLog";
import { createThemedStyles, spacing } from "@/src/theme";

type Props = {
  autoBackupStore?: () => StoreApi<AutoBackupStoreState>;
  children: ReactNode;
  log?: ErrorLogStore;
};

type State = { entry: ErrorLogEntry | null; failed: boolean };

/**
 * Catches a screen that fails to render and shows a way out instead of a blank
 * app (#903). The error is saved to the on-phone log first. Nothing here
 * deletes or resets data: the records are untouched by a render error.
 */
export class AppErrorBoundary extends Component<Props, State> {
  state: State = { entry: null, failed: false };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    const log = this.props.log ?? getErrorLog();
    // The component stack names screens in the app's code; the error's own stack is kept.
    void info;
    this.setState({ entry: log.record({ error, kind: "screen" }) });
  }

  restart = () => {
    this.setState({ entry: null, failed: false });
    // Go back to the Dashboard, so the screen that failed isn't simply shown again.
    requestAnimationFrame(() => {
      try {
        if (router.canDismiss()) router.dismissAll();
        router.replace("/");
      } catch {
        // The navigator isn't ready; the app opens where it was.
      }
    });
  };

  render() {
    if (!this.state.failed) return this.props.children;
    return <AppErrorScreen autoBackupStore={this.props.autoBackupStore} entry={this.state.entry} onRestart={this.restart} />;
  }
}

function backupMessage(result: AutoBackupRunResult) {
  switch (result.kind) {
    case "saved": return "Backup saved to your backup folder.";
    case "failed": return "The backup couldn't be saved. Your records are still on this phone.";
    case "skipped":
      return result.reason === "busy" ? "A backup is already being saved." : "A backup can't be saved right now. Your records are still on this phone.";
  }
}

export function AppErrorScreen({ autoBackupStore, entry, onRestart }: {
  autoBackupStore?: () => StoreApi<AutoBackupStoreState>;
  entry: ErrorLogEntry | null;
  onRestart: () => void;
}) {
  const styles = useStyles();
  const [backingUp, setBackingUp] = useState(false);
  const [message, setMessage] = useState<string>();
  let backup: StoreApi<AutoBackupStoreState> | undefined;
  try { backup = autoBackupStore?.(); } catch { backup = undefined; }
  const canBackUp = backup?.getState().settings !== undefined;

  async function backUpNow() {
    if (!backup) return;
    setBackingUp(true);
    setMessage(undefined);
    try {
      setMessage(backupMessage(await backup.getState().runNow()));
    } catch {
      setMessage("The backup couldn't be saved. Your records are still on this phone.");
    } finally {
      setBackingUp(false);
    }
  }

  return (
    <ScreenContainer scroll testID="app-error-screen">
      <View style={styles.content}>
        <View style={styles.heading}>
          <AppText accessibilityRole="header" variant="title" weight="bold">Something went wrong</AppText>
          <AppText color="secondary">
            This screen stopped working. Your records are saved on this phone, and nothing was changed or deleted.
          </AppText>
        </View>
        <PremiumCard>
          <AppText weight="bold">What you can do</AppText>
          <AppText color="secondary" variant="caption">
            Restart opens the Dashboard again. The error is saved in Settings › Error log, without your amounts, names or notes, so you can share it if it keeps happening.
          </AppText>
        </PremiumCard>
        <View style={styles.actions}>
          <AppButton onPress={onRestart} testID="app-error-restart" title="Restart" />
          {canBackUp ? (
            <AppButton
              disabled={backingUp}
              onPress={() => void backUpNow()}
              testID="app-error-backup"
              title={backingUp ? "Backing up…" : "Back up now"}
              variant="secondary"
            />
          ) : null}
          {entry ? (
            <AppButton
              onPress={() => void Share.share({ message: formatErrorLogText([entry]), title: "CogVest error details" }).catch(() => undefined)}
              testID="app-error-share"
              title="Share error details"
              variant="secondary"
            />
          ) : null}
        </View>
        {message ? (
          <AppText accessibilityLiveRegion="polite" color="secondary" testID="app-error-backup-result" variant="caption">
            {message}
          </AppText>
        ) : null}
      </View>
    </ScreenContainer>
  );
}

const useStyles = createThemedStyles(() => StyleSheet.create({
  actions: { gap: spacing.sm },
  content: { gap: spacing.lg, paddingTop: spacing.xl },
  heading: { gap: spacing.sm },
}));
