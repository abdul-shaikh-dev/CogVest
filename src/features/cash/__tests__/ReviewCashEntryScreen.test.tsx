import { act, fireEvent, render, waitFor } from "@testing-library/react-native";

import { ReviewCashEntryScreen } from "@/src/features/cash";
import { createMemoryJsonStorage } from "@/src/services/storage";
import { createPortfolioStore, portfolioStorageKey } from "@/src/store";
import type { Asset, CashEntry, Trade } from "@/src/types";

const manualEntry: CashEntry = {
  amount: 1000,
  date: "2026-07-20",
  id: "cash-manual",
  label: "Broker cash",
  notes: "Initial note",
  purpose: "capitalContribution",
  type: "addition",
};

const linkedAsset: Asset = {
  assetClass: "stock",
  currency: "INR",
  id: "asset-hdfc",
  name: "HDFC Bank",
  symbol: "HDFCBANK",
  ticker: "HDFCBANK.NS",
};

const linkedBuy: Trade = {
  assetId: linkedAsset.id,
  date: "2026-07-20",
  id: "trade-buy",
  pricePerUnit: 500,
  quantity: 2,
  totalValue: 1000,
  type: "buy",
};

function createStore(entry: CashEntry = manualEntry) {
  const storage = createMemoryJsonStorage();
  const store = createPortfolioStore({ storage });
  store.getState().addCashEntry(entry);

  return { storage, store };
}

describe("ReviewCashEntryScreen", () => {
  it("protects an EPF Cash counterpart without claiming a missing investment trade", async () => {
    const { store } = createStore();
    store.setState({ cashEntries: [{ ...manualEntry, purpose: "epfTransfer", linkedEpf: { accountId: "epf", eventId: "event" } }] });
    const screen = await render(<ReviewCashEntryScreen entryId={manualEntry.id} onCancel={jest.fn()} onComplete={jest.fn()} store={store} />);
    expect(screen.getByText("Linked EPF movement")).toBeTruthy();
    expect(screen.queryByTestId("save-cash-correction-button")).toBeNull();
    expect(screen.queryByText("Linked transaction unavailable")).toBeNull();
  });
  it("names the fixed deposit that owns a Cash leg and offers no edit (#763)", async () => {
    const { store } = createStore({ ...manualEntry, amount: 5000, date: "2026-07-01" });
    store.getState().saveFixedDeposit({
      id: "fd-1", nickname: "Synthetic FD", institution: "Synthetic Bank", principal: 1000, maturityAmount: 1100,
      startDate: "2026-07-20", maturityDate: "2027-07-20", fundedFromCash: true,
    });
    const screen = await render(<ReviewCashEntryScreen entryId="fd:fd-1:open" onCancel={jest.fn()} onComplete={jest.fn()} store={store} />);
    expect(screen.getByText("Linked fixed deposit")).toBeTruthy();
    expect(screen.getByTestId("linked-cash-fixed-deposit").props.children).toMatch(/fixed deposit Synthetic FD/u);
    expect(screen.queryByTestId("save-cash-correction-button")).toBeNull();
    expect(screen.queryByText("Linked transaction unavailable")).toBeNull();
  });
  it("keeps existing notes visible and saves them when the editor is collapsed", async () => {
    const { store } = createStore();
    const onComplete = jest.fn();
    const screen = await render(
      <ReviewCashEntryScreen entryId={manualEntry.id} onCancel={jest.fn()}
        onComplete={onComplete} store={store} />,
    );

    expect(screen.getByTestId("cash-correction-notes-input")).toHaveProp("value", "Initial note");
    await fireEvent.changeText(screen.getByTestId("cash-correction-notes-input"), "Corrected note");
    await fireEvent.press(screen.getByTestId("cash-correction-note-toggle"));
    expect(screen.queryByTestId("cash-correction-notes-input")).toBeNull();
    expect(screen.getByTestId("cash-correction-note-toggle")).toBeCollapsed();
    await fireEvent.press(screen.getByTestId("save-cash-correction-button"));
    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    expect(store.getState().cashEntries[0].notes).toBe("Corrected note");
  });

  it("keeps a new note through disclosure changes without saving on Cancel", async () => {
    const { store } = createStore({ ...manualEntry, notes: undefined });
    const onCancel = jest.fn();
    const screen = await render(
      <ReviewCashEntryScreen entryId={manualEntry.id} onCancel={onCancel}
        onComplete={jest.fn()} store={store} />,
    );

    expect(screen.queryByTestId("cash-correction-notes-input")).toBeNull();
    await fireEvent.press(screen.getByTestId("cash-correction-note-toggle"));
    await fireEvent.changeText(screen.getByTestId("cash-correction-notes-input"), "Draft note");
    await fireEvent.press(screen.getByTestId("cash-correction-note-toggle"));
    expect(screen.getByText("Show note")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("cash-correction-note-toggle"));
    expect(screen.getByTestId("cash-correction-notes-input")).toHaveProp("value", "Draft note");
    await fireEvent.press(screen.getByText("Cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(store.getState().cashEntries[0].notes).toBeUndefined();
  });

  it("edits a manual entry once after rapid repeated save presses", async () => {
    const { store } = createStore();
    const onComplete = jest.fn();
    const originalCorrection = store.getState().correctManualCashEntry;
    const correctionSpy = jest
      .fn(originalCorrection)
      .mockName("correctManualCashEntry");
    store.setState({ correctManualCashEntry: correctionSpy });
    const { getByTestId } = await render(
      <ReviewCashEntryScreen
        entryId={manualEntry.id}
        now={new Date(2026, 6, 22, 12)}
        onCancel={jest.fn()}
        onComplete={onComplete}
        store={store}
      />,
    );

    await fireEvent.changeText(
      getByTestId("cash-correction-amount-input"),
      "1250",
    );
    await fireEvent.changeText(
      getByTestId("cash-correction-label-input"),
      "Corrected broker cash",
    );
    await fireEvent.press(getByTestId("save-cash-correction-button"));
    await fireEvent.press(getByTestId("save-cash-correction-button"));

    await waitFor(() => {
      expect(onComplete).toHaveBeenCalledTimes(1);
    });
    expect(correctionSpy).toHaveBeenCalledTimes(1);
    expect(store.getState().cashEntries).toEqual([
      expect.objectContaining({
        amount: 1250,
        id: manualEntry.id,
        label: "Corrected broker cash",
      }),
    ]);
  });

  it("changes a deposit into a withdrawal with the correct purpose", async () => {
    const { store } = createStore();
    store.getState().addCashEntry({ ...manualEntry, amount: 5000, date: "2026-07-01", id: "cash-funding" });
    const { getByTestId } = await render(
      <ReviewCashEntryScreen
        entryId={manualEntry.id}
        now={new Date(2026, 6, 22, 12)}
        onCancel={jest.fn()}
        onComplete={jest.fn()}
        store={store}
      />,
    );

    await fireEvent.press(getByTestId("cash-correction-type-withdrawal"));
    await fireEvent.press(getByTestId("save-cash-correction-button"));

    await waitFor(() => {
      expect(store.getState().cashEntries[0]).toMatchObject({
        purpose: "withdrawal",
        type: "withdrawal",
      });
    });
  });

  it("refuses a withdrawal correction that leaves Cash below zero and names the date (#715)", async () => {
    const { store } = createStore();
    const onComplete = jest.fn();
    const { getByTestId, findByText } = await render(
      <ReviewCashEntryScreen
        entryId={manualEntry.id}
        now={new Date(2026, 6, 22, 12)}
        onCancel={jest.fn()}
        onComplete={onComplete}
        store={store}
      />,
    );

    await fireEvent.press(getByTestId("cash-correction-type-withdrawal"));
    await fireEvent.press(getByTestId("save-cash-correction-button"));

    expect(await findByText(/below zero on 20 Jul 2026/)).toBeTruthy();
    expect(onComplete).not.toHaveBeenCalled();
    expect(store.getState().cashEntries[0]).toMatchObject({ type: "addition" });
  });

  it("requires confirmation before deleting a manual entry", async () => {
    const { store } = createStore();
    const onComplete = jest.fn();
    const originalDeletion = store.getState().deleteManualCashEntry;
    const deletionSpy = jest
      .fn(originalDeletion)
      .mockName("deleteManualCashEntry");
    store.setState({ deleteManualCashEntry: deletionSpy });
    const { getByTestId, getByText, queryByText } = await render(
      <ReviewCashEntryScreen
        entryId={manualEntry.id}
        onCancel={jest.fn()}
        onComplete={onComplete}
        store={store}
      />,
    );

    await fireEvent.press(getByTestId("delete-cash-entry-button"));
    expect(getByText("Delete this cash entry?")).toBeTruthy();
    expect(store.getState().cashEntries).toHaveLength(1);

    const confirmDeleteButton = getByTestId(
      "confirm-delete-cash-entry-button",
    );
    await fireEvent.press(confirmDeleteButton);
    await fireEvent.press(confirmDeleteButton);

    await waitFor(() => {
      expect(store.getState().cashEntries).toEqual([]);
      expect(onComplete).toHaveBeenCalledTimes(1);
    });
    expect(deletionSpy).toHaveBeenCalledTimes(1);
    expect(queryByText("Delete this cash entry?")).toBeNull();
  });

  it("explains the metric impact of a migrated uncategorized deposit", async () => {
    const { store } = createStore({
      ...manualEntry,
      purpose: "legacyUncategorized",
    });
    const { getByText } = await render(
      <ReviewCashEntryScreen
        entryId={manualEntry.id}
        onCancel={jest.fn()}
        onComplete={jest.fn()}
        store={store}
      />,
    );

    expect(getByText("Uncategorised")).toBeTruthy();
    expect(getByText(/monthly performance unavailable/)).toBeTruthy();
  });

  it.each([
    { purpose: "purchaseFunding" as const, trade: linkedBuy, typeLabel: "Purchase" },
    { purpose: "saleProceeds" as const, trade: { ...linkedBuy, id: "trade-sale", type: "sell" as const }, typeLabel: "Sale" },
  ])("routes a linked $typeLabel through its owning transaction", async ({ purpose, trade, typeLabel }) => {
    const { store } = createStore({
      ...manualEntry,
      id: `cash-${trade.id}`,
      linkedTradeId: trade.id,
      purpose,
    });
    store.getState().addAsset(linkedAsset);
    store.getState().addTrade(trade);
    const onCancel = jest.fn();
    const onReviewLinkedTrade = jest.fn();
    const { getByTestId, getByText, queryByTestId } = await render(
      <ReviewCashEntryScreen
        entryId={`cash-${trade.id}`}
        onCancel={onCancel}
        onComplete={jest.fn()}
        onReviewLinkedTrade={onReviewLinkedTrade}
        store={store}
      />,
    );

    expect(getByText("Linked investment movement")).toBeTruthy();
    expect(getByTestId("linked-cash-owner-summary")).toHaveTextContent(new RegExp(`HDFC Bank · ${typeLabel} ·`, "u"));
    expect(queryByTestId("save-cash-correction-button")).toBeNull();
    expect(queryByTestId("delete-cash-entry-button")).toBeNull();
    await fireEvent.press(getByTestId("review-linked-cash-transaction"));
    expect(onReviewLinkedTrade).toHaveBeenCalledWith(trade.id);
    await fireEvent.press(getByText("Back to Cash"));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("keeps a stale linked movement read-only and explains recovery", async () => {
    const { store } = createStore({
      ...manualEntry,
      id: "cash-missing-trade",
      linkedTradeId: "trade-missing",
      purpose: "purchaseFunding",
    });
    const screen = await render(
      <ReviewCashEntryScreen
        entryId="cash-missing-trade"
        onCancel={jest.fn()}
        onComplete={jest.fn()}
        onReviewLinkedTrade={jest.fn()}
        store={store}
      />,
    );

    expect(screen.getByText("Linked transaction unavailable")).toBeTruthy();
    expect(screen.getByTestId("linked-cash-owner-missing")).toHaveTextContent(/The linked transaction is missing/u);
    expect(screen.getByText(/Restore a backup or reimport the complete source history/u)).toBeTruthy();
    expect(screen.queryByTestId("review-linked-cash-transaction")).toBeNull();
    expect(screen.queryByTestId("save-cash-correction-button")).toBeNull();
  });

  it("routes linked Futures Cash to its owning wallet without editing one side", async () => {
    const { store } = createStore();
    store.getState().saveFuturesAccount({ id: "futures", settlementAsset: "USDT", marginMode: "cross", positionMode: "one-way", openingAt: "2026-07-19T00:00:00Z", openingWalletUsdt: "0", events: [] });
    store.getState().saveFuturesCashTransfer({ accountId: "futures", cashEntryId: "cash-futures", eventId: "wallet-futures", at: "2026-07-20T12:00:00Z", amountUsdt: "10", cashAmountInr: 900, conversionFeeInr: "0", inrPerUsdt: "90", rateObservedAt: "2026-07-20T12:00:00Z", rateSource: "Receipt" });
    const onReviewLinkedFutures = jest.fn();
    const screen = await render(<ReviewCashEntryScreen entryId="cash-futures" onCancel={jest.fn()} onComplete={jest.fn()} onReviewLinkedFutures={onReviewLinkedFutures} store={store} />);
    expect(screen.queryByTestId("save-cash-correction-button")).toBeNull();
    expect(screen.queryByTestId("delete-cash-entry-button")).toBeNull();
    await fireEvent.press(screen.getByTestId("review-linked-cash-futures"));
    expect(onReviewLinkedFutures).toHaveBeenCalledTimes(1);
  });

  it("does not reveal linked transaction values while wealth masking is active", async () => {
    const { store } = createStore({
      ...manualEntry,
      id: "cash-trade-buy",
      linkedTradeId: linkedBuy.id,
      purpose: "purchaseFunding",
    });
    store.getState().addAsset(linkedAsset);
    store.getState().addTrade(linkedBuy);
    store.getState().updatePreferences({ maskWealthValues: true });
    const screen = await render(
      <ReviewCashEntryScreen
        entryId="cash-trade-buy"
        onCancel={jest.fn()}
        onComplete={jest.fn()}
        onReviewLinkedTrade={jest.fn()}
        store={store}
      />,
    );

    expect(screen.getByTestId("review-linked-cash-transaction")).toBeTruthy();
    expect(screen.queryByText(/₹|1,000|500\.00/u)).toBeNull();
  });

  it("requires reveal for a saved amount and resets when masking returns", async () => {
    const { store } = createStore();
    await act(() => store.getState().updatePreferences({ maskWealthValues: true }));
    const screen = await render(
      <ReviewCashEntryScreen
        entryId={manualEntry.id}
        onCancel={jest.fn()}
        onComplete={jest.fn()}
        store={store}
      />,
    );

    expect(screen.getByText("Reveal to review")).toBeTruthy();
    expect(screen.queryByTestId("cash-correction-amount-input")).toBeNull();
    expect(screen.queryByText("1000")).toBeNull();

    await fireEvent.press(screen.getByTestId("reveal-cash-entry-button"));
    expect(screen.getByTestId("cash-correction-amount-input")).toHaveProp(
      "value",
      "1000",
    );

    await act(() => store.getState().updatePreferences({ maskWealthValues: false }));
    await act(() => store.getState().updatePreferences({ maskWealthValues: true }));

    await waitFor(() => {
      expect(screen.getByText("Reveal to review")).toBeTruthy();
      expect(screen.queryByTestId("cash-correction-amount-input")).toBeNull();
    });
  });

  it("handles a stale entry ID safely", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const { getByText } = await render(
      <ReviewCashEntryScreen
        entryId="cash-missing"
        onCancel={jest.fn()}
        onComplete={jest.fn()}
        store={store}
      />,
    );

    expect(getByText("Cash entry unavailable")).toBeTruthy();
    expect(getByText("Back to Cash")).toBeTruthy();
  });

  it("retains the form and original entry after persistence failure", async () => {
    const { storage, store } = createStore();
    const originalSetItem = storage.setItem;
    storage.setItem = (key, value) => {
      if (key === portfolioStorageKey) {
        throw new Error("simulated cash correction failure");
      }

      originalSetItem(key, value);
    };
    const { getByTestId, getByText } = await render(
      <ReviewCashEntryScreen
        entryId={manualEntry.id}
        onCancel={jest.fn()}
        onComplete={jest.fn()}
        store={store}
      />,
    );

    await fireEvent.changeText(
      getByTestId("cash-correction-amount-input"),
      "2250",
    );
    await fireEvent.press(getByTestId("save-cash-correction-button"));

    await waitFor(() => {
      expect(
        getByText(
          "This cash entry could not be saved safely. Review it and try again.",
        ),
      ).toBeTruthy();
    });
    expect(store.getState().cashEntries).toEqual([manualEntry]);
    expect(getByTestId("cash-correction-amount-input")).toHaveProp(
      "value",
      "2250",
    );
  });
});
