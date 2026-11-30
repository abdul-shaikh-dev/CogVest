import { useMemo, useState, useSyncExternalStore } from "react";
import { Share, StyleSheet, View } from "react-native";

import {
  AppButton, AppText, IconButton, PremiumCard, ScreenContainer, ScreenHeader,
} from "@/src/components/common";
import { errorLogKindLabel, formatErrorLogText, type ErrorLogEntry } from "@/src/domain/errorLog";
import { formatDate } from "@/src/domain/formatters";
import { useFocusedBackHandler } from "@/src/hooks";
import type { ErrorLogStore } from "@/src/services/errorLog";
import { createThemedStyles, spacing } from "@/src/theme";

function whenLabel(at: string) {
  const date = new Date(at);
  if (!Number.isFinite(date.getTime())) return at;
  const time = date.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: false });
  return `${formatDate(at.slice(0, 10))}, ${time}`;
}

/** Settings › Error log (#903): view, share or clear the errors kept on this phone. */
export function ErrorLogScreen({ log, onBack }: { log: ErrorLogStore; onBack: () => void }) {
  const styles = useStyles();
  // read() returns a new array each time; the subscription's version keys the snapshot.
  const version = useSyncExternalStore(log.subscribe, () => versionOf(log), () => versionOf(log));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- version stands for the log's contents.
  const current = useMemo(() => log.read(), [log, version]);
  const newestFirst = useMemo(() => [...current].reverse(), [current]);
  const [confirmClear, setConfirmClear] = useState(false);
  const [message, setMessage] = useState<string>();

  useFocusedBackHandler(onBack);

  const share = async () => {
    try {
      await Share.share({ message: formatErrorLogText(current), title: "CogVest error log" });
    } catch {
      setMessage("The share sheet couldn't open. Try again.");
    }
  };

  return (
    <ScreenContainer scroll testID="error-log-screen">
      <View style={styles.content}>
        <ScreenHeader
          leading={<IconButton accessibilityLabel="Back" icon="chevron-back" onPress={onBack} testID="error-log-back" />}
          subtitle="Kept on this phone only. Amounts, names, symbols and notes are removed."
          title="Error log"
        />
        {message ? (
          <AppText accessibilityLiveRegion="polite" color="secondary" testID="error-log-message">{message}</AppText>
        ) : null}
        {newestFirst.length === 0 ? (
          <PremiumCard testID="error-log-empty">
            <AppText weight="bold">No errors recorded</AppText>
            <AppText color="secondary" variant="caption">
              If CogVest hits an unexpected error, it&apos;s saved here so you can share it.
            </AppText>
          </PremiumCard>
        ) : (
          <>
            <View style={styles.actions}>
              <AppButton onPress={() => void share()} testID="error-log-share" title="Share as text" variant="secondary" />
              {confirmClear ? null : (
                <AppButton onPress={() => setConfirmClear(true)} testID="error-log-clear" title="Clear log" variant="secondary" />
              )}
            </View>
            {confirmClear ? (
              <PremiumCard elevated testID="error-log-clear-confirm">
                <AppText weight="bold">Clear the error log?</AppText>
                <AppText color="secondary" variant="caption">This removes the saved errors. Your portfolio isn&apos;t affected.</AppText>
                <View style={styles.actions}>
                  <AppButton onPress={() => setConfirmClear(false)} testID="error-log-clear-cancel" title="Keep log" variant="secondary" />
                  <AppButton
                    onPress={() => {
                      log.clear();
                      setConfirmClear(false);
                      setMessage("Error log cleared.");
                    }}
                    testID="error-log-clear-confirm-button"
                    title="Clear"
                    variant="destructive"
                  />
                </View>
              </PremiumCard>
            ) : null}
            <AppText color="secondary" testID="error-log-count" variant="caption">
              {newestFirst.length === 1 ? "1 error, newest first." : `${newestFirst.length} errors, newest first.`}
            </AppText>
            {newestFirst.map((entry, index) => <ErrorLogItem entry={entry} index={index} key={entry.id} />)}
          </>
        )}
      </View>
    </ScreenContainer>
  );
}

function ErrorLogItem({ entry, index }: { entry: ErrorLogEntry; index: number }) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const label = `${errorLogKindLabel(entry)}${entry.fatal ? ", app closed" : ""}`;
  return (
    <PremiumCard style={styles.item} testID={`error-log-entry-${index}`}>
      <AppText weight="bold">{label}</AppText>
      <AppText color="secondary" variant="caption">
        {whenLabel(entry.at)} · {entry.screen ?? "Unknown screen"} · App {entry.appVersion}
      </AppText>
      <AppText testID={`error-log-entry-${index}-message`}>{entry.name}: {entry.message || "No message"}</AppText>
      {entry.stack.length > 0 ? (
        <>
          <AppButton
            onPress={() => setOpen((value) => !value)}
            testID={`error-log-entry-${index}-details`}
            title={open ? "Hide details" : "Show details"}
            variant="secondary"
          />
          {open ? <AppText color="secondary" style={styles.stack} variant="caption">{entry.stack.join("\n")}</AppText> : null}
        </>
      ) : null}
    </PremiumCard>
  );
}

// A cheap change marker: the newest entry's id and the count.
function versionOf(log: ErrorLogStore) {
  const entries = log.read();
  return `${entries.length}:${entries.at(-1)?.id ?? ""}`;
}

const useStyles = createThemedStyles(() => StyleSheet.create({
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  content: { gap: spacing.lg },
  item: { gap: spacing.xs },
  stack: { fontFamily: "monospace" },
}));
