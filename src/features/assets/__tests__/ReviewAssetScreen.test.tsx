import { act, fireEvent, render, waitFor, within } from "@testing-library/react-native";

import { ReviewAssetScreen } from "@/src/features/assets";
import { createMemoryJsonStorage } from "@/src/services/storage";
import { createPortfolioStore } from "@/src/store";
import type { Asset, CashEntry, Trade } from "@/src/types";

const asset: Asset = {
  assetClass: "stock",
  currency: "INR",
  exchange: "NSE",
  id: "asset-hdfc",
  instrumentType: "stock",
  name: "HDFC Bank",
  quoteSourceId: "HDFCBANK.NS",
  sectorType: "financialServices",
  symbol: "HDFCBANK",
  ticker: "HDFCBANK.NS",
};

function createStore() {
  const store = createPortfolioStore({
    now: () => new Date(2026, 6, 22, 12),
    storage: createMemoryJsonStorage(),
  });
  store.getState().addAsset(asset);
  return store;
}

describe("ReviewAssetScreen", () => {
  it("preserves unsupported native currency rather than silently converting it to INR", async () => {
    const store = createStore();
    const foreign = { ...asset, currency: "USD" as const };
    store.setState({ assets: [foreign] });
    const onComplete = jest.fn();
    const screen = await render(<ReviewAssetScreen assetId={asset.id} onCancel={jest.fn()} onComplete={onComplete} store={store} />);
    expect(screen.getByTestId("asset-native-currency")).toHaveTextContent("USD");
    expect(screen.getByText(/CogVest V1 supports INR holdings only/)).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId("asset-name-input"), "Renamed");
    await fireEvent.press(screen.getByTestId("save-asset-correction-button"));
    await waitFor(() => expect(screen.getByText("Check the asset details before saving.")).toBeTruthy());
    expect(store.getState().assets).toEqual([foreign]);
    expect(onComplete).not.toHaveBeenCalled();
  });

  it("retains the edited form and all records after a persistence failure, then retries", async () => {
    const storage = createMemoryJsonStorage();
    const store = createPortfolioStore({ storage });
    store.getState().addAsset(asset);
    const other = { ...asset, id: "other", name: "Other", symbol: "OTHER", ticker: "OTHER.NS", quoteSourceId: "OTHER.NS" };
    store.getState().addAsset(other);
    const onComplete = jest.fn();
    const screen = await render(<ReviewAssetScreen assetId={asset.id} onCancel={jest.fn()} onComplete={onComplete} store={store} />);
    await fireEvent.changeText(screen.getByTestId("asset-name-input"), "Corrected name");
    const write = storage.setItem;
    storage.setItem = () => { throw new Error("Storage full"); };
    await fireEvent.press(screen.getByTestId("save-asset-correction-button"));
    await waitFor(() => expect(screen.getByText(/could not be saved safely/)).toBeTruthy());
    expect(store.getState().assets).toEqual([asset, other]);
    expect(screen.getByTestId("asset-name-input")).toHaveProp("value", "Corrected name");
    expect(onComplete).not.toHaveBeenCalled();
    storage.setItem = write;
    await fireEvent.press(screen.getByTestId("save-asset-correction-button"));
    await waitFor(() => expect(onComplete).toHaveBeenCalled());
    expect(store.getState().assets).toEqual([{ ...asset, name: "Corrected name", isTaxEligible: false }, other]);
  });

  it("cancels identity edits without changing provider matches or classification", async () => {
    const store = createStore();
    const before = store.getState().assets;
    const onCancel = jest.fn();
    const screen = await render(<ReviewAssetScreen assetId={asset.id} onCancel={onCancel} onComplete={jest.fn()} store={store} />);
    await fireEvent.changeText(screen.getByTestId("asset-provider-id-input"), "OTHER.NS");
    await fireEvent.press(screen.getByTestId("cancel-asset-correction-button"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(store.getState().assets).toEqual(before);
  });

  it("keeps deletion actions reachable and cancels safely", async () => {
    const longName =
      "HDFC Bank Limited Long-Term Employee Retirement Portfolio Holding";
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addAsset({ ...asset, name: longName });
    const screen = await render(
      <ReviewAssetScreen
        assetId={asset.id}
        onCancel={jest.fn()}
        onComplete={jest.fn()}
        store={store}
      />,
    );

    await fireEvent.press(screen.getByTestId("delete-asset-button"));

    const content = within(screen.getByTestId("asset-deletion-content"));
    expect(content.getByText(`Delete ${longName}?`)).toBeTruthy();
    expect(
      content.getByText(
        "Removes 0 opening positions, 0 transactions, 0 linked cash movements, 0 current quotes, and 0 historical quotes. Manual cash entries and manual snapshots stay intact.",
      ),
    ).toBeTruthy();
    expect(screen.getByTestId("asset-deletion-sheet")).toHaveStyle({
      maxHeight: "100%",
    });
    expect(screen.getByTestId("asset-deletion-sheet")).toHaveProp(
      "accessibilityViewIsModal",
      true,
    );
    expect(screen.getByTestId("asset-deletion-confirmation")).toHaveProp(
      "statusBarTranslucent",
      true,
    );
    expect(content.queryByText("Keep asset")).toBeNull();
    expect(content.queryByText("Delete permanently")).toBeNull();
    expect(screen.getByTestId("keep-asset-button")).toBeTruthy();
    expect(screen.getByTestId("confirm-delete-asset-button")).toBeTruthy();

    await act(() => {
      screen.getByTestId("asset-deletion-confirmation").props.onRequestClose();
    });

    expect(screen.queryByText(`Delete ${longName}?`)).toBeNull();
    expect(store.getState().assets).toHaveLength(1);

    await fireEvent.press(screen.getByTestId("delete-asset-button"));
    await fireEvent.press(screen.getByTestId("keep-asset-button"));
    expect(screen.queryByText(`Delete ${longName}?`)).toBeNull();
    expect(screen.getByTestId("delete-asset-button")).toHaveProp(
      "accessibilityLabel",
      "Review deletion",
    );
  });

  it("explains why a linked demerger holding cannot be deleted", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addAsset(asset);
    store.setState({
      deleteAsset: jest.fn(() => ({ reason: "linkedDemerger" as const, status: "rejected" as const })),
    });
    const { getByTestId, getByText } = await render(
      <ReviewAssetScreen assetId={asset.id} onCancel={jest.fn()} onComplete={jest.fn()} store={store} />,
    );

    await fireEvent.press(getByTestId("delete-asset-button"));
    await fireEvent.press(getByTestId("confirm-delete-asset-button"));

    expect(getByText("This holding is linked to a demerger. Its parent and successor history must be corrected together.")).toBeTruthy();
    expect(within(getByTestId("asset-deletion-content")).getByTestId("asset-deletion-error")).toBeTruthy();
  });

  it("corrects metadata once after repeated save presses", async () => {
    const store = createStore();
    const originalCorrection = store.getState().correctAsset;
    const correctionSpy = jest.fn(originalCorrection);
    store.setState({ correctAsset: correctionSpy });
    const onComplete = jest.fn();
    const { getByTestId } = await render(
      <ReviewAssetScreen
        assetId={asset.id}
        onCancel={jest.fn()}
        onComplete={onComplete}
        store={store}
      />,
    );

    await fireEvent.changeText(getByTestId("asset-name-input"), "HDFC Bank Limited");
    await fireEvent.press(getByTestId("asset-sector-picker"));
    await fireEvent.press(getByTestId("asset-sector-technology"));
    const save = getByTestId("save-asset-correction-button");
    await fireEvent.press(save);
    await fireEvent.press(save);

    await waitFor(() => expect(onComplete).toHaveBeenCalledWith("assetSaved"));
    expect(correctionSpy).toHaveBeenCalledTimes(1);
    expect(store.getState().assets[0]).toMatchObject({
      id: asset.id,
      name: "HDFC Bank Limited",
      sectorType: "technology",
    });
  });

  it("shows where the sector came from and makes a new pick the user's (#823)", async () => {
    const store = createStore();
    store.setState({ assets: [{ ...asset, sectorBasis: "provider" }] });
    const onComplete = jest.fn();
    const screen = await render(<ReviewAssetScreen assetId={asset.id} onCancel={jest.fn()} onComplete={onComplete} store={store} />);
    expect(screen.getByTestId("asset-sector-basis")).toHaveTextContent("From the price provider");
    await fireEvent.press(screen.getByTestId("asset-sector-picker"));
    await fireEvent.press(screen.getByTestId("asset-sector-technology"));
    expect(screen.getByTestId("asset-sector-basis")).toHaveTextContent("Set by you");
    await fireEvent.press(screen.getByTestId("asset-market-picker"));
    await fireEvent.press(screen.getByTestId("asset-market-international"));
    await fireEvent.press(screen.getByTestId("save-asset-correction-button"));
    await waitFor(() => expect(onComplete).toHaveBeenCalled());
    expect(store.getState().assets[0]).toMatchObject({ international: true, sectorBasis: "user", sectorType: "technology" });
  });

  it("keeps an unset marker and basis when only the name changes, and says Unknown is not set", async () => {
    const store = createStore();
    store.setState({ assets: [{ ...asset, sectorType: "other" }] });
    const onComplete = jest.fn();
    const screen = await render(<ReviewAssetScreen assetId={asset.id} onCancel={jest.fn()} onComplete={onComplete} store={store} />);
    expect(screen.getByTestId("asset-sector-basis")).toHaveTextContent("Not set");
    await fireEvent.changeText(screen.getByTestId("asset-name-input"), "HDFC Bank Limited");
    await fireEvent.press(screen.getByTestId("save-asset-correction-button"));
    await waitFor(() => expect(onComplete).toHaveBeenCalled());
    expect(store.getState().assets[0]).not.toHaveProperty("international");
    expect(store.getState().assets[0]).not.toHaveProperty("sectorBasis");
  });

  it("suggests a tax category and saves it only once the user picks one (#900)", async () => {
    const store = createStore();
    store.setState({ assets: [asset] });
    const onComplete = jest.fn();
    const screen = await render(<ReviewAssetScreen assetId={asset.id} onCancel={jest.fn()} onComplete={onComplete} store={store} />);
    expect(screen.getByTestId("asset-tax-category-picker")).toHaveTextContent(/Listed equity/);
    expect(screen.getByTestId("asset-tax-category-status")).toHaveTextContent(/Suggested, check it/);
    await fireEvent.press(screen.getByTestId("save-asset-correction-button"));
    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1));
    expect(store.getState().assets[0]).not.toHaveProperty("taxCategory");

    const again = await render(<ReviewAssetScreen assetId={asset.id} onCancel={jest.fn()} onComplete={onComplete} store={store} />);
    // Picking the suggestion itself confirms it.
    await fireEvent.press(again.getByTestId("asset-tax-category-picker"));
    await fireEvent.press(again.getByTestId("asset-tax-category-listedEquity"));
    expect(again.getByTestId("asset-tax-category-status")).toHaveTextContent(/Confirmed/);
    await fireEvent.press(again.getByTestId("save-asset-correction-button"));
    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(2));
    expect(store.getState().assets[0]).toMatchObject({ taxCategory: "listedEquity" });
  });

  it("doesn't offer a tax category for an account that isn't capital gains (#900)", async () => {
    const store = createStore();
    store.setState({ assets: [{ ...asset, assetClass: "debt", instrumentType: "fixedDeposit" }] });
    const screen = await render(<ReviewAssetScreen assetId={asset.id} onCancel={jest.fn()} onComplete={jest.fn()} store={store} />);
    expect(screen.queryByTestId("asset-tax-category-picker")).toBeNull();
  });

  it("shows exact cascade impact and deletes linked records once", async () => {
    const store = createStore();
    const trade: Trade = {
      assetId: asset.id,
      date: "2026-06-01",
      id: "trade-buy",
      pricePerUnit: 100,
      quantity: 2,
      totalValue: 200,
      type: "buy",
    };
    const linkedCash: CashEntry = {
      amount: 200,
      date: trade.date,
      id: "cash-trade-buy",
      label: "Purchase · HDFC Bank",
      linkedTradeId: trade.id,
      purpose: "purchaseFunding",
      type: "withdrawal",
    };
    store.getState().addTrade(trade);
    store.getState().addCashEntry({
      amount: 200, date: trade.date, id: "cash-funding", label: "Funding",
      purpose: "capitalContribution", type: "addition",
    });
    store.getState().addCashEntry(linkedCash);
    const originalDeletion = store.getState().deleteAsset;
    const deletionSpy = jest.fn(originalDeletion);
    store.setState({ deleteAsset: deletionSpy });
    const onComplete = jest.fn();
    const { getByTestId, getByText } = await render(
      <ReviewAssetScreen
        assetId={asset.id}
        onCancel={jest.fn()}
        onComplete={onComplete}
        store={store}
      />,
    );

    expect(getByText(/1 transaction, 1 linked cash movement/)).toBeTruthy();
    await fireEvent.press(getByTestId("delete-asset-button"));
    expect(getByText("Delete HDFC Bank?")).toBeTruthy();
    const confirm = getByTestId("confirm-delete-asset-button");
    await fireEvent.press(confirm);
    await fireEvent.press(confirm);

    await waitFor(() => expect(onComplete).toHaveBeenCalled());
    expect(deletionSpy).toHaveBeenCalledTimes(1);
    expect(store.getState().assets).toEqual([]);
    expect(store.getState().trades).toEqual([]);
    // Only the linked purchase Cash goes; the manual funding stays.
    expect(store.getState().cashEntries.map((entry) => entry.id)).toEqual(["cash-funding"]);
  });

  it("reports duplicate identity without losing entered values", async () => {
    const store = createStore();
    store.getState().addAsset({
      ...asset,
      id: "asset-other",
      name: "Other Bank",
      quoteSourceId: "OTHER.NS",
      symbol: "OTHER",
      ticker: "OTHER.NS",
    });
    const { getByTestId, getByText } = await render(
      <ReviewAssetScreen
        assetId={asset.id}
        onCancel={jest.fn()}
        onComplete={jest.fn()}
        store={store}
      />,
    );

    await fireEvent.changeText(getByTestId("asset-ticker-input"), "OTHER.NS");
    await fireEvent.changeText(getByTestId("asset-provider-id-input"), "OTHER.NS");
    await fireEvent.press(getByTestId("save-asset-correction-button"));

    await waitFor(() => expect(getByText(/Another asset already uses/)).toBeTruthy());
    expect(getByTestId("asset-ticker-input")).toHaveProp("value", "OTHER.NS");
    expect(store.getState().assets[0]).toEqual(asset);
  });

  it("handles stale asset IDs safely", async () => {
    const { getByText } = await render(
      <ReviewAssetScreen
        assetId="missing"
        onCancel={jest.fn()}
        onComplete={jest.fn()}
        store={createStore()}
      />,
    );

    expect(getByText("Asset unavailable")).toBeTruthy();
    expect(getByText("Back to assets")).toBeTruthy();
  });
});
