import Constants from "expo-constants";
import { useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { StoreApi } from "zustand/vanilla";

import {
  AppButton,
  AppText,
  IconButton,
  MaskedValue,
  PremiumCard,
  ScreenContainer,
  ScreenHeader,
  SectionHeader,
} from "@/src/components/common";
import { FormTextField } from "@/src/components/forms";
import { createFamilySummary } from "@/src/domain/familySummary";
import { formatINR } from "@/src/domain/formatters";
import { useFocusedBackHandler, usePortfolioFields } from "@/src/hooks";
import {
  getFamilySummaryService,
  kinfileKeyFingerprint,
  parseKinfileImportKey,
  type FamilySummaryService,
} from "@/src/services/familySummary";
import { getPortfolioStore, type PortfolioStoreState } from "@/src/store";
import { spacing, useTheme } from "@/src/theme";

import { familySummaryLeftOut, familySummaryPreviewView } from "./familySummaryView";

type Props = {
  onBack: () => void;
  now?: Date;
  service?: FamilySummaryService;
  store?: StoreApi<PortfolioStoreState>;
};

const failureText = (error: unknown, fallback: string) =>
  error instanceof Error && error.message ? error.message : fallback;

/** Summary for family (#966): an encrypted list of where the money is, for the Kinfile app. */
export function FamilySummaryScreen({ now = new Date(), onBack, service = getFamilySummaryService(), store = getPortfolioStore() }: Props) {
  const { colors } = useTheme();
  const records = usePortfolioFields(store, [
    "assets", "cashEntries", "epf", "fixedDeposits", "openingPositions", "ppfAccounts", "ppfLedgerEntries", "preferences",
    "quoteCache", "trades",
  ]);
  const [key, setKey] = useState(() => service.readKey());
  const [candidate, setCandidate] = useState<string>();
  const [replacing, setReplacing] = useState(false);
  const [paste, setPaste] = useState("");
  const [problem, setProblem] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [busy, setBusy] = useState(false);
  // A second tap before the button disables must not start a second file.
  const saving = useRef(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  useFocusedBackHandler(() => {
    if (!busy) onBack();
  });

  const day = now.toDateString();
  const summary = useMemo(() => createFamilySummary({
    appVersion: Constants.expoConfig?.version ?? "unknown",
    assets: records.assets,
    cashEntries: records.cashEntries,
    epf: records.epf,
    fixedDeposits: records.fixedDeposits,
    now,
    openingPositions: records.openingPositions,
    ppfAccounts: records.ppfAccounts,
    ppfLedgerEntries: records.ppfLedgerEntries,
    quoteCache: records.quoteCache,
    trades: records.trades,
    // The summary is valued once per calendar day, like the Dashboard.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [day, records.assets, records.cashEntries, records.epf, records.fixedDeposits, records.openingPositions,
    records.ppfAccounts, records.ppfLedgerEntries, records.quoteCache, records.trades]);
  const preview = familySummaryPreviewView(summary);
  const masked = records.preferences.maskWealthValues;

  const pickFile = async () => {
    setProblem(undefined);
    setMessage(undefined);
    try {
      const picked = await service.pickKeyFile();
      if (picked) setCandidate(picked);
    } catch (error) {
      setProblem(failureText(error, "That file couldn't be read."));
    }
  };

  const checkPaste = () => {
    setMessage(undefined);
    try {
      // Only checked here; it's saved after the fingerprint is compared.
      setCandidate(parseKinfileImportKey(paste));
      setProblem(undefined);
    } catch (error) {
      setProblem(failureText(error, "That isn't a Kinfile import key."));
    }
  };

  const useCandidate = () => {
    if (!candidate) return;
    try {
      setKey(service.saveKey(candidate));
      setCandidate(undefined);
      setReplacing(false);
      setPaste("");
      setProblem(undefined);
      setMessage("Kinfile key saved.");
    } catch (error) {
      setProblem(failureText(error, "The key couldn't be saved. Try again."));
    }
  };

  const removeKey = () => {
    try {
      service.removeKey();
      setKey(null);
      setConfirmRemove(false);
      setMessage("Kinfile key removed. Files already saved aren't changed.");
    } catch (error) {
      setProblem(failureText(error, "The key couldn't be removed. Try again."));
    }
  };

  const save = async () => {
    if (!key || saving.current) return;
    saving.current = true;
    setBusy(true);
    setProblem(undefined);
    setMessage(undefined);
    try {
      const name = await service.save(summary, key);
      if (name) setMessage(`Saved ${name}. Open it in Kinfile to import it.`);
    } catch (error) {
      setProblem(failureText(error, "The summary couldn't be saved. Try again."));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  return (
    <ScreenContainer scroll testID="family-summary-screen">
      <View style={styles.content}>
        <ScreenHeader
          leading={<IconButton accessibilityLabel="Back" disabled={busy} icon="arrow-back" onPress={onBack} testID="family-summary-back" />}
          subtitle="Where your money is, for your family records app"
          title="Summary for family"
        />

        {message ? (
          <PremiumCard testID="family-summary-message">
            <AppText accessibilityLiveRegion="polite" color="secondary">{message}</AppText>
          </PremiumCard>
        ) : null}
        {problem ? (
          <PremiumCard testID="family-summary-problem">
            <AppText accessibilityLiveRegion="polite" style={{ color: colors.loss }}>{problem}</AppText>
          </PremiumCard>
        ) : null}

        <PremiumCard section style={styles.card} testID="family-summary-key-card">
          <SectionHeader title="Kinfile import key" />
          {key && !replacing ? (
            <>
              <AppText color="secondary">The summary is encrypted so only Kinfile can open it.</AppText>
              <AppText testID="family-summary-key-fingerprint" weight="medium">{kinfileKeyFingerprint(key)}</AppText>
              <AppText color="secondary" variant="caption">Check this matches the key Kinfile shows.</AppText>
              {confirmRemove ? (
                <>
                  <AppText>Remove this key? You'll need to add it again to save another summary.</AppText>
                  <View style={styles.actions}>
                    <AppButton onPress={removeKey} testID="family-summary-remove-confirm" title="Remove" variant="destructive" />
                    <AppButton onPress={() => setConfirmRemove(false)} testID="family-summary-remove-cancel" title="Keep" variant="secondary" />
                  </View>
                </>
              ) : (
                <View style={styles.actions}>
                  <AppButton disabled={busy} onPress={() => setReplacing(true)} testID="family-summary-replace-key" title="Replace key" variant="secondary" />
                  <AppButton disabled={busy} onPress={() => setConfirmRemove(true)} testID="family-summary-remove-key" title="Remove key" variant="ghost" />
                </View>
              )}
            </>
          ) : candidate ? (
            <>
              <AppText>Check this matches the key Kinfile shows:</AppText>
              <AppText testID="family-summary-candidate-fingerprint" weight="medium">{kinfileKeyFingerprint(candidate)}</AppText>
              <View style={styles.actions}>
                <AppButton onPress={useCandidate} testID="family-summary-use-key" title="Use this key" />
                <AppButton onPress={() => setCandidate(undefined)} testID="family-summary-candidate-cancel" title="Cancel" variant="secondary" />
              </View>
            </>
          ) : (
            <>
              <AppText color="secondary">
                In Kinfile, open the import key and save it as a file, or copy it. CogVest keeps only this public key; it
                can't open the files it saves.
              </AppText>
              <AppButton onPress={() => void pickFile()} testID="family-summary-pick-key" title="Pick the key file" />
              <FormTextField
                label="Or paste the key"
                onChangeText={setPaste}
                placeholder="age1pq1…"
                testID="family-summary-paste-key"
                value={paste}
              />
              <View style={styles.actions}>
                <AppButton disabled={!paste.trim()} onPress={checkPaste} testID="family-summary-check-key" title="Check key" variant="secondary" />
                {replacing ? (
                  <AppButton onPress={() => { setReplacing(false); setPaste(""); setProblem(undefined); }}
                    testID="family-summary-replace-cancel" title="Cancel" variant="ghost" />
                ) : null}
              </View>
            </>
          )}
        </PremiumCard>

        <PremiumCard section style={styles.card} testID="family-summary-preview">
          <SectionHeader title="What's included" />
          {preview.empty ? (
            <AppText color="secondary" testID="family-summary-empty">There's nothing to include yet.</AppText>
          ) : (
            <>
              {preview.lines.map((line) => (
                <View key={line.testID} style={styles.line} testID={line.testID}>
                  <AppText style={styles.label}>{line.label}</AppText>
                  <AppText testID={`${line.testID}-value`} weight="medium">{line.count}</AppText>
                </View>
              ))}
              <View style={styles.line}>
                <AppText style={styles.label} weight="medium">Total today</AppText>
                <MaskedValue exactValue={formatINR(preview.total)} masked={masked} testID="family-summary-total"
                  value={formatINR(preview.total)} weight="bold" />
              </View>
              {preview.missingNote ? <AppText color="secondary" variant="caption">{preview.missingNote}</AppText> : null}
            </>
          )}
          <AppText color="secondary" variant="caption">{familySummaryLeftOut}</AppText>
          <AppText color="secondary" variant="caption">Hiding values doesn't change the file; it only affects this screen.</AppText>
          <AppButton
            disabled={!key || replacing || busy || preview.empty}
            onPress={() => void save()}
            testID="family-summary-save"
            title={busy ? "Saving…" : "Save summary"}
          />
          {!key ? <AppText color="secondary" variant="caption">Add the Kinfile key first.</AppText> : null}
        </PremiumCard>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  card: { gap: spacing.sm },
  content: { gap: spacing.lg },
  label: { flex: 1 },
  line: { alignItems: "center", flexDirection: "row", gap: spacing.md },
});
