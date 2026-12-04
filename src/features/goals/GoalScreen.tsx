import { useMemo, useState } from "react";
import { KeyboardAvoidingView, StyleSheet, View } from "react-native";
import type { StoreApi } from "zustand/vanilla";

import {
  AppButton,
  AppText,
  IconButton,
  PremiumCard,
  ScreenContainer,
  ScreenHeader,
} from "@/src/components/common";
import { DatePickerField, FormTextField, MoneyField, SelectionField } from "@/src/components/forms";
import { formatLocalCalendarDate } from "@/src/domain/dates";
import { formatDate } from "@/src/domain/formatters";
import { maxFireWithdrawalRatePct, maxSavingsGoalReturnPct, minFireWithdrawalRatePct } from "@/src/domain/savingsGoals";
import { EpfCheckRow } from "@/src/features/epf/EpfCheckRow";
import { usePortfolioFields } from "@/src/hooks";
import { getPortfolioStore, type PortfolioStoreState } from "@/src/store";
import { spacing, createThemedStyles } from "@/src/theme";
import { createId } from "@/src/utils";

import { buildGoalInput, goalDraftFrom, toggleId, type GoalDraft, type GoalDraftErrors } from "./goalForm";
import { buildSavingsGoalValueSources } from "./goalValueSources";
import { AmountGoalSummary, FireGoalSummary } from "./GoalSummaries";
import { useSavingsGoals } from "./useSavingsGoals";

const scopeOptions = [
  { label: "Whole portfolio", value: "portfolio" },
  { label: "Chosen holdings and accounts", value: "selected" },
] as const;
const kindOptions = [
  { label: "Reach an amount", value: "amount" },
  { label: "Financial independence", value: "fire" },
] as const;
const latestTargetDate = new Date(2100, 11, 31);

/** One savings goal (#767) or FIRE goal (#916): its figures, and the form that creates or edits it. */
export function GoalScreen({ goalId, now = new Date(), onBack, store = getPortfolioStore() }: {
  goalId?: string;
  now?: Date;
  onBack: () => void;
  store?: StoreApi<PortfolioStoreState>;
}) {
  const styles = useStyles();
  const today = formatLocalCalendarDate(now);
  const { goals, maskWealthValues } = useSavingsGoals({ now, store });
  const view = goals.find((item) => item.goal.id === goalId);
  const records = usePortfolioFields(store, [
    "assets", "cashEntries", "epf", "fixedDeposits", "futuresAccounts", "openingPositions", "ppfAccounts", "ppfLedgerEntries",
    "quoteCache", "trades",
  ]);
  const [id] = useState(() => goalId ?? createId("goal"));
  const [draft, setDraft] = useState<GoalDraft>(() => goalDraftFrom(view?.goal));
  const [errors, setErrors] = useState<GoalDraftErrors>({});
  const [message, setMessage] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const choices = useMemo(() => {
    const sources = buildSavingsGoalValueSources(records, now);
    const names = new Map(records.assets.map((asset) => [asset.id, asset.name]));
    const held = [...sources.holdingValuesInr.keys(), ...sources.nonInrAssetIds];
    const removed = draft.assetIds.filter((assetId) => !held.includes(assetId));
    return {
      epf: records.epf.accounts.map((account) => ({ id: account.id, label: account.nickname })),
      // Deposits still held, and any already chosen, so a paid-out one can be unticked.
      fixedDeposits: records.fixedDeposits
        .filter((deposit) => sources.fixedDepositValuesInr.get(deposit.id) !== 0 || draft.fixedDepositIds.includes(deposit.id))
        .map((deposit) => ({
          helper: sources.fixedDepositValuesInr.get(deposit.id) === 0 ? "Paid out, so not counted" : "Fixed deposit",
          id: deposit.id,
          label: deposit.nickname,
        })),
      holdings: [
        ...held.map((assetId) => ({
          helper: sources.nonInrAssetIds.has(assetId) ? "Not in INR, so not counted" : undefined,
          id: assetId,
          label: names.get(assetId) ?? assetId,
        })),
        ...removed.map((assetId) => ({ helper: "No longer held, so not counted", id: assetId, label: names.get(assetId) ?? "Removed holding" })),
      ],
      ppf: records.ppfAccounts.map((account) => ({ id: account.id, label: account.nickname })),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the calendar day (today), not the per-render Date.
  }, [records, draft.assetIds, draft.fixedDepositIds, today]);

  const update = (next: Partial<GoalDraft>) => {
    setDraft((current) => ({ ...current, ...next }));
    setErrors({});
    setMessage("");
  };

  function save() {
    const built = buildGoalInput(draft, { id, savedTargetDate: view?.goal.targetDate, today });
    if (!built.ok) {
      setErrors(built.errors);
      return;
    }
    const result = store.getState().saveSavingsGoal(built.input);
    if (result.status === "rejected") {
      setMessage(result.reason === "limit" ? "You can keep up to 20 goals." : "Check the goal details.");
      return;
    }
    onBack();
  }

  function remove() {
    if (!confirmingDelete) {
      setConfirmingDelete(true);
      return;
    }
    store.getState().deleteSavingsGoal(id);
    onBack();
  }

  const fire = draft.kind === "fire";
  const subtitle = view?.goal.targetDate
    ? `Target ${formatDate(view.goal.targetDate)}`
    : fire ? "Financial independence" : "A target amount by a date";
  return (
    <KeyboardAvoidingView behavior="height" style={styles.flex}>
      <ScreenContainer scroll testID="goal-screen">
        <View style={styles.content}>
          <ScreenHeader
            leading={<IconButton accessibilityLabel="Back" icon="arrow-back" onPress={onBack} />}
            subtitle={subtitle}
            title={view ? view.goal.name : "New goal"}
          />
          {view?.kind === "amount" ? <AmountGoalSummary masked={maskWealthValues} view={view} /> : null}
          {view?.kind === "fire" ? <FireGoalSummary masked={maskWealthValues} view={view} /> : null}

          <PremiumCard section style={styles.form}>
            {view ? null : (
              <SelectionField
                helperText={fire
                  ? "When your investments can pay a yearly amount for good."
                  : "A target amount by a date, such as a house."}
                label="Kind of goal"
                onChange={(kind) => update({ kind })}
                options={kindOptions}
                testIDPrefix="goal-kind"
                value={draft.kind}
              />
            )}
            <FormTextField error={errors.name} label="Goal name" onChangeText={(name) => update({ name })}
              placeholder={fire ? "Financial independence" : "House, retirement"} testID="goal-name" value={draft.name} />
            {fire ? (
              <>
                <MoneyField currency="INR" error={errors.yearlyPayout} label="Yearly payout, in today's rupees"
                  onChangeText={(yearlyPayout) => update({ yearlyPayout })} testID="goal-fire-payout" value={draft.yearlyPayout} />
                <FormTextField error={errors.withdrawalRate} keyboardType="decimal-pad" label="Withdrawal rate (%)"
                  onChangeText={(withdrawalRate) => update({ withdrawalRate })} testID="goal-fire-withdrawal" value={draft.withdrawalRate} />
                <AppText color="secondary" variant="caption">
                  {`The share of the portfolio paid out each year, from ${minFireWithdrawalRatePct}% to ${maxFireWithdrawalRatePct}%.`}
                </AppText>
                <FormTextField error={errors.inflation} keyboardType="decimal-pad" label="Yearly inflation (%)"
                  onChangeText={(inflation) => update({ inflation })} testID="goal-fire-inflation" value={draft.inflation} />
              </>
            ) : (
              <MoneyField currency="INR" error={errors.targetAmount} label="Target amount"
                onChangeText={(targetAmount) => update({ targetAmount })} testID="goal-target-amount" value={draft.targetAmount} />
            )}
            <DatePickerField error={errors.targetDate} label={fire ? "Target date (optional)" : "Target date"} maximumDate={latestTargetDate}
              openAt={new Date(now.getFullYear() + 1, now.getMonth(), now.getDate())} onChange={(targetDate) => update({ targetDate })} testID="goal-target-date" value={draft.targetDate} />
            {fire && draft.targetDate ? (
              <AppButton onPress={() => update({ targetDate: "" })} testID="goal-target-date-clear" title="Remove target date"
                variant="secondary" />
            ) : null}
            <FormTextField error={errors.assumedReturn} keyboardType="decimal-pad" label="Assumed yearly return (%)"
              onChangeText={(assumedReturn) => update({ assumedReturn })} testID="goal-return" value={draft.assumedReturn} />
            <AppText color="secondary" variant="caption">
              {fire
                ? "Your own assumptions. CogVest does not suggest a withdrawal rate, inflation or return."
                : `Your own assumption, from 0% to ${maxSavingsGoalReturnPct}%. CogVest does not suggest one.`}
            </AppText>
          </PremiumCard>

          <PremiumCard section style={styles.form}>
            <SelectionField
              helperText={draft.scopeKind === "portfolio"
                ? "Counts the portfolio value shown on the Dashboard."
                : "Counts only what you tick below."}
              label="Counts toward this goal"
              onChange={(scopeKind) => update({ scopeKind })}
              options={scopeOptions}
              testIDPrefix="goal-scope"
              value={draft.scopeKind}
            />
            {draft.scopeKind === "selected" ? (
              <View testID="goal-scope-items">
                <EpfCheckRow checked={draft.includeCash} label="Cash" onToggle={() => update({ includeCash: !draft.includeCash })}
                  testID="goal-scope-cash" />
                {choices.holdings.map((item) => (
                  <EpfCheckRow checked={draft.assetIds.includes(item.id)} helper={item.helper} key={item.id} label={item.label}
                    onToggle={() => update({ assetIds: toggleId(draft.assetIds, item.id) })} testID={`goal-scope-asset-${item.id}`} />
                ))}
                {choices.ppf.map((item) => (
                  <EpfCheckRow checked={draft.ppfAccountIds.includes(item.id)} helper="PPF" key={item.id} label={item.label}
                    onToggle={() => update({ ppfAccountIds: toggleId(draft.ppfAccountIds, item.id) })} testID={`goal-scope-ppf-${item.id}`} />
                ))}
                {choices.epf.map((item) => (
                  <EpfCheckRow checked={draft.epfAccountIds.includes(item.id)} helper="EPF" key={item.id} label={item.label}
                    onToggle={() => update({ epfAccountIds: toggleId(draft.epfAccountIds, item.id) })} testID={`goal-scope-epf-${item.id}`} />
                ))}
                {choices.fixedDeposits.map((item) => (
                  <EpfCheckRow checked={draft.fixedDepositIds.includes(item.id)} helper={item.helper} key={item.id} label={item.label}
                    onToggle={() => update({ fixedDepositIds: toggleId(draft.fixedDepositIds, item.id) })}
                    testID={`goal-scope-fd-${item.id}`} />
                ))}
                {errors.scope ? <AppText style={styles.error} testID="goal-scope-error" variant="caption">{errors.scope}</AppText> : null}
              </View>
            ) : null}
          </PremiumCard>

          <AppText color="secondary" variant="caption">
            {fire
              ? "Estimates use today's values and your own assumptions. Future amounts include your inflation figure and say " +
                "which year's rupees they are in. They are not a promise or advice. Holdings not in INR are not counted."
              : "Estimates use today's values and your assumed return, in today's rupees with no inflation adjustment. " +
                "They are not a promise or advice. Holdings not in INR are not counted."}
          </AppText>
          {message ? <AppText style={styles.error} testID="goal-message">{message}</AppText> : null}
          <AppButton onPress={save} testID="goal-save" title={view ? "Save changes" : "Save goal"} />
          {view ? (
            <AppButton
              onPress={remove}
              testID="goal-delete"
              title={confirmingDelete ? "Tap again to delete this goal" : "Delete goal"}
              variant="secondary"
            />
          ) : null}
        </View>
      </ScreenContainer>
    </KeyboardAvoidingView>
  );
}

const useStyles = createThemedStyles((colors) => StyleSheet.create({
  content: { gap: spacing.cardGap, paddingTop: spacing.sm },
  error: { color: colors.loss },
  flex: { flex: 1 },
  form: { gap: spacing.sm, paddingVertical: spacing.sm },
}));
