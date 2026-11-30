import { useState } from "react";
import { View } from "react-native";
import type { StoreApi } from "zustand/vanilla";

import {
  AppButton,
  AppText,
  EmptyState,
  IconButton,
  MaskedValue,
  PremiumCard,
  ScreenContainer,
  ScreenHeader,
  SectionHeader,
} from "@/src/components/common";
import { formatLocalCalendarDate } from "@/src/domain/dates";
import { formatDate, formatINR } from "@/src/domain/formatters";
import { usePortfolioFields } from "@/src/hooks";
import { getPortfolioStore, type PortfolioStoreState } from "@/src/store";
import type { FixedDeposit } from "@/src/types";
import { createId } from "@/src/utils";

import { FixedDepositForm } from "./FixedDepositEditor";
import { closingDraft, draftFromFixedDeposit, emptyFixedDepositDraft } from "./fixedDepositForm";
import { useStyles } from "./fixedDepositStyles";
import { fixedDepositFailure, fixedDepositRowView } from "./fixedDepositView";

type Mode = "view" | "edit" | "close";

/** One fixed deposit (#763): its value and receipt, or the form to add, edit or close it. */
export function FixedDepositScreen({
  depositId,
  now = new Date(),
  onBack,
  onSaved,
  store = getPortfolioStore(),
}: {
  depositId?: string;
  now?: Date;
  onBack: () => void;
  onSaved: (depositId: string) => void;
  store?: StoreApi<PortfolioStoreState>;
}) {
  const { fixedDeposits, preferences } = usePortfolioFields(store, ["fixedDeposits", "preferences"]);
  const [newId] = useState(() => createId("fd"));
  const [mode, setMode] = useState<Mode>("view");
  const deposit = depositId ? fixedDeposits.find((item) => item.id === depositId) : undefined;
  const today = formatLocalCalendarDate(now);

  if (!depositId) {
    return (
      <FixedDepositForm depositId={newId} initial={emptyFixedDepositDraft()} isNew now={now}
        onCancel={onBack} onSaved={onSaved} store={store} title="Add fixed deposit" />
    );
  }
  if (!deposit) {
    return (
      <ScreenContainer testID="fixed-deposit-screen">
        <EmptyState actionLabel="Back to Holdings" message="It may have already been removed on another screen."
          onAction={onBack} title="Fixed deposit unavailable" />
      </ScreenContainer>
    );
  }
  if (mode !== "view") {
    const draft = draftFromFixedDeposit(deposit);
    return (
      <FixedDepositForm
        depositId={deposit.id}
        initial={mode === "close" ? closingDraft(draft, today) : draft}
        isNew={false}
        key={mode}
        now={now}
        onCancel={() => setMode("view")}
        onSaved={() => setMode("view")}
        store={store}
        title={mode === "close" ? "Record payout" : "Edit fixed deposit"}
      />
    );
  }
  return (
    <FixedDepositDetails deposit={deposit} masked={preferences.maskWealthValues} onBack={onBack}
      onClose={() => setMode("close")} onEdit={() => setMode("edit")} store={store} today={today} />
  );
}

function FixedDepositDetails({ deposit, masked, onBack, onClose, onEdit, store, today }: {
  deposit: FixedDeposit;
  masked: boolean;
  onBack: () => void;
  onClose: () => void;
  onEdit: () => void;
  store: StoreApi<PortfolioStoreState>;
  today: string;
}) {
  const styles = useStyles();
  const view = fixedDepositRowView(deposit, today);
  const closure = deposit.closure;
  return (
    <ScreenContainer scroll testID="fixed-deposit-screen">
      <View style={styles.content}>
        <ScreenHeader
          leading={<IconButton accessibilityLabel="Back" icon="arrow-back" onPress={onBack} />}
          subtitle={deposit.institution}
          title={deposit.nickname}
        />
        <PremiumCard style={styles.valueCard} testID="fixed-deposit-value-card">
          <AppText color="secondary" variant="caption">{closure ? "Amount received" : "Value today"}</AppText>
          {view.amount === null ? (
            <AppText variant="title" weight="bold">Not started</AppText>
          ) : (
            <MaskedValue exactValue={formatINR(view.amount)} masked={masked} testID="fixed-deposit-value"
              value={formatINR(view.amount)} variant="title" weight="bold" />
          )}
          <AppText color="secondary" testID="fixed-deposit-status" variant="caption">{view.status}</AppText>
          {!closure ? (
            <AppText color="secondary" variant="caption">
              Grows at a steady rate from the amount deposited to the maturity amount on the receipt.
            </AppText>
          ) : null}
        </PremiumCard>
        <PremiumCard section>
          <SectionHeader title="Receipt" />
          <Detail label="Amount deposited" masked={masked} money={deposit.principal} />
          <Detail label="Maturity amount" masked={masked} money={deposit.maturityAmount} />
          <Detail label="Start date" value={formatDate(deposit.startDate)} />
          <Detail label="Maturity date" value={formatDate(deposit.maturityDate)} />
          {deposit.ratePercent !== undefined ? <Detail label="Interest rate" value={`${deposit.ratePercent}%`} /> : null}
          <Detail label="Paid from Cash" value={deposit.fundedFromCash ? "Yes" : "No"} />
          {closure ? (
            <>
              <Detail label={closure.kind === "early" ? "Closed early on" : "Paid out on"} value={formatDate(closure.date)} />
              <Detail label="Paid into Cash" value={closure.toCash ? "Yes" : "No"} />
            </>
          ) : null}
          {deposit.notes ? <AppText color="secondary" selectable variant="caption">{deposit.notes}</AppText> : null}
        </PremiumCard>
        <View style={styles.actions}>
          {!closure ? (
            <AppButton onPress={onClose} testID="record-fd-payout" title="Record payout"
              variant={view.needsClosure ? "primary" : "secondary"} />
          ) : null}
          <AppButton onPress={onEdit} testID="edit-fixed-deposit" title="Edit details" variant="secondary" />
          <DeleteFixedDeposit deposit={deposit} onDeleted={onBack} store={store} />
        </View>
      </View>
    </ScreenContainer>
  );
}

function Detail({ label, masked = false, money, value }: { label: string; masked?: boolean; money?: number; value?: string }) {
  const styles = useStyles();
  return (
    <View style={styles.detailRow}>
      <AppText color="secondary">{label}</AppText>
      {money === undefined ? (
        <AppText style={styles.detailValue} weight="medium">{value}</AppText>
      ) : (
        <MaskedValue exactValue={formatINR(money)} masked={masked} style={styles.detailValue}
          value={formatINR(money)} weight="medium" />
      )}
    </View>
  );
}

function DeleteFixedDeposit({ deposit, onDeleted, store }: {
  deposit: FixedDeposit;
  onDeleted: () => void;
  store: StoreApi<PortfolioStoreState>;
}) {
  const styles = useStyles();
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState("");
  if (!confirming) {
    return <AppButton onPress={() => setConfirming(true)} testID="delete-fixed-deposit" title="Delete fixed deposit" variant="ghost" />;
  }
  const linked = deposit.fundedFromCash || deposit.closure?.toCash;
  return (
    <PremiumCard testID="delete-fixed-deposit-confirmation">
      <AppText weight="bold">Delete this fixed deposit?</AppText>
      <AppText color="secondary" variant="caption">
        {linked
          ? "Its Cash entries are removed with it, so your Cash balance changes."
          : "It is removed from your portfolio."}
      </AppText>
      {message ? <AppText selectable style={styles.error} testID="delete-fixed-deposit-error">{message}</AppText> : null}
      <View style={styles.actions}>
        <AppButton
          onPress={() => {
            const result = store.getState().deleteFixedDeposit(deposit.id);
            if (result.status === "applied") onDeleted();
            else setMessage(fixedDepositFailure(result).message);
          }}
          testID="confirm-delete-fixed-deposit"
          title="Delete"
          variant="destructive"
        />
        <AppButton onPress={() => setConfirming(false)} testID="keep-fixed-deposit" title="Keep it" variant="secondary" />
      </View>
    </PremiumCard>
  );
}
