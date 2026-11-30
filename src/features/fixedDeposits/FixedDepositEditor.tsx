import { useRef, useState } from "react";
import { KeyboardAvoidingView, type ScrollViewInstance, View } from "react-native";
import type { StoreApi } from "zustand/vanilla";

import {
  AppButton,
  AppText,
  IconButton,
  PremiumCard,
  ScreenContainer,
  ScreenHeader,
  SectionHeader,
} from "@/src/components/common";
import { DatePickerField, FormTextField, MoneyField, SelectionField } from "@/src/components/forms";
import { calendarDateToLocalDate, formatLocalCalendarDate } from "@/src/domain/dates";
import { useBackHandler } from "@/src/hooks";
import type { PortfolioStoreState } from "@/src/store";

import {
  buildFixedDepositInput,
  closureOptions,
  yesNoOptions,
  type FixedDepositDraft,
  type FixedDepositFormErrors,
  type FixedDepositFormField,
} from "./fixedDepositForm";
import { useStyles } from "./fixedDepositStyles";
import { fixedDepositFailure } from "./fixedDepositView";

/** A date `years` after the chosen start date, or after today before one is chosen. */
function yearsAfter(value: string, years: number) {
  const base = (value ? calendarDateToLocalDate(value) : null) ?? new Date();
  return new Date(base.getFullYear() + years, base.getMonth(), base.getDate());
}

/** Add or edit a fixed deposit, including recording its payout (#763). */
export function FixedDepositForm({ depositId, initial, isNew, now, onCancel, onSaved, store, title }: {
  depositId: string;
  initial: FixedDepositDraft;
  isNew: boolean;
  now: Date;
  onCancel: () => void;
  onSaved: (depositId: string) => void;
  store: StoreApi<PortfolioStoreState>;
  title: string;
}) {
  const styles = useStyles();
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState<FixedDepositFormErrors>({});
  const [message, setMessage] = useState("");
  const [confirmExit, setConfirmExit] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const isDirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const today = formatLocalCalendarDate(now);

  function requestBack() {
    if (confirmExit) { setConfirmExit(false); return; }
    if (isDirty) { setConfirmExit(true); return; }
    onCancel();
  }
  useBackHandler(requestBack);

  function update<Key extends keyof FixedDepositDraft>(key: Key, value: FixedDepositDraft[Key]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      if (!(key in current)) return current;
      const next = { ...current };
      delete next[key as FixedDepositFormField];
      return next;
    });
  }

  function save() {
    setMessage("");
    const built = buildFixedDepositInput(draft, { id: depositId, today });
    if (!built.ok) {
      setErrors(built.errors);
      setMessage("Check the highlighted fields.");
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      return;
    }
    const result = store.getState().saveFixedDeposit(built.input);
    if (result.status === "applied") {
      onSaved(result.deposit.id);
      return;
    }
    const failure = fixedDepositFailure(result);
    setErrors(failure.errors);
    setMessage(failure.message);
  }

  if (confirmExit) {
    return (
      <ScreenContainer scroll testID="fixed-deposit-exit-confirmation">
        <View style={styles.content}>
          <ScreenHeader title="Discard changes?" subtitle="Your unsaved edits will be lost" />
          <View style={styles.actions}>
            <AppButton onPress={() => setConfirmExit(false)} testID="keep-editing-fixed-deposit" title="Keep editing" />
            <AppButton onPress={onCancel} testID="discard-fixed-deposit" title="Discard changes" variant="destructive" />
          </View>
        </View>
      </ScreenContainer>
    );
  }

  const closed = draft.closure !== "open";
  return (
    <KeyboardAvoidingView behavior="height" style={styles.flex}>
      <ScreenContainer scroll scrollRef={scrollRef} testID="fixed-deposit-form-screen">
        <View style={styles.content}>
          <ScreenHeader
            leading={<IconButton accessibilityLabel="Back" icon="arrow-back" onPress={requestBack} />}
            subtitle="Copy the amounts and dates from the bank receipt"
            title={title}
          />
          {message ? (
            <AppText accessibilityLiveRegion="polite" selectable style={styles.error} testID="fixed-deposit-save-error">
              {message}
            </AppText>
          ) : null}
          <PremiumCard section style={styles.formSection}>
            <SectionHeader title="Deposit" />
            <FormTextField
              error={errors.nickname}
              label="Name"
              onChangeText={(value) => update("nickname", value)}
              placeholder="Emergency FD"
              testID="fd-nickname-input"
              value={draft.nickname}
            />
            <FormTextField
              error={errors.institution}
              label="Bank"
              onChangeText={(value) => update("institution", value)}
              testID="fd-institution-input"
              value={draft.institution}
            />
            <MoneyField
              currency="INR"
              error={errors.principal}
              label="Amount deposited"
              onChangeText={(value) => update("principal", value)}
              testID="fd-principal-input"
              value={draft.principal}
            />
            <MoneyField
              currency="INR"
              error={errors.maturityAmount}
              label="Maturity amount on the receipt"
              onChangeText={(value) => update("maturityAmount", value)}
              testID="fd-maturity-amount-input"
              value={draft.maturityAmount}
            />
            <DatePickerField
              error={errors.startDate}
              label="Start date"
              maximumDate={now}
              onChange={(value) => update("startDate", value)}
              testID="fd-start-date"
              value={draft.startDate}
            />
            <DatePickerField
              error={errors.maturityDate}
              label="Maturity date"
              maximumDate={yearsAfter(draft.startDate, 20)}
              onChange={(value) => update("maturityDate", value)}
              openAt={yearsAfter(draft.startDate, 1)}
              testID="fd-maturity-date"
              value={draft.maturityDate}
            />
            <FormTextField
              error={errors.ratePercent}
              keyboardType="decimal-pad"
              label="Interest rate % (optional, shown only)"
              onChangeText={(value) => update("ratePercent", value)}
              testID="fd-rate-input"
              value={draft.ratePercent}
            />
            <SelectionField
              helperText="Yes takes the amount out of Cash on the start date. Choose No for an FD booked before you used CogVest."
              label="Paid from Cash"
              onChange={(value) => update("fundedFromCash", value)}
              options={yesNoOptions}
              testIDPrefix="fd-funded-from-cash"
              value={draft.fundedFromCash}
            />
            <FormTextField
              error={errors.notes}
              label="Notes (optional)"
              multiline
              onChangeText={(value) => update("notes", value)}
              testID="fd-notes-input"
              value={draft.notes}
            />
          </PremiumCard>
          {!isNew ? (
            <PremiumCard section style={styles.formSection}>
              <SectionHeader title="Payout" />
              <SelectionField
                label="Status"
                onChange={(value) => update("closure", value)}
                options={closureOptions}
                testIDPrefix="fd-closure"
                value={draft.closure}
              />
              {closed ? (
                <>
                  <DatePickerField
                    error={errors.closureDate}
                    label="Date received"
                    maximumDate={now}
                    onChange={(value) => update("closureDate", value)}
                    testID="fd-closure-date"
                    value={draft.closureDate}
                  />
                  <MoneyField
                    currency="INR"
                    error={errors.amountReceived}
                    label="Amount received"
                    onChangeText={(value) => update("amountReceived", value)}
                    testID="fd-amount-received-input"
                    value={draft.amountReceived}
                  />
                  <SelectionField
                    label="Paid into Cash"
                    onChange={(value) => update("toCash", value)}
                    options={yesNoOptions}
                    testIDPrefix="fd-to-cash"
                    value={draft.toCash}
                  />
                </>
              ) : null}
            </PremiumCard>
          ) : null}
          <View style={styles.actions}>
            <AppButton onPress={save} testID="save-fixed-deposit" title={isNew ? "Add fixed deposit" : "Save changes"} />
            <AppButton onPress={requestBack} testID="cancel-fixed-deposit" title="Cancel" variant="secondary" />
          </View>
        </View>
      </ScreenContainer>
    </KeyboardAvoidingView>
  );
}
