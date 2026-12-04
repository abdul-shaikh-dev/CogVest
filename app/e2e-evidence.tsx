import { useLocalSearchParams } from "expo-router";
import type { ReactNode } from "react";
import { useSyncExternalStore } from "react";
import { StyleSheet, View } from "react-native";

import {
  AppText,
  PremiumCard,
  ScreenContainer,
  ScreenHeader,
  SectionHeader,
} from "@/src/components/common";
import { fiNumberTodayInr } from "@/src/domain/fireGoals";
import { formatINR } from "@/src/domain/formatters";
import { getPortfolioStore } from "@/src/store";
import { isFireGoal } from "@/src/types";
import {
  buildE2ePortfolioEvidence,
  toEvidenceKey,
} from "@/src/testing/e2eEvidence";
import { canUseVisualQaHarness } from "@/src/testing/visualQaSeed";
import { spacing } from "@/src/theme";

export default function E2eEvidenceScreen() {
  const params = useLocalSearchParams<{ token?: string }>();
  const store = getPortfolioStore();
  const state = useSyncExternalStore(
    store.subscribe,
    store.getState,
    store.getState,
  );

  if (
    !canUseVisualQaHarness({ token: params.token })
  ) {
    return (
      <ScreenContainer testID="e2e-evidence-unavailable">
        <ScreenHeader subtitle="Unavailable" title="Test evidence" />
      </ScreenContainer>
    );
  }

  const evidence = buildE2ePortfolioEvidence(state);

  return (
    <ScreenContainer scroll testID="e2e-evidence-screen">
      <ScreenHeader
        subtitle="Read-only persisted state"
        title="E2E evidence"
      />
      <PremiumCard style={styles.card} testID="e2e-evidence-summary">
        <SectionHeader title="Record counts" />
        <EvidenceText testID="e2e-asset-count">
          Asset count: {evidence.assetCount}
        </EvidenceText>
        <EvidenceText testID="e2e-opening-position-count">
          Opening position count: {evidence.openingPositionCount}
        </EvidenceText>
        <EvidenceText testID="e2e-trade-count">
          Trade count: {evidence.tradeCount}
        </EvidenceText>
        <EvidenceText testID="e2e-imported-transaction-count">
          Imported transaction count: {evidence.importedTransactionCount}
        </EvidenceText>
        <EvidenceText testID="e2e-cash-entry-count">
          Cash entry count: {evidence.cashEntryCount}
        </EvidenceText>
        <EvidenceText testID="e2e-payout-count">
          Payout count: {evidence.distributionCount} · confirmed complete: {evidence.distributionCoverageCount}
        </EvidenceText>
        <EvidenceText testID="e2e-ppf-count">
          PPF account count: {evidence.ppfCount}
        </EvidenceText>
        <EvidenceText testID="e2e-epf-count">
          EPF account count: {evidence.epfAccountCount} | entries {evidence.epfEventCount}
        </EvidenceText>
        <EvidenceText testID="e2e-snapshot-count">
          Monthly snapshot count: {evidence.monthlySnapshotCount} | latest {evidence.latestSnapshotMonth ?? "none"}
        </EvidenceText>
        <EvidenceText testID="e2e-goal-count">
          Goal count: {evidence.savingsGoals.length}
        </EvidenceText>
        {evidence.savingsGoals.map((goal) => (
          <EvidenceText key={goal.id} testID={`e2e-goal-${goal.name}`}>
            {`Goal: ${goal.name} | ${isFireGoal(goal)
              ? `FIRE payout ${goal.fire.yearlyPayoutInr} at ${goal.fire.withdrawalRatePct}% withdrawal, ${goal.fire.inflationPct}% inflation | FI number ${
                fiNumberTodayInr(goal.fire)} | date ${goal.targetDate ?? "none"} | stored target ${"targetAmountInr" in goal ? "yes" : "none"}`
              : `target ${goal.targetAmountInr} by ${goal.targetDate}`} | return ${goal.assumedAnnualReturnPct}% | scope ${
              goal.scope.kind === "portfolio"
                ? "portfolio"
                : [goal.scope.includeCash ? "cash" : "", ...goal.scope.assetIds, ...goal.scope.ppfAccountIds, ...goal.scope.epfAccountIds, ...(goal.scope.fixedDepositIds ?? [])].filter(Boolean).join(",")
            }`}
          </EvidenceText>
        ))}
        <EvidenceText testID="e2e-sip-count">
          SIP count: {evidence.sipLines.length} | SIP deposits: {evidence.sipDepositCount}
        </EvidenceText>
        {evidence.sipLines.map((line, index) => (
          <EvidenceText key={line} testID={`e2e-sip-${index}`}>{line}</EvidenceText>
        ))}
        <EvidenceText testID="e2e-allocation-targets">
          {evidence.allocationTargets
            ? `Allocation targets: equity ${evidence.allocationTargets.equity} | debt ${evidence.allocationTargets.debt} | crypto ${evidence.allocationTargets.crypto} | cash ${evidence.allocationTargets.cash}`
            : "Allocation targets: none"}
        </EvidenceText>
        <EvidenceText testID="e2e-value-mask">
          Value mask: {evidence.maskWealthValues ? "on" : "off"}
        </EvidenceText>
        <EvidenceText testID="e2e-duplicate-identity-count">
          Duplicate identity count: {evidence.duplicateIdentityCount}
        </EvidenceText>
      </PremiumCard>

      <PremiumCard style={styles.card} testID="e2e-portfolio-totals">
        <SectionHeader title="Derived portfolio" />
        <EvidenceText testID="e2e-total-invested">
          Total invested: {formatINR(evidence.rollupTotals.totalInvested)}
        </EvidenceText>
        <EvidenceText testID="e2e-total-current">
          Total current: {evidence.rollupTotals.totalCurrentValue === null ? "incomplete" : formatINR(evidence.rollupTotals.totalCurrentValue)}
        </EvidenceText>
        <EvidenceText testID="e2e-cash-balance">
          Cash balance: {formatINR(evidence.cashBalance)}
        </EvidenceText>
        <EvidenceText testID="e2e-valuation-coverage">
          Valuation: {evidence.rollupTotals.valuationCoverage.status} | pending {evidence.rollupTotals.valuationCoverage.pendingHoldings}
        </EvidenceText>
        {evidence.allocation.map((item) => (
          <EvidenceText
            key={item.assetClass}
            testID={`e2e-allocation-${item.assetClass}`}
          >
            Allocation {item.assetClass}: {formatINR(item.value)} | {item.percentage === null ? "unavailable" : `${item.percentage}%`}
          </EvidenceText>
        ))}
      </PremiumCard>

      {evidence.ppfAccounts.map(({ account, confirmedBalance }) => (
        <PremiumCard
          key={account.id}
          style={styles.card}
          testID={`e2e-ppf-${toEvidenceKey(account.nickname)}`}
        >
          <SectionHeader title={account.nickname} />
          <EvidenceText testID={`e2e-ppf-${toEvidenceKey(account.nickname)}-balance`}>
            PPF balance: {formatINR(confirmedBalance)} | synthetic asset {account.legacyAssetId ? "linked" : "none"}
          </EvidenceText>
        </PremiumCard>
      ))}

      {evidence.assets.map(({ asset, holding, key, openingPositions, quote }) => (
        <PremiumCard
          key={asset.id}
          style={styles.card}
          testID={`e2e-asset-${key}`}
        >
          <SectionHeader title={asset.name} />
          <EvidenceText testID={`e2e-asset-${key}-identity`}>
            Identity: {asset.symbol} | {asset.ticker}
          </EvidenceText>
          <EvidenceText testID={`e2e-asset-${key}-classification`}>
            Classification: {asset.assetClass} | {asset.instrumentType ?? "unset"} | {asset.sectorType ?? "unset"}
          </EvidenceText>
          <EvidenceText testID={`e2e-asset-${key}-sector-basis`}>
            Sector basis: {asset.sectorBasis ?? "unset"} | international {asset.international === undefined ? "unset" : String(asset.international)}
          </EvidenceText>
          <EvidenceText testID={`e2e-asset-${key}-market`}>
            Market: {asset.currency} | {asset.exchange ?? "unset"} | {asset.quoteSourceId ?? "unset"}
          </EvidenceText>
          <EvidenceText testID={`e2e-asset-${key}-quote`}>
            Quote: {quote?.source ?? "missing"} | {quote ? formatINR(quote.price) : "missing"}
          </EvidenceText>
          <EvidenceText testID={`e2e-asset-${key}-position-count`}>
            Position count: {openingPositions.length}
          </EvidenceText>
          <EvidenceText testID={`e2e-asset-${key}-values`}>
            Values: invested {holding ? formatINR(holding.totalInvested) : "missing"} | current {holding?.currentValue === null ? "pending" : holding ? formatINR(holding.currentValue) : "missing"} | quantity {holding?.totalUnits ?? 0}
          </EvidenceText>
          {openingPositions.map((position, index) => (
            <View key={position.id}>
            <EvidenceText
              testID={`e2e-asset-${key}-position-${index}`}
            >
              Position {index + 1}: quantity {position.quantity} | average {formatINR(position.averageCostPrice)} | date {position.date ?? "unknown"} | measured {position.measuredAsOf ?? "unset"} | note {position.notes ?? "none"} | conviction {position.conviction ?? "none"}
            </EvidenceText>
            {position.manualValuation ? (
              <EvidenceText testID={`e2e-asset-${key}-position-${index}-valuation`}>
                Position {index + 1} manual price: {formatINR(position.manualValuation.price)}
              </EvidenceText>
            ) : null}
            </View>
          ))}
        </PremiumCard>
      ))}
      <PremiumCard style={styles.card} testID="e2e-fixed-deposits">
        <SectionHeader title="Fixed deposits" />
        <EvidenceText testID="e2e-fixed-deposit-count">
          Fixed deposit count: {evidence.fixedDeposits.length} | value {evidence.fixedDepositValue}
        </EvidenceText>
        {evidence.fixedDeposits.map(({ key, line }) => (
          <EvidenceText key={key} testID={`e2e-fd-${key}`}>{line}</EvidenceText>
        ))}
      </PremiumCard>
    </ScreenContainer>
  );
}

function EvidenceText({
  children,
  testID,
}: {
  children: ReactNode;
  testID: string;
}) {
  return (
    <AppText selectable testID={testID} variant="caption">
      {children}
    </AppText>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    marginBottom: spacing.cardGap,
  },
});
