import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import {
  AppButton, AppText, BottomSheet, DisclosureButton, GroupedListRow, PremiumCard, SectionHeader, androidRipple,
  getPressedStateStyle, minimumTouchTargetStyle,
} from "@/src/components/common";
import { taxCategoryLabels } from "@/src/domain/capitalGains";
import type { TaxCategoryChange } from "@/src/store";
import { spacing, createThemedStyles } from "@/src/theme";
import { taxCategories, type TaxCategory } from "@/src/types";

import { confirmAllChanges, suggestionBreakdown, type FixChild, type FixItem } from "./capitalGainsView";

/** Saves tax categories; returns false when the store rejected them. */
export type SetCategories = (changes: TaxCategoryChange[]) => boolean;

type LastChange = { message: string; undo: TaxCategoryChange[] };

/**
 * What to check before the totals can be trusted (#900, #929). Suggested
 * categories can be confirmed here, all at once or one by one, or changed,
 * and any of those can be undone (#932).
 */
export function FixSection({ items, onSetCategories }: { items: FixItem[]; onSetCategories?: SetCategories }) {
  const styles = useStyles();
  const [last, setLast] = useState<LastChange | null>(null);
  const [failed, setFailed] = useState(false);
  if (items.length === 0 && !last) return null;

  const save = (changes: TaxCategoryChange[], message: string) => {
    if (!onSetCategories || changes.length === 0) return;
    // Suggestions have no saved category, so undo clears what was just set.
    const ok = onSetCategories(changes);
    setFailed(!ok);
    setLast(ok ? { message, undo: changes.map(({ assetId }) => ({ assetId, taxCategory: null })) } : null);
  };
  const undo = () => {
    if (last && onSetCategories?.(last.undo)) setLast(null);
  };

  return (
    <PremiumCard section style={styles.group} testID="capital-gains-fixes">
      <SectionHeader title="To check" />
      {last ? (
        <View accessibilityLiveRegion="polite" style={styles.done} testID="capital-gains-categories-saved">
          <AppText style={styles.grow} variant="caption" weight="medium">{last.message}</AppText>
          <TextAction label="Undo" onPress={undo} testID="capital-gains-categories-undo" />
        </View>
      ) : null}
      {failed ? (
        <AppText accessibilityLiveRegion="polite" color="secondary" testID="capital-gains-categories-failed" variant="caption">
          The categories couldn't be saved. Try again from each holding's edit screen.
        </AppText>
      ) : null}
      {items.map((item) => (item.children ? (
        onSetCategories
          ? <SuggestionGroup item={item} key={item.key} onSave={save} />
          : <GroupedFix item={item} key={item.key} />
      ) : (
        <View key={item.key} style={styles.fix} testID={`capital-gains-fix-${item.key}`}>
          <AppText weight="medium">{item.title}</AppText>
          <AppText color="secondary" variant="caption">{item.detail}</AppText>
        </View>
      )))}
    </PremiumCard>
  );
}

/** Many holdings with the same thing to check, as one entry that opens to list them (#929). */
function GroupedFix({ item }: { item: FixItem }) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.fix} testID={`capital-gains-fix-${item.key}`}>
      <DisclosureButton expanded={open} onPress={() => setOpen((value) => !value)} testID={`capital-gains-fix-${item.key}-toggle`} title={item.title} />
      <AppText color="secondary" variant="caption">{item.detail}</AppText>
      {open ? item.children?.map((child) => (
        <View key={child.key} style={styles.child} testID={`capital-gains-fix-${child.key}`}>
          <AppText variant="caption" weight="medium">{child.title}</AppText>
          <AppText color="secondary" variant="caption">{child.detail}</AppText>
        </View>
      )) : null}
    </View>
  );
}

/** Suggested categories: confirm all in one tap, or review, confirm or change each (#932). */
function SuggestionGroup({ item, onSave }: { item: FixItem; onSave: (changes: TaxCategoryChange[], message: string) => void }) {
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const [changing, setChanging] = useState<FixChild | null>(null);
  const all = confirmAllChanges(item);
  const count = all.length;
  return (
    <View style={styles.fix} testID={`capital-gains-fix-${item.key}`}>
      <AppText weight="medium">{item.title}</AppText>
      <AppText color="secondary" variant="caption">{item.detail}</AppText>
      {count > 1 ? (
        <AppText testID="capital-gains-suggestion-breakdown" variant="caption" weight="medium">{suggestionBreakdown(item)}</AppText>
      ) : null}
      <AppButton
        onPress={() => onSave(all, count === 1 ? "Confirmed 1 category." : `Confirmed ${count} categories.`)}
        testID="capital-gains-confirm-all"
        title={count === 1 ? "Confirm it" : `Confirm all ${count}`}
        variant="secondary"
      />
      <DisclosureButton
        expanded={open}
        onPress={() => setOpen((value) => !value)}
        testID={`capital-gains-fix-${item.key}-toggle`}
        title="Review one by one"
      />
      {open ? item.children?.map((child) => (
        <View key={child.key} style={styles.child} testID={`capital-gains-fix-${child.key}`}>
          <View style={styles.grow}>
            <AppText variant="caption" weight="medium">{child.title}</AppText>
            <AppText color="secondary" variant="caption">{child.detail}</AppText>
          </View>
          <TextAction
            accessibilityLabel={`Change the tax category of ${child.title}`}
            label="Change"
            onPress={() => setChanging(child)}
            testID={`capital-gains-change-${child.assetId}`}
          />
          {child.category ? (
            <TextAction
              accessibilityLabel={`Confirm ${child.title} as ${taxCategoryLabels[child.category]}`}
              label="Confirm"
              onPress={() => onSave([{ assetId: child.assetId, taxCategory: child.category! }],
                `Confirmed ${child.title} as ${taxCategoryLabels[child.category!]}.`)}
              testID={`capital-gains-confirm-${child.assetId}`}
            />
          ) : null}
        </View>
      )) : null}
      <CategorySheet
        child={changing}
        onClose={() => setChanging(null)}
        onSelect={(category) => {
          if (!changing) return;
          onSave([{ assetId: changing.assetId, taxCategory: category }], `Set ${changing.title} to ${taxCategoryLabels[category]}.`);
          setChanging(null);
        }}
      />
    </View>
  );
}

const categoryHints: Record<TaxCategory, string> = {
  listedEquity: "Shares listed on NSE or BSE",
  equityFund: "At least 65% in Indian shares, including arbitrage funds",
  debtFund: "Debt, liquid and money market funds",
  otherFund: "Gold, silver, international and fund-of-funds",
  crypto: "Bitcoin and other virtual digital assets",
};

function CategorySheet({ child, onClose, onSelect }: {
  child: FixChild | null; onClose: () => void; onSelect: (category: TaxCategory) => void;
}) {
  const styles = useStyles();
  return (
    <BottomSheet closeLabel="Close tax category" onRequestClose={onClose} testID="capital-gains-category-sheet" visible={child !== null}>
      <View style={styles.group}>
        <AppText variant="section" weight="bold">Tax category</AppText>
        {child ? <AppText color="secondary">{child.title}</AppText> : null}
        {taxCategories.map((category) => (
          <GroupedListRow
            accessibilityRole="radio"
            accessibilityState={{ checked: child?.category === category }}
            key={category}
            meta={child?.category === category ? `Suggested · ${categoryHints[category]}` : categoryHints[category]}
            onPress={() => onSelect(category)}
            selected={child?.category === category}
            testID={`capital-gains-category-${category}`}
            title={taxCategoryLabels[category]}
          />
        ))}
      </View>
    </BottomSheet>
  );
}

function TextAction({ accessibilityLabel, label, onPress, testID }: {
  accessibilityLabel?: string; label: string; onPress: () => void; testID: string;
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityRole="button"
      android_ripple={androidRipple()}
      onPress={onPress}
      style={({ pressed }) => [styles.action, minimumTouchTargetStyle, getPressedStateStyle({ pressed })]}
      testID={testID}
    >
      <AppText style={styles.actionLabel} variant="caption" weight="bold">{label}</AppText>
    </Pressable>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  action: { alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.sm },
  actionLabel: { color: colors.primary },
  child: {
    alignItems: "center", borderLeftColor: colors.border.subtle, borderLeftWidth: 2, flexDirection: "row", gap: spacing.xs,
    paddingLeft: spacing.sm,
  },
  done: { alignItems: "center", flexDirection: "row", gap: spacing.sm },
  fix: { gap: spacing.xs },
  group: { gap: spacing.sm },
  grow: { flex: 1, gap: 2 },
}));
