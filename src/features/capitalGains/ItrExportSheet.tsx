import { StyleSheet, View } from "react-native";

import { AppButton, AppText, BottomSheet } from "@/src/components/common";
import { itrEstimateWording, itrUnpublishedWording, type ItrBlocker, type ItrExport } from "@/src/domain/capitalGains";
import { spacing, createThemedStyles } from "@/src/theme";
import type { Asset } from "@/src/types";

const blockerText: Record<ItrBlocker["reason"], string> = {
  categoryNotConfirmed: "confirm its tax category",
  lotNeedsFix: "a sale needs fixing",
  unavailable: "its sales couldn't be worked out",
};

/** One line per holding, so several sales of one holding read once. */
export function itrBlockerLines(blockers: readonly ItrBlocker[], assets: readonly Asset[]) {
  const names = new Map(assets.map((asset) => [asset.id, asset.name]));
  const lines = new Map<string, string>();
  for (const blocker of blockers) {
    const name = names.get(blocker.assetId) ?? blocker.assetId;
    // A sale that needs fixing outranks a category to confirm.
    if (!lines.has(name) || blocker.reason !== "categoryNotConfirmed") lines.set(name, `${name}: ${blockerText[blocker.reason]}`);
  }
  return [...lines.values()];
}

/** Asks before saving the tax return files (#947), or says what to fix first. */
export function ItrExportSheet({
  assets, itr, onClose, onSave, saving, visible, yearLabel,
}: {
  assets: readonly Asset[];
  itr: ItrExport | null;
  onClose: () => void;
  onSave: () => void;
  saving: boolean;
  visible: boolean;
  yearLabel: string;
}) {
  const styles = useStyles();
  if (!itr || itr.status === "notOffered") return null;
  return (
    <BottomSheet closeLabel="Close tax return export" dismissible={!saving} onRequestClose={onClose} testID="itr-export-sheet" visible={visible}>
      {itr.status === "blocked" ? (
        <View style={styles.group}>
          <AppText variant="section" weight="bold">Fix these first</AppText>
          <AppText color="secondary">
            The tax return files need every sale in {yearLabel} counted and every tax category confirmed. Nothing is filled in for you.
          </AppText>
          {itrBlockerLines(itr.blockers, assets).map((line) => (
            <AppText key={line} testID="itr-export-blocker">• {line}</AppText>
          ))}
          <AppText color="secondary">Fix them under To check on this screen.</AppText>
          <AppButton onPress={onClose} testID="itr-export-close" title="Close" variant="secondary" />
        </View>
      ) : (
        <View style={styles.group}>
          <AppText variant="section" weight="bold">Export {yearLabel} for the tax return?</AppText>
          {itr.formPublished ? null : <AppText testID="itr-export-unpublished" weight="medium">{itrUnpublishedWording}</AppText>}
          <AppText color="secondary" testID="itr-export-contents">
            Two files: a Schedule 112A file to upload, with {itr.rows.length} row{itr.rows.length === 1 ? "" : "s"}, and a summary
            of totals by schedule. Both include amounts even while values are hidden.
          </AppText>
          <AppText color="secondary">{itrEstimateWording}</AppText>
          <AppButton disabled={saving} onPress={onSave} testID="itr-export-confirm" title={saving ? "Saving…" : "Choose folder and save"} />
          <AppButton disabled={saving} onPress={onClose} testID="itr-export-cancel" title="Cancel" variant="secondary" />
        </View>
      )}
    </BottomSheet>
  );
}

const useStyles = createThemedStyles(() => StyleSheet.create({
  group: { gap: spacing.sm },
}));
