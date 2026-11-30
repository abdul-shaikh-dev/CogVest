import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import {
  AppButton, AppText, BottomSheet, GroupedListRow, MaskedValue, PremiumCard, SectionHeader,
} from "@/src/components/common";
import type { CategoryTotals, TaxEstimate } from "@/src/domain/capitalGains";
import { formatINR } from "@/src/domain/formatters";
import { spacing, createThemedStyles } from "@/src/theme";
import type { SlabRate } from "@/src/types";

import { estimateLineDetail, estimateLineLabel, signedINR, slabBands, totalsRows } from "./capitalGainsView";

/** Shared pieces of the capital gains screen (#926): one figure leads, detail follows. */

export function SignedAmount({ masked, testID, value, variant }: {
  masked: boolean; testID?: string; value: number; variant?: "hero" | "section";
}) {
  const styles = useStyles();
  return (
    <MaskedValue
      masked={masked}
      style={value > 0 ? styles.gain : value < 0 ? styles.loss : undefined}
      testID={testID}
      value={signedINR(value)}
      variant={variant}
      weight={variant ? "bold" : "medium"}
    />
  );
}

/** The hero: one labelled figure, then up to two supporting lines. */
export function SummaryHero({ children, label, masked, testID, value }: {
  children?: ReactNode; label: string; masked: boolean; testID: string; value: number;
}) {
  const styles = useStyles();
  return (
    <PremiumCard section style={styles.hero} testID={testID}>
      <AppText color="secondary">{label}</AppText>
      <SignedAmount masked={masked} testID={`${testID}-value`} value={value} variant="hero" />
      {children}
    </PremiumCard>
  );
}

/** How much of the yearly long-term equity exemption a net gain uses. */
export function ExemptionMeter({ exemption, masked, net, testIDPrefix }: {
  exemption: number; masked: boolean; net: number; testIDPrefix: string;
}) {
  const styles = useStyles();
  const share = exemption > 0 ? Math.min(1, Math.max(0, net) / exemption) : 0;
  return (
    <View style={styles.meterBlock}>
      <View
        accessibilityLabel={masked ? "Share of the exemption used, hidden" : `${Math.round(share * 100)}% of the exemption used`}
        accessible
        style={styles.track}
      >
        <View style={[styles.fill, { width: masked ? "0%" : `${share * 100}%` }]} />
      </View>
      <View style={styles.line}>
        <AppText color="secondary" variant="caption">Long-term equity</AppText>
        <MaskedValue masked={masked} testID={`${testIDPrefix}-net`} value={formatINR(net)} variant="caption" weight="medium" />
      </View>
      <View style={styles.line}>
        <AppText color="secondary" variant="caption">Yearly exemption</AppText>
        <MaskedValue masked={masked} value={formatINR(exemption)} variant="caption" weight="medium" />
      </View>
    </View>
  );
}

export function HeroLine({ label, masked, testID, value }: { label: string; masked: boolean; testID?: string; value: number }) {
  const styles = useStyles();
  return (
    <View style={styles.line}>
      <AppText color="secondary">{label}</AppText>
      <MaskedValue masked={masked} testID={testID} value={formatINR(value)} weight="bold" />
    </View>
  );
}

/** Net per category and term, signed; gains and losses only where both occur. */
export function CategoryCard({ masked, testIDPrefix = "", title, totals }: {
  masked: boolean; testIDPrefix?: string; title: string; totals: readonly CategoryTotals[];
}) {
  const styles = useStyles();
  const groups = totalsRows({ totals: [...totals] });
  if (groups.length === 0) return null;
  return (
    <PremiumCard section style={styles.group} testID={`${testIDPrefix}capital-gains-categories`}>
      <SectionHeader title={title} />
      {groups.map((group, index) => (
        <View key={group.category} style={[styles.category, index > 0 && styles.divided]} testID={`${testIDPrefix}capital-gains-total-${group.category}`}>
          <AppText weight="bold">{group.title}</AppText>
          {group.rows.map((row) => (
            <View key={row.key} style={styles.term}>
              <View style={styles.line}>
                <AppText color="secondary">{row.label}</AppText>
                <SignedAmount masked={masked} testID={`${testIDPrefix}${row.key}-net`} value={row.net} />
              </View>
              {row.gains !== 0 && row.losses !== 0 ? (
                <AppText color="secondary" testID={`${testIDPrefix}${row.key}-detail`} variant="caption">
                  {masked ? "Gains and losses hidden" : `Gains ${formatINR(row.gains)} · losses ${formatINR(row.losses)}`}
                </AppText>
              ) : null}
            </View>
          ))}
        </View>
      ))}
    </PremiumCard>
  );
}

/** Estimated tax at fixed rates and, once chosen, the user's slab rate. */
export function EstimateCard({ estimate, masked, onChooseSlab, slabRate }: {
  estimate: TaxEstimate; masked: boolean; onChooseSlab: () => void; slabRate: SlabRate | undefined;
}) {
  const styles = useStyles();
  const needsSlab = estimate.lines.some((line) => line.kind === "slab");
  return (
    <PremiumCard section style={styles.group} testID="capital-gains-estimate">
      <AppText color="secondary">{estimate.complete ? "Estimated tax" : "Estimated tax, so far"}</AppText>
      <MaskedValue masked={masked} testID="capital-gains-tax-total" value={formatINR(estimate.total)} variant="section" weight="bold" />
      {estimate.lines.map((line) => (
        <View key={line.key} style={styles.term} testID={`capital-gains-tax-${line.key}`}>
          <View style={styles.line}>
            <AppText style={styles.shrink}>{estimateLineLabel(line)}</AppText>
            {line.tax === null
              ? <AppText color="secondary" weight="medium">Not estimated</AppText>
              : <MaskedValue masked={masked} value={formatINR(line.tax)} weight="medium" />}
          </View>
          <AppText color="secondary" variant="caption">
            {masked ? (line.rate === null ? "Amount hidden" : `At ${line.rate}%`) : estimateLineDetail(line)}
          </AppText>
        </View>
      ))}
      {needsSlab ? (
        <GroupedListRow
          meta="Used only for gains taxed at your slab rate"
          onPress={onChooseSlab}
          showChevron
          testID="capital-gains-slab-row"
          title="Your slab rate"
          value={slabRate === undefined ? "Not set" : `${slabRate}%`}
        />
      ) : null}
      <AppText color="secondary" variant="caption">
        An estimate before surcharge, 4% cess, rebates and your other income. Losses aren't set off across lines.
      </AppText>
    </PremiumCard>
  );
}

export function SlabRateSheet({ onClose, onSelect, selected, visible }: {
  onClose: () => void; onSelect: (rate: SlabRate | undefined) => void; selected: SlabRate | undefined; visible: boolean;
}) {
  const styles = useStyles();
  return (
    <BottomSheet closeLabel="Close slab rate" onRequestClose={onClose} testID="capital-gains-slab-sheet" visible={visible}>
      <View style={styles.group}>
        <AppText variant="section" weight="bold">Your slab rate</AppText>
        <AppText color="secondary">
          Pick the band your total income falls in under the new regime. Only the rate is saved, never your income.
        </AppText>
        {slabBands.map(({ band, rate }) => (
          <GroupedListRow
            accessibilityRole="radio"
            accessibilityState={{ checked: selected === rate }}
            key={rate}
            meta={band}
            onPress={() => onSelect(rate)}
            selected={selected === rate}
            testID={`capital-gains-slab-${rate}`}
            title={`${rate}%`}
          />
        ))}
        <AppText color="secondary" variant="caption">
          Total income up to ₹12L can pay no tax after the rebate, but the rebate doesn't cover gains on shares and equity
          funds. A large gain can also move part of your income into a higher band.
        </AppText>
        {selected === undefined ? null : (
          <AppButton onPress={() => onSelect(undefined)} testID="capital-gains-slab-clear" title="Clear slab rate" variant="secondary" />
        )}
      </View>
    </BottomSheet>
  );
}

export function AboutSheet({ children, onClose, visible }: { children: ReactNode; onClose: () => void; visible: boolean }) {
  const styles = useStyles();
  return (
    <BottomSheet closeLabel="Close about" onRequestClose={onClose} testID="capital-gains-about-sheet" visible={visible}>
      <View style={styles.group}>
        <AppText variant="section" weight="bold">About this report</AppText>
        {children}
      </View>
    </BottomSheet>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  category: { gap: spacing.xs, paddingTop: spacing.sm },
  divided: { borderTopColor: colors.border.subtle, borderTopWidth: StyleSheet.hairlineWidth },
  fill: { backgroundColor: colors.primary, borderRadius: 3, height: "100%" },
  gain: { color: colors.profit },
  group: { gap: spacing.sm },
  hero: { gap: spacing.sm },
  line: { alignItems: "center", flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, justifyContent: "space-between" },
  loss: { color: colors.loss },
  meterBlock: { gap: spacing.xs, paddingTop: spacing.xs },
  shrink: { flexShrink: 1 },
  term: { gap: 2 },
  track: { backgroundColor: colors.border.subtle, borderRadius: 3, height: 6, overflow: "hidden" },
}));
