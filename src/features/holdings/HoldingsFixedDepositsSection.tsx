import { Pressable, View } from "react-native";

import {
  AppButton,
  AppText,
  CategoryIcon,
  MaskedValue,
  SectionHeader,
  getPressedStateStyle,
} from "@/src/components/common";
import { summarizeFixedDeposits } from "@/src/domain/fixedDeposits";
import { formatCompactINR, formatINR } from "@/src/domain/formatters";
import { fixedDepositRowView, sortFixedDeposits } from "@/src/features/fixedDeposits/fixedDepositView";
import type { FixedDeposit } from "@/src/types";

import { useStyles } from "./holdingsStyles";

/** Fixed deposits (#763): held ones valued per receipt, then closed ones. */
export function FixedDepositsSection({
  deposits,
  maskWealthValues,
  onAddFixedDeposit,
  onReviewFixedDeposit,
  today,
}: {
  deposits: readonly FixedDeposit[];
  maskWealthValues: boolean;
  onAddFixedDeposit?: () => void;
  onReviewFixedDeposit?: (depositId: string) => void;
  today: string;
}) {
  const styles = useStyles();
  const summary = summarizeFixedDeposits(deposits, today);
  return (
    <View style={styles.ppfSection} testID="holdings-fd-section">
      <View style={styles.sectionActionHeader}>
        <SectionHeader title="Fixed deposits" />
        {onAddFixedDeposit ? (
          <AppButton onPress={onAddFixedDeposit} testID="add-fixed-deposit" title="Add FD" variant="secondary" />
        ) : null}
      </View>
      <View style={styles.epfTotalRow} testID="holdings-fd-total">
        <AppText color="secondary">Held FDs · in Debt</AppText>
        <MaskedValue exactValue={formatINR(summary.value)} masked={maskWealthValues}
          testID="holdings-fd-total-value" value={formatCompactINR(summary.value)} weight="bold" />
      </View>
      {sortFixedDeposits(deposits, today).map((deposit) => {
        const view = fixedDepositRowView(deposit, today);
        return (
          <Pressable
            accessibilityLabel={`Open ${deposit.nickname}`}
            accessibilityRole="button"
            key={deposit.id}
            onPress={() => onReviewFixedDeposit?.(deposit.id)}
            style={({ pressed }) => [styles.ppfAccountCard, getPressedStateStyle({ pressed })]}
            testID={`fd-row-${deposit.id}`}
          >
            <CategoryIcon assetClass="debt" size={22} />
            {/* Name and status take the width; the value stays short on the right. */}
            <View style={styles.flex}>
              <AppText weight="bold">{deposit.nickname}</AppText>
              <AppText color="secondary" variant="caption">{deposit.institution}</AppText>
              <AppText color={view.needsClosure ? "primary" : "secondary"} testID={`fd-row-status-${deposit.id}`}
                variant="caption" weight={view.needsClosure ? "medium" : undefined}>
                {view.status}
              </AppText>
            </View>
            <View style={styles.ppfValue}>
              {view.amount === null ? (
                <AppText color="secondary" weight="bold">—</AppText>
              ) : (
                <MaskedValue exactValue={formatINR(view.amount)} masked={maskWealthValues}
                  value={formatCompactINR(view.amount)} weight="bold" />
              )}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
