import { useState } from "react";
import { StyleSheet, View } from "react-native";

import {
  AppButton,
  AppText,
  BottomSheet,
  DisclosureButton,
  GroupedListRow,
  IconButton,
  PremiumCard,
  ScreenContainer,
  ScreenHeader,
  SectionHeader,
} from "@/src/components/common";
import { FormTextField } from "@/src/components/forms";
import type { StatementCheckRow } from "@/src/domain/depositoryStatement/compare";
import { useAutoSelectOnce } from "@/src/features/importFile/useAutoSelectOnce";
import { readDepositoryStatement } from "@/src/services/import-export/depositoryStatementRead";
import { getPortfolioStore } from "@/src/store";
import { createThemedStyles, spacing } from "@/src/theme";

import {
  allMatch,
  differentHelp,
  likelySameHelp,
  onlyCogVestHelp,
  olderThanRecordsText,
  onlyStatementHelp,
  rowKey,
  rowMeta,
  summaryText,
} from "./depositoryCheckView";
import { useDepositoryCheck, type DepositoryCheckDeps } from "./useDepositoryCheck";

type Props = Partial<Pick<DepositoryCheckDeps, "readStatement" | "store">> & Pick<DepositoryCheckDeps, "pickFile"> & {
  /** "Import a file" already chose the statement (#960): take it on arrival. */
  autoChoose?: boolean;
  onAddHolding: (prefill: { isin: string; quantity: string; query: string }) => void;
  onBack: () => void;
  onOpenHolding: (assetId: string) => void;
};

/**
 * Checks CogVest against a CDSL consolidated account statement (#952). Read
 * on the phone; the PDF, its password and the comparison are never saved.
 */
export function DepositoryCheckScreen({
  autoChoose,
  onAddHolding,
  onBack,
  onOpenHolding,
  pickFile,
  readStatement = ({ password, source }) => readDepositoryStatement({ password, source }),
  store = getPortfolioStore(),
}: Props) {
  const styles = useStyles();
  const state = useDepositoryCheck({ pickFile, readStatement, store });
  useAutoSelectOnce(autoChoose, state.choose);
  const [showMatches, setShowMatches] = useState(false);
  const { check } = state;

  const rowsOf = <Kind extends StatementCheckRow["kind"]>(kind: Kind) =>
    (check?.rows.filter((row) => row.kind === kind) ?? []) as Extract<StatementCheckRow, { kind: Kind }>[];

  return (
    <ScreenContainer scroll testID="depository-check-screen">
      <View style={styles.content}>
        <ScreenHeader leading={<IconButton accessibilityLabel="Back" icon="arrow-back" onPress={onBack} />}
          subtitle="CDSL consolidated account statement" title="Check against your statement" />

        {!check ? (
          <PremiumCard section>
            <AppText color="secondary">
              Choose the statement PDF CDSL emails you each month. CogVest reads it on this phone and compares the units of each
              holding, by ISIN, on the statement date.
            </AppText>
            <AppText color="secondary" variant="caption">
              The PDF and its password aren&apos;t kept. Nothing changes unless you choose a fix.
            </AppText>
            <AppButton disabled={state.reading} onPress={state.choose} testID="choose-depository-statement"
              title={state.file ? "Choose another PDF" : "Choose statement PDF"}
              variant={state.file ? "secondary" : "primary"} />
            {state.file ? (
              <>
                <AppText selectable testID="depository-statement-file" weight="bold">{state.file.name}</AppText>
                <FormTextField label="Statement password" onChangeText={state.setPassword} onSubmitEditing={state.read}
                  returnKeyType="done" secureTextEntry testID="depository-statement-password" value={state.password} />
                <AppText color="secondary" variant="caption">Usually your PAN in capitals. Read on this device, never saved.</AppText>
                <AppButton disabled={state.reading} onPress={state.read} testID="read-depository-statement"
                  title={state.reading ? "Reading statement…" : "Check statement"} />
              </>
            ) : null}
          </PremiumCard>
        ) : null}

        {state.problem ? (
          <PremiumCard testID="depository-check-problem">
            <AppText selectable style={styles.error}>{state.problem}</AppText>
          </PremiumCard>
        ) : null}
        {state.checkFailed ? (
          <PremiumCard testID="depository-check-failed">
            <AppText style={styles.error}>
              Your holdings couldn&apos;t be worked out on the statement date, usually because of a split that needs checking.
            </AppText>
          </PremiumCard>
        ) : null}

        {check ? (
          <>
            <PremiumCard section>
              <AppText testID="depository-check-summary" weight="bold">{summaryText(check)}</AppText>
              {allMatch(check) ? (
                <AppText color="secondary" testID="depository-check-all-match">
                  Every holding matches the statement.
                </AppText>
              ) : null}
              <AppText color="secondary" variant="caption">
                Units only. Records dated after the statement date aren&apos;t counted.
              </AppText>
              {olderThanRecordsText(check.asOf, state.earliestRecord) ? (
                <AppText color="secondary" testID="depository-check-older" variant="caption">
                  {olderThanRecordsText(check.asOf, state.earliestRecord)}
                </AppText>
              ) : null}
            </PremiumCard>

            {check.counts.different ? (
              <PremiumCard section testID="depository-check-different">
                <SectionHeader title="Different" />
                <AppText color="secondary" variant="caption">{differentHelp}</AppText>
                {rowsOf("different").map((row) => (
                  <GroupedListRow icon="git-compare-outline" key={rowKey(row)} meta={rowMeta(row)}
                    onPress={() => onOpenHolding(row.assetIds[0])} testID={`depository-row-${row.isin}`} title={row.name} />
                ))}
              </PremiumCard>
            ) : null}

            {check.counts.likelySame ? (
              <PremiumCard section testID="depository-check-likely-same">
                <SectionHeader title="Likely the same" />
                <AppText color="secondary" variant="caption">{likelySameHelp}</AppText>
                {rowsOf("likelySame").map((row) => (
                  <View key={rowKey(row)} style={styles.fixRow} testID={`depository-row-${row.isin}`}>
                    <AppText weight="bold">{row.name}</AppText>
                    <AppText color="secondary" variant="caption">In CogVest as {row.cogvestName}</AppText>
                    <AppText color="secondary" variant="caption">{rowMeta(row)}</AppText>
                    <View style={styles.fixActions}>
                      <AppButton onPress={() => state.saveIsin(row.assetId, row.isin)}
                        testID={`depository-save-isin-${row.isin}`} title="Save ISIN" variant="secondary" />
                    </View>
                  </View>
                ))}
              </PremiumCard>
            ) : null}

            {check.counts.onlyStatement ? (
              <PremiumCard section testID="depository-check-only-statement">
                <SectionHeader title="Only on the statement" />
                <AppText color="secondary" variant="caption">{onlyStatementHelp}</AppText>
                {rowsOf("onlyStatement").map((row) => (
                  <View key={rowKey(row)} style={styles.fixRow} testID={`depository-row-${row.isin}`}>
                    <AppText weight="bold">{row.name}</AppText>
                    <AppText color="secondary" variant="caption">{rowMeta(row)}</AppText>
                    <View style={styles.fixActions}>
                      <AppButton
                        onPress={() => onAddHolding({ isin: row.isin, quantity: String(row.statementQuantity), query: row.name })}
                        testID={`depository-add-${row.isin}`} title="Add holding" variant="secondary" />
                      {state.linkCandidates.length ? (
                        <AppButton onPress={() => state.setLinkIsin(row.isin)} testID={`depository-link-${row.isin}`}
                          title="Link to a holding" variant="secondary" />
                      ) : null}
                    </View>
                  </View>
                ))}
              </PremiumCard>
            ) : null}

            {check.counts.onlyCogVest ? (
              <PremiumCard section testID="depository-check-only-cogvest">
                <SectionHeader title="Only in CogVest" />
                <AppText color="secondary" variant="caption">{onlyCogVestHelp}</AppText>
                {rowsOf("onlyCogVest").map((row) => (
                  <GroupedListRow icon="help-circle-outline" key={rowKey(row)} meta={rowMeta(row)}
                    onPress={() => onOpenHolding(row.assetId)} testID={`depository-row-${row.assetId}`} title={row.name} />
                ))}
              </PremiumCard>
            ) : null}

            {check.counts.matches ? (
              <PremiumCard section testID="depository-check-matches">
                <DisclosureButton expanded={showMatches} onPress={() => setShowMatches((shown) => !shown)}
                  testID="depository-check-matches-toggle" title={`Matching (${check.counts.matches})`} />
                {showMatches
                  ? rowsOf("matches").map((row) => (
                    <GroupedListRow accessibilityRole="text" icon="checkmark-circle-outline" key={rowKey(row)} meta={rowMeta(row)}
                      testID={`depository-row-${row.isin}`} title={row.name} />
                  ))
                  : null}
              </PremiumCard>
            ) : null}

            <AppButton onPress={state.startOver} testID="depository-check-again" title="Check another statement" variant="secondary" />
          </>
        ) : null}
      </View>

      <BottomSheet closeLabel="Close link holding" onRequestClose={() => state.setLinkIsin(null)}
        testID="depository-link-sheet" visible={state.linkIsin !== null}>
        <View style={styles.sheet}>
          <AppText variant="title">Link to a holding</AppText>
          <AppText color="secondary">
            Saves ISIN {state.linkIsin} on the holding you choose. Only holdings with no ISIN saved are listed.
          </AppText>
          {state.linkCandidates.map((asset) => (
            <GroupedListRow icon="link-outline" key={asset.id} meta={asset.symbol} onPress={() => state.link(asset.id)}
              testID={`depository-link-to-${asset.id}`} title={asset.name} />
          ))}
        </View>
      </BottomSheet>
    </ScreenContainer>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  content: { gap: spacing.cardGap, paddingTop: spacing.sm },
  error: { color: colors.loss },
  fixActions: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  fixRow: { gap: spacing.xs, paddingVertical: spacing.sm },
  sheet: { gap: spacing.sm },
}));
