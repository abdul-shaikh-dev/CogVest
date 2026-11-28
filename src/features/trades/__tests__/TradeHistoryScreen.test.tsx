import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { BackHandler, Modal, StyleSheet } from "react-native";

import { TradeHistoryScreen } from "@/src/features/trades";
import { createMemoryJsonStorage } from "@/src/services/storage";
import { createPortfolioStore } from "@/src/store";
import type { Asset, Trade } from "@/src/types";
import { getByComponentType } from "@/src/testing/componentQueries";
import { colors } from "@/src/theme";

const asset: Asset = {
  assetClass: "stock",
  currency: "INR",
  id: "asset-hdfc",
  name: "HDFC Bank",
  symbol: "HDFCBANK",
  ticker: "HDFCBANK.NS",
};

const trade: Trade = {
  assetId: asset.id,
  date: "2026-04-10",
  id: "trade-hdfc",
  pricePerUnit: 100,
  quantity: 2,
  totalValue: 200,
  type: "buy",
};

describe("TradeHistoryScreen", () => {
  it("leaves selection mode on Android Back instead of leaving the screen (#670)", async () => {
    const listeners: (() => boolean | null | undefined)[] = [];
    const backSpy = jest.spyOn(BackHandler, "addEventListener").mockImplementation((_event, handler) => {
      const listener = () => handler({ type: "hardwareBackPress", timeStamp: 0 } as never);
      listeners.push(listener);
      return { remove: () => { listeners.splice(listeners.indexOf(listener), 1); } };
    });
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addAsset(asset);
    store.getState().addCashEntry({ amount: 1000, date: "2026-04-01", id: "cash", label: "Cash", purpose: "capitalContribution", type: "addition" });
    store.getState().recordFundedBuy({ cashLabel: "Purchase", trade });
    const onBack = jest.fn();
    const screen = await render(<TradeHistoryScreen assetId={asset.id} onBack={onBack} onReviewTrade={jest.fn()} store={store} />);
    expect(listeners).toHaveLength(0);
    await fireEvent.press(screen.getByTestId("start-transaction-selection"));
    expect(listeners).toHaveLength(1);
    let handled: boolean | null | undefined;
    await act(async () => { handled = listeners[listeners.length - 1](); });
    expect(handled).toBe(true);
    expect(onBack).not.toHaveBeenCalled();
    expect(screen.getByTestId("start-transaction-selection")).toBeTruthy();
    expect(listeners).toHaveLength(0);
    backSpy.mockRestore();
  });

  it("keeps select-all scoped to this holding and retains other holdings and cash", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addAsset(asset);
    store.getState().addAsset({ ...asset, id: "other", name: "Other holding", symbol: "OTHER", ticker: "OTHER.NS" });
    store.getState().addCashEntry({ amount: 1000, date: "2026-04-01", id: "cash", label: "Cash", purpose: "capitalContribution", type: "addition" });
    store.getState().recordFundedBuy({ cashLabel: "Purchase", trade });
    const other = { ...trade, id: "other-trade", assetId: "other" };
    store.getState().recordFundedBuy({ cashLabel: "Other purchase", trade: other });
    const screen = await render(<TradeHistoryScreen assetId={asset.id} onBack={jest.fn()} onReviewTrade={jest.fn()} store={store} />);
    await fireEvent.press(screen.getByTestId("start-transaction-selection"));
    await fireEvent.press(screen.getByTestId("select-all-transactions"));
    expect(screen.getByText("Select all 1 shown")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("clear-transaction-selection"));
    expect(screen.getByTestId("review-selected-transaction-deletion")).toBeDisabled();
    await fireEvent.press(screen.getByTestId("select-all-transactions"));
    await fireEvent.press(screen.getByTestId("review-selected-transaction-deletion"));
    await fireEvent.press(screen.getByText("Keep transactions"));
    expect(store.getState().trades).toHaveLength(2);
    expect(store.getState().cashEntries).toHaveLength(3);
    await fireEvent.press(screen.getByTestId("review-selected-transaction-deletion"));
    await fireEvent.press(screen.getByTestId("confirm-delete-selected-transactions"));
    await waitFor(() => expect(store.getState().trades).toEqual([other]));
    expect(store.getState().cashEntries).toHaveLength(2);
    expect(store.getState().cashEntries).toContainEqual(expect.objectContaining({ linkedTradeId: other.id, amount: 200 }));
  });

  it("keeps long mixed histories selectable without treating transfers as cash", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addAsset({ ...asset, name: "A long mutual fund name with Direct Growth and Non Demat details" });
    store.setState({ trades: Array.from({ length: 60 }, (_, index) => index % 2 === 0
      ? { ...trade, id: `trade-${index}` }
      : { assetId: asset.id, id: `trade-${index}`, type: "transferOut" as const, quantity: 1, date: "2026-04-10" }) });
    const screen = await render(<TradeHistoryScreen assetId="" onBack={jest.fn()} onReviewTrade={jest.fn()} store={store} />);
    expect(screen.getByTestId("transaction-value-trade-1")).toHaveTextContent("1 units");
    await fireEvent.press(screen.getByTestId("start-transaction-selection"));
    await fireEvent.press(screen.getByTestId("select-all-transactions"));
    expect(screen.getByTestId("transaction-selection-count")).toHaveTextContent("60 selected");
    expect(screen.getByTestId("review-trade-trade-0")).toHaveProp("accessibilityState", { checked: true });
    // The list is virtualised: rows far below the screen are not mounted yet (#664).
    expect(screen.queryByTestId("review-trade-trade-59")).toBeNull();
    await fireEvent.press(screen.getByTestId("review-selected-transaction-deletion"));
    expect(screen.getByText("All 60 transactions shown on this screen are selected.")).toBeTruthy();
    expect(store.getState().trades).toHaveLength(60);
  });

  it("shows realized gain separately from net proceeds even after a full exit", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addAsset(asset);
    store.getState().addTrade(trade);
    store.getState().addTrade({ ...trade, id: "sale", date: "2026-04-11", type: "sell", pricePerUnit: 150, fees: 5, totalValue: 295 });
    const screen = await render(<TradeHistoryScreen assetId="" onBack={jest.fn()} onReviewTrade={jest.fn()} store={store} />);
    expect(screen.getByText("Net ₹295.00")).toBeTruthy();
    expect(screen.getByText(/Realised gain +\+₹95.00 · after fees/)).toBeTruthy();
    await act(() => store.getState().updatePreferences({ maskWealthValues: true }));
    await screen.rerender(<TradeHistoryScreen assetId="" onBack={jest.fn()} onReviewTrade={jest.fn()} store={store} />);
    expect(screen.queryByText(/₹95.00/)).toBeNull();
    expect(screen.queryByText(/₹295.00/)).toBeNull();
  });

  it("lists the holding transaction with a review action", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const onReviewTrade = jest.fn();
    store.getState().addAsset(asset);
    store.getState().addTrade(trade);
    const { getByTestId, getByText } = await render(
      <TradeHistoryScreen
        assetId={asset.id}
        onBack={jest.fn()}
        onReviewTrade={onReviewTrade}
        store={store}
      />,
    );

    expect(getByText("1 record")).toBeTruthy();
    expect(getByText("Purchase")).toBeTruthy();
    await fireEvent.press(getByTestId(`review-trade-${trade.id}`));
    expect(onReviewTrade).toHaveBeenCalledWith(trade.id);
  });

  it("shows a safe state for a missing holding", async () => {
    const { getByText } = await render(
      <TradeHistoryScreen
        assetId="missing"
        onBack={jest.fn()}
        onReviewTrade={jest.fn()}
        store={createPortfolioStore({ storage: createMemoryJsonStorage() })}
      />,
    );

    expect(getByText("Holding unavailable")).toBeTruthy();
  });

  it("does not expose transaction values while wealth masking is active", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addAsset(asset);
    store.getState().addTrade(trade);
    store.getState().updatePreferences({ maskWealthValues: true });
    const { getByText, queryByText } = await render(
      <TradeHistoryScreen
        assetId={asset.id}
        onBack={jest.fn()}
        onReviewTrade={jest.fn()}
        store={store}
      />,
    );

    expect(getByText(/values masked/)).toBeTruthy();
    expect(queryByText("₹200.00")).toBeNull();
    expect(queryByText(/2 units at/)).toBeNull();
  });

  it("lists transactions across closed and active holdings", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addAsset(asset);
    store.getState().addTrade(trade);
    const { getByText } = await render(
      <TradeHistoryScreen
        assetId=""
        onBack={jest.fn()}
        onReviewTrade={jest.fn()}
        store={store}
      />,
    );

    expect(getByText("1 record")).toBeTruthy();
    expect(getByText("HDFC Bank")).toBeTruthy();
    expect(getByText(/Purchase ·/)).toBeTruthy();
  });

  it("renders imported transfers without inventing a price or total", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const transfer: Trade = {
      acquisitionCostPerUnit: 150,
      assetId: asset.id,
      date: "2026-04-11",
      id: "transfer-in-hdfc",
      quantity: 3,
      type: "transferIn",
    };
    store.getState().addAsset(asset);
    store.getState().addTrade(transfer);
    const { getByText, queryByText } = await render(
      <TradeHistoryScreen
        assetId={asset.id}
        onBack={jest.fn()}
        onReviewTrade={jest.fn()}
        store={store}
      />,
    );

    expect(getByText("Transfer in")).toBeTruthy();
    expect(getByText("Acquisition basis ₹150.00 per unit")).toBeTruthy();
    expect(getByText("3 units")).toBeTruthy();
    expect(queryByText("₹450.00")).toBeNull();
  });

  it("selects, previews, cancels, and confirms a scoped bulk deletion", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const onBack = jest.fn();
    store.getState().addAsset(asset);
    store.getState().addCashEntry({ amount: 1000, date: "2026-04-01", id: "cash", label: "Cash", purpose: "capitalContribution", type: "addition" });
    store.getState().recordFundedBuy({ cashLabel: "Purchase", trade });
    const screen = await render(<TradeHistoryScreen assetId={asset.id} onBack={onBack} onReviewTrade={jest.fn()} store={store} />);

    await fireEvent.press(screen.getByTestId("start-transaction-selection"));
    expect(screen.getByText("0 selected")).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`review-trade-${trade.id}`));
    expect(screen.getByTestId(`review-trade-${trade.id}`).props.accessibilityState).toEqual({ checked: true });
    await fireEvent.press(screen.getByTestId("review-selected-transaction-deletion"));
    expect(screen.getByText("The transaction shown on this screen is selected.")).toBeTruthy();
    expect(screen.getByText(/1 linked cash movement will be removed/u)).toBeTruthy();

    await act(() => getByComponentType(screen, Modal).props.onRequestClose());
    expect(store.getState().trades).toHaveLength(1);
    await fireEvent.press(screen.getByTestId("review-selected-transaction-deletion"));
    await fireEvent.press(screen.getByTestId("confirm-delete-selected-transactions"));
    await waitFor(() => expect(store.getState().trades).toEqual([]));
    expect(store.getState().cashEntries).toEqual([expect.objectContaining({ id: "cash" })]);
    expect(screen.getByText(/1 transaction removed/u)).toBeTruthy();
    expect(StyleSheet.flatten(screen.getByTestId("transaction-deletion-message").props.style).color).toBe(colors.text.secondary);
    expect(onBack).not.toHaveBeenCalled();
  });

  it("shows a failed deletion in the error style, though its text says \"removed\" (#667)", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addAsset(asset);
    store.getState().addTrade(trade);
    store.setState({ deleteTrades: () => { throw new Error("storage full"); } });
    const screen = await render(<TradeHistoryScreen assetId={asset.id} onBack={jest.fn()} onReviewTrade={jest.fn()} store={store} />);

    await fireEvent.press(screen.getByTestId("start-transaction-selection"));
    await fireEvent.press(screen.getByTestId(`review-trade-${trade.id}`));
    await fireEvent.press(screen.getByTestId("review-selected-transaction-deletion"));
    await fireEvent.press(screen.getByTestId("confirm-delete-selected-transactions"));

    const failure = "The selected transactions could not be removed safely. Nothing was changed.";
    const message = await screen.findByTestId("transaction-deletion-message");
    expect(message.props.children).toBe(failure);
    expect(StyleSheet.flatten(message.props.style).color).toBe(colors.loss);
    expect(screen.getByTestId("transaction-deletion-modal-error").props.children).toBe(failure);
    expect(store.getState().trades).toHaveLength(1);
  });

  it("clears selection without navigating and labels select-all scope", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const onBack = jest.fn();
    store.getState().addAsset(asset);
    store.getState().addTrade(trade);
    store.getState().addTrade({ ...trade, date: "2026-05-10", id: "second" });
    const screen = await render(<TradeHistoryScreen assetId={asset.id} onBack={onBack} onReviewTrade={jest.fn()} store={store} />);

    await fireEvent.press(screen.getByTestId("start-transaction-selection"));
    await fireEvent.press(screen.getByTestId("select-all-transactions"));
    expect(screen.getByText("2 selected")).toBeTruthy();
    await fireEvent.press(screen.getByText("Cancel selection"));
    expect(screen.getByText("2 records")).toBeTruthy();
    expect(onBack).not.toHaveBeenCalled();
    expect(store.getState().trades).toHaveLength(2);
  });

  it("announces distinct same-date transactions with identity, detail, and selection state", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const secondAsset: Asset = {
      ...asset,
      id: "asset-reliance",
      name: "Reliance Industries",
      symbol: "RELIANCE",
      ticker: "RELIANCE.NS",
    };
    const sameDateTrade: Trade = {
      ...trade,
      assetId: secondAsset.id,
      id: "trade-reliance",
      pricePerUnit: 2500,
      quantity: 3,
      totalValue: 7500,
    };
    store.getState().addAsset(asset);
    store.getState().addAsset(secondAsset);
    store.getState().addTrade(trade);
    store.getState().addTrade(sameDateTrade);
    const screen = await render(<TradeHistoryScreen assetId="" onBack={jest.fn()} onReviewTrade={jest.fn()} store={store} />);

    await fireEvent.press(screen.getByTestId("start-transaction-selection"));
    expect(screen.getByTestId("transaction-selection-count").props.accessibilityLiveRegion).toBe("polite");
    expect(screen.getByTestId(`review-trade-${trade.id}`).props.accessibilityLabel).toMatch(
      /Not selected, HDFC Bank, Purchase, .*2 units at ₹100\.00, total ₹200\.00, transaction 1 of 2/u,
    );
    expect(screen.getByTestId(`review-trade-${sameDateTrade.id}`).props.accessibilityLabel).toMatch(
      /Not selected, Reliance Industries, Purchase, .*3 units at ₹2,500\.00, total ₹7,500\.00, transaction 2 of 2/u,
    );

    await fireEvent.press(screen.getByTestId(`review-trade-${sameDateTrade.id}`));
    expect(screen.getByTestId(`review-trade-${sameDateTrade.id}`).props.accessibilityLabel).toMatch(/^Selected,/u);
    expect(screen.getByTestId("transaction-selection-count")).toHaveTextContent("1 selected");
  });

  it("keeps amounts out of accessible selection labels while values are masked, but not quantities", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addAsset(asset);
    store.getState().addTrade(trade);
    store.getState().updatePreferences({ maskWealthValues: true });
    const screen = await render(<TradeHistoryScreen assetId="" onBack={jest.fn()} onReviewTrade={jest.fn()} store={store} />);

    await fireEvent.press(screen.getByTestId("start-transaction-selection"));
    const label = screen.getByTestId(`review-trade-${trade.id}`).props.accessibilityLabel as string;
    expect(label).toMatch(/Not selected, HDFC Bank, Purchase, .*2 units, amount hidden, transaction 1 of 1/u);
    expect(label).not.toMatch(/₹|100|200/u);
    const value = screen.getByTestId(`transaction-value-${trade.id}`);
    expect(value).toHaveTextContent("₹••••");
    expect(value.props.accessibilityLabel).toBe("Amount hidden");
  });

  it("keeps a transfer's quantity visible while values are masked (#656)", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const transfer: Trade = { assetId: asset.id, date: "2026-04-12", id: "transfer", quantity: 3, type: "transferIn" };
    store.getState().addAsset(asset);
    store.getState().addTrade(transfer);
    store.getState().updatePreferences({ maskWealthValues: true });
    const screen = await render(<TradeHistoryScreen assetId="" onBack={jest.fn()} onReviewTrade={jest.fn()} store={store} />);

    expect(screen.getByTestId("transaction-value-transfer")).toHaveTextContent("3 units");
  });

  it("blocks a partial deletion that would leave a negative position", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const sale: Trade = { ...trade, date: "2026-05-10", id: "sale", type: "sell" };
    store.getState().addAsset(asset);
    store.getState().addTrade(trade);
    store.getState().addTrade(sale);
    const screen = await render(<TradeHistoryScreen assetId={asset.id} onBack={jest.fn()} onReviewTrade={jest.fn()} store={store} />);

    await fireEvent.press(screen.getByTestId("start-transaction-selection"));
    await fireEvent.press(screen.getByTestId(`review-trade-${trade.id}`));
    await fireEvent.press(screen.getByTestId("review-selected-transaction-deletion"));
    expect(screen.getByTestId("transaction-deletion-blocked")).toHaveTextContent(/more disposals than available units/u);
    expect(screen.queryByTestId("confirm-delete-selected-transactions")).toBeNull();
    expect(store.getState().trades).toHaveLength(2);
  });
});
