import * as Haptics from "expo-haptics";
import {
  act,
  fireEvent,
  render,
  waitFor,
  within,
} from "@testing-library/react-native";
import { BackHandler, Dimensions, StyleSheet } from "react-native";

import { AddOpeningPositionForm } from "@/src/features/openingPositions";
import type { AssetLookupResult } from "@/src/services/assetLookup";
import { createMemoryJsonStorage } from "@/src/services/storage";
import { createPortfolioStore, quoteCacheStorageKey } from "@/src/store";
import { colors, interaction, typography } from "@/src/theme";
import {
  assetSearchQaMixedNameCandidates,
  assetSearchQaProviderCandidates,
} from "@/src/testing/assetSearchFixture";
import { saveRecentAssetSearch } from "../recentAssetSearches";
import { getPressHandler } from "@/src/testing/componentQueries";

const backPress = { type: "hardwareBackPress", timeStamp: 0 };

jest.mock("expo-haptics", () => ({
  notificationAsync: jest.fn(),
  NotificationFeedbackType: {
    Success: "success",
  },
}));

async function selectDate(
  getByTestId: Awaited<ReturnType<typeof render>>["getByTestId"],
  testID: string,
  value: string,
) {
  const [year, month, day] = value.split("-").map(Number);

  await fireEvent.press(getByTestId(testID));
  await fireEvent(
    getByTestId(`${testID}-picker`),
    "onChange",
    { nativeEvent: { timestamp: new Date(year, month - 1, day, 12).getTime() } },
  );
}

async function selectOption(
  getByTestId: Awaited<ReturnType<typeof render>>["getByTestId"],
  prefix: string,
  value: string,
) {
  await fireEvent.press(getByTestId(`${prefix}-picker`));
  await fireEvent.press(getByTestId(`${prefix}-${value}`));
}

async function openManualAssetEntry(
  getByTestId: Awaited<ReturnType<typeof render>>["getByTestId"],
) {
  await fireEvent.press(getByTestId("toggle-manual-asset-entry"));
}

async function openManualConfirmDetails(
  getByLabelText: Awaited<ReturnType<typeof render>>["getByLabelText"],
  getByTestId: Awaited<ReturnType<typeof render>>["getByTestId"],
  getByText: Awaited<ReturnType<typeof render>>["getByText"],
) {
  await openManualAssetEntry(getByTestId);
  await fireEvent.changeText(getByLabelText("Asset name"), "Reliance Industries");
  await fireEvent.changeText(getByLabelText("Symbol"), "RELIANCE");
  await fireEvent.changeText(getByLabelText("Ticker"), "RELIANCE.NS");
  await fireEvent.changeText(getByLabelText("Quote source ID"), "RELIANCE.NS");
  await fireEvent.press(getByText("Continue to confirm details"));
}

async function togglePositionOptions(
  getByTestId: Awaited<ReturnType<typeof render>>["getByTestId"],
) {
  await fireEvent.press(getByTestId("toggle-position-options"));
}

async function toggleReviewDetails(
  getByTestId: Awaited<ReturnType<typeof render>>["getByTestId"],
) {
  await fireEvent.press(getByTestId("toggle-review-details"));
}

describe("AddOpeningPositionForm", () => {
  it.each([
    { width: 400, fontScale: 1, direction: "row" as const, displayMode: "standard" as const },
    { width: 340, fontScale: 1, direction: "column" as const, displayMode: "minimal" as const },
    { width: 400, fontScale: 1.3, direction: "column" as const, displayMode: "standard" as const },
  ])("keeps manual labels and values at $width dp and $fontScale text scale", async ({ width, fontScale, direction, displayMode }) => {
    const original = Dimensions.get("window");
    await act(() => Dimensions.set({ window: { width, height: 800, scale: 3, fontScale } }));
    try {
      const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
      store.getState().updatePreferences({ displayMode });
      const view = await render(<AddOpeningPositionForm store={store} />);
      expect(view.getByTestId("add-holding-phase-asset")).toHaveStyle({ backgroundColor: "transparent" });
      await fireEvent.press(view.getByTestId("toggle-manual-asset-entry"));
      expect(view.getByTestId("manual-asset-identifiers")).toHaveStyle({ flexDirection: direction });
      await fireEvent.changeText(view.getByLabelText("Symbol"), "SYNTHETIC");
      await fireEvent.changeText(view.getByLabelText("Ticker"), "SYNTHETIC.NS");
      expect(view.getByLabelText("Symbol")).toHaveProp("value", "SYNTHETIC");
      expect(view.getByLabelText("Ticker")).toHaveProp("value", "SYNTHETIC.NS");
      expect(view.getByLabelText("Quote source ID")).toBeTruthy();
      expect(view.getByRole("button", { name: "Use asset search instead" })).toBeTruthy();
      expect(store.getState().openingPositions).toEqual([]);
    } finally {
      await act(() => Dimensions.set({ window: original }));
    }
  });

  it("keeps asset context on position entry and groups review gains", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const screen = await render(<AddOpeningPositionForm initialVisualQaState="review" store={store} />);
    expect(within(screen.getByTestId("review-pnl-summary")).getByText("Percentage unavailable")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("review-edit-position"));
    expect(within(screen.getByTestId("position-asset-context")).getByText("HDFC Bank")).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId("quantity-input"), "2");
    await fireEvent.changeText(screen.getByTestId("average-cost-input"), "100");
    await fireEvent.changeText(screen.getByTestId("price-input"), "125");
    await fireEvent.press(screen.getByTestId("review-holding-button"));
    const summary = within(screen.getByTestId("review-pnl-summary"));
    expect(summary.getByTestId("derived-preview-pnl")).toHaveTextContent(/50\.00/);
    expect(summary.getByTestId("derived-preview-pnl-percent")).toHaveTextContent("+25.00%");
    const amount = within(screen.getByTestId("review-pnl-amount-cell"));
    const percentage = within(screen.getByTestId("review-pnl-percent-cell"));
    expect(amount.getByText("Holding P&L")).toBeTruthy();
    expect(amount.queryByTestId("derived-preview-pnl-percent")).toBeNull();
    expect(percentage.getByText("Holding P&L %")).toBeTruthy();
    expect(percentage.queryByTestId("derived-preview-pnl")).toBeNull();
    expect(store.getState().openingPositions).toEqual([]);
  });
  it("keeps cross-provider relevance order instead of moving weaker matches into provider groups", async () => {
    jest.useFakeTimers();
    const results = [assetSearchQaProviderCandidates[0], assetSearchQaProviderCandidates[4], assetSearchQaProviderCandidates[1]];
    const searchAssetLookupResults = jest.fn().mockResolvedValue({ failures: [], results });
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const screen = await render(<AddOpeningPositionForm store={store} searchAssetLookupResults={searchAssetLookupResults} />);
    await fireEvent.changeText(screen.getByTestId("asset-lookup-input"), "synthetic");
    await act(async () => { jest.advanceTimersByTime(400); });
    const rows = screen.getAllByRole("button").filter((row) => String(row.props.testID).startsWith("asset-lookup-result-"));
    expect(rows.map((row) => row.props.testID)).toEqual(results.map((result) => `asset-lookup-result-${result.id}`));
  });

  it("makes a mixed-name result set distinguishable without selecting or saving automatically", async () => {
    jest.useFakeTimers();
    const searchAssetLookupResults = jest.fn().mockResolvedValue({
      failures: [],
      results: assetSearchQaMixedNameCandidates,
    });
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const screen = await render(
      <AddOpeningPositionForm
        resolveQuote={jest.fn().mockResolvedValue({ ok: false, error: "No quote." })}
        searchAssetLookupResults={searchAssetLookupResults}
        store={store}
      />,
    );

    expect(screen.getByTestId("asset-discovery-filter-picker")).toHaveProp("accessibilityValue", { text: "All assets" });
    expect(screen.getAllByText("All assets")).toHaveLength(1);
    expect(screen.queryByText("Showing: All assets")).toBeNull();
    await fireEvent.changeText(screen.getByTestId("asset-lookup-input"), "HDFC");
    await act(async () => { jest.advanceTimersByTime(400); });

    await waitFor(() => {
      expect(screen.getByText("Crypto asset")).toBeTruthy();
      expect(screen.getByText("Not an NSE/BSE share")).toBeTruthy();
      expect(screen.getAllByText("Company share")).toHaveLength(3);
      expect(screen.getByText("ETF")).toBeTruthy();
    });
    expect(screen.queryByTestId("selected-asset-summary")).toBeNull();
    expect(store.getState().assets).toEqual([]);
    expect(store.getState().openingPositions).toEqual([]);

    const selected = assetSearchQaMixedNameCandidates.find((result) => result.ticker === "HDFCBANK.BO")!;
    await fireEvent.press(screen.getByTestId(`asset-lookup-result-${selected.id}`));

    await waitFor(() => expect(screen.getByTestId("selected-asset-summary")).toBeTruthy());
    expect(screen.getByText("HDFCBANK • HDFCBANK.BO • Yahoo Finance suggestion")).toBeTruthy();
    expect(store.getState().assets).toEqual([]);
    expect(store.getState().openingPositions).toEqual([]);
  });

  it("retries an unavailable lookup without changing the query or selecting a result", async () => {
    jest.useFakeTimers();
    const searchAssetLookupResults = jest.fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ failures: [], results: [assetSearchQaMixedNameCandidates[0]] });
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const screen = await render(
      <AddOpeningPositionForm searchAssetLookupResults={searchAssetLookupResults} store={store} />,
    );

    await fireEvent.changeText(screen.getByTestId("asset-lookup-input"), "HDFC");
    await act(async () => { jest.advanceTimersByTime(400); });
    await waitFor(() => expect(screen.getByTestId("asset-lookup-retry")).toBeTruthy());

    await fireEvent.press(screen.getByTestId("asset-lookup-retry"));
    await act(async () => { jest.advanceTimersByTime(400); });

    await waitFor(() => {
      expect(screen.getByTestId("asset-lookup-result-asset-search-qa-hdfc-bank-nse")).toBeTruthy();
    });
    expect(searchAssetLookupResults).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("asset-lookup-input")).toHaveProp("value", "HDFC");
    expect(screen.queryByTestId("selected-asset-summary")).toBeNull();
    expect(store.getState().assets).toEqual([]);
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("exits without saving an opening position", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const onCancel = jest.fn();
    const { getByLabelText } = await render(
      <AddOpeningPositionForm onCancel={onCancel} store={store} />,
    );

    await fireEvent.press(getByLabelText("Back"));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(store.getState().assets).toEqual([]);
    expect(store.getState().openingPositions).toEqual([]);
  });

  it("starts on the Asset phase and hides later phase fields", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const { getByTestId, getByText, queryByTestId } = await render(
      <AddOpeningPositionForm store={store} />,
    );

    expect(getByTestId("add-holding-screen")).toBeTruthy();
    expect(getByTestId("add-holding-step-asset")).toHaveProp("accessibilityRole", "progressbar");
    expect(getByTestId("add-holding-step-asset")).toHaveProp("accessibilityValue", {
      min: 1, max: 4, now: 1, text: "Step 1 of 4: Choose asset",
    });
    expect(queryByTestId("add-holding-step-class")).toBeNull();
    expect(getByTestId("add-holding-phase-asset")).toBeTruthy();
    expect(getByText("Enter details manually")).toBeTruthy();
    expect(queryByTestId("manual-asset-fields")).toBeNull();
    expect(queryByTestId("continue-class-button")).toBeNull();
    expect(queryByTestId("add-holding-phase-class")).toBeNull();
    expect(queryByTestId("add-holding-phase-position")).toBeNull();
    expect(queryByTestId("derived-preview")).toBeNull();
    expect(queryByTestId("quantity-input")).toBeNull();
  });

  it("keeps recent searches behind a disclosure while manual entry stays visible", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const recentSearchStorage = createMemoryJsonStorage();
    saveRecentAssetSearch("Nippon India ETF Nifty IT", recentSearchStorage);
    const screen = await render(
      <AddOpeningPositionForm
        recentSearchStorage={recentSearchStorage}
        store={store}
      />,
    );

    expect(screen.getByText("Enter details manually")).toBeTruthy();
    expect(screen.queryByTestId("recent-asset-searches")).toBeNull();
    expect(
      screen.getByTestId("toggle-recent-asset-searches").props
        .accessibilityState,
    ).toEqual({ expanded: false });

    await fireEvent.press(screen.getByTestId("toggle-recent-asset-searches"));

    expect(screen.getByTestId("recent-asset-searches")).toBeTruthy();
    expect(screen.getByText("Nippon India ETF Nifty IT")).toBeTruthy();
    expect(
      screen.getByTestId("toggle-recent-asset-searches").props
        .accessibilityState,
    ).toEqual({ expanded: true });
  });

  it.each(["hardware", "toolbar", "footer"])(
    "retains a single-holding draft through every phase using %s Back",
    async (entryPoint) => {
      const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
      const onCancel = jest.fn();
      let hardwareBack: (() => boolean | null | undefined) | undefined;
      const spy = jest.spyOn(BackHandler, "addEventListener").mockImplementation((_event, handler) => {
        hardwareBack = () => handler(backPress);
        return { remove: jest.fn() };
      });
      const ui = await render(<AddOpeningPositionForm onCancel={onCancel} store={store} />);
      await openManualAssetEntry(ui.getByTestId);
      await fireEvent.changeText(ui.getByLabelText("Asset name"), "Draft asset");
      await fireEvent.changeText(ui.getByLabelText("Symbol"), "DRAFT");
      await fireEvent.changeText(ui.getByLabelText("Ticker"), "DRAFT.NS");
      await fireEvent.press(ui.getByTestId("continue-class-button"));
      await fireEvent.press(ui.getByTestId("continue-position-button"));
      await togglePositionOptions(ui.getByTestId);
      await fireEvent.changeText(ui.getByLabelText("Quantity"), "2");
      await fireEvent.changeText(ui.getByLabelText("Average cost, in rupees"), "100");
      await fireEvent.press(ui.getByLabelText("First purchase date unknown"));
      await fireEvent.press(ui.getByTestId("review-holding-button"));
      expect(ui.getByTestId("add-holding-phase-review")).toBeTruthy();
      const back = async () => {
        if (entryPoint === "hardware") await act(() => { expect(hardwareBack?.()).toBe(true); });
        else await fireEvent.press(ui.getByTestId(entryPoint === "toolbar" ? "add-holding-exit" : "back-button"));
      };
      await back();
      expect(ui.getByTestId("add-holding-phase-position")).toBeTruthy();
      await fireEvent.changeText(ui.getByLabelText("Quantity"), "17");
      await fireEvent.changeText(ui.getByLabelText("Average cost, in rupees"), "1200");
      await fireEvent.changeText(ui.getByTestId("notes-input"), "Keep this draft");
      await back();
      expect(ui.getByTestId("add-holding-phase-class")).toBeTruthy();
      await back();
      expect(ui.getByTestId("add-holding-phase-asset")).toBeTruthy();
      await fireEvent.press(ui.getByTestId("continue-class-button"));
      await fireEvent.press(ui.getByTestId("continue-position-button"));
      expect(ui.getByLabelText("Quantity")).toHaveProp("value", "17");
      expect(ui.getByLabelText("Average cost, in rupees")).toHaveProp("value", "1200");
      expect(ui.getByTestId("notes-input")).toHaveProp("value", "Keep this draft");
      expect(onCancel).not.toHaveBeenCalled();
      expect(store.getState().openingPositions).toHaveLength(0);
      await ui.unmount();
      spy.mockRestore();
    },
  );

  it("keeps unfinished input when exit is cancelled or dismissed and only discards explicitly", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const onCancel = jest.fn();
    const ui = await render(<AddOpeningPositionForm onCancel={onCancel} store={store} />);
    await openManualAssetEntry(ui.getByTestId);
    await fireEvent.changeText(ui.getByLabelText("Asset name"), "My draft");
    await fireEvent.press(ui.getByTestId("add-holding-exit"));
    expect(ui.getByText("Discard unfinished holding?")).toBeTruthy();
    await fireEvent.press(ui.getByTestId("holding-keep-editing"));
    expect(ui.getByLabelText("Asset name")).toHaveProp("value", "My draft");
    await fireEvent.press(ui.getByTestId("add-holding-exit"));
    await fireEvent(ui.getByTestId("holding-exit-confirmation"), "requestClose");
    expect(ui.getByLabelText("Asset name")).toHaveProp("value", "My draft");
    expect(onCancel).not.toHaveBeenCalled();
    await fireEvent.press(ui.getByTestId("add-holding-exit"));
    await fireEvent.press(ui.getByTestId("holding-discard-exit"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(store.getState().openingPositions).toHaveLength(0);
  });

  it("unregisters the single-holding back handler when the route loses focus", async () => {
    const remove = jest.fn();
    const spy = jest.spyOn(BackHandler, "addEventListener").mockReturnValue({ remove });
    const props = { onCancel: jest.fn(), store: createPortfolioStore({ storage: createMemoryJsonStorage() }) };
    const ui = await render(<AddOpeningPositionForm {...props} />);
    expect(spy).toHaveBeenCalled();
    spy.mockClear();
    await ui.rerender(<AddOpeningPositionForm {...props} hardwareBackEnabled={false} />);
    expect(remove).toHaveBeenCalled();
    expect(spy).not.toHaveBeenCalled();
    await ui.unmount();
    spy.mockRestore();
  });

  it("validates the Asset phase before continuing", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const { getByTestId, getByText, queryByTestId } = await render(
      <AddOpeningPositionForm store={store} />,
    );

    await openManualAssetEntry(getByTestId);
    await fireEvent.press(getByText("Continue to confirm details"));

    expect(queryByTestId("add-holding-phase-class")).toBeNull();
    expect(getByText("Asset name is required.")).toBeTruthy();
    expect(getByText("Symbol is required.")).toBeTruthy();
    expect(getByText("Ticker is required.")).toBeTruthy();
  });

  it("shows distinct Confirm details labels and selected state for every asset class", async () => {
    const { getByLabelText, getByTestId, getByText } = await render(
      <AddOpeningPositionForm store={createPortfolioStore({ storage: createMemoryJsonStorage() })} />,
    );

    await openManualConfirmDetails(getByLabelText, getByTestId, getByText);

    for (const [assetClass, label] of [
      ["stock", "Stocks"],
      ["etf", "ETFs"],
      ["debt", "Debt"],
      ["crypto", "Crypto"],
    ] as const) {
      const chip = getByTestId(`asset-class-${assetClass}`);
      expect(within(chip).getByText(label)).toBeTruthy();
      expect(getByLabelText(label)).toBeTruthy();
      expect(chip.props.accessibilityLabel).toBe(label);
      expect(chip.props.accessibilityState).toEqual({
        selected: assetClass === "stock",
      });
    }
  });

  it("resets incompatible metadata and exposes only valid stock and ETF instruments", async () => {
    const { getByLabelText, getByTestId, getByText, queryByTestId } = await render(
      <AddOpeningPositionForm store={createPortfolioStore({ storage: createMemoryJsonStorage() })} />,
    );

    await openManualConfirmDetails(getByLabelText, getByTestId, getByText);
    await selectOption(getByTestId, "sector-type", "energy");
    expect(within(getByTestId("sector-type-picker")).getByText("Energy")).toBeTruthy();

    await fireEvent.press(getByTestId("asset-class-etf"));
    expect(within(getByTestId("instrument-type-picker")).getByText("ETF")).toBeTruthy();
    expect(queryByTestId("sector-type-picker")).toBeNull();
    expect(getByTestId("sector-not-applicable")).toBeTruthy();

    await fireEvent.press(getByTestId("instrument-type-picker"));
    expect(getByTestId("instrument-type-etf")).toBeTruthy();
    expect(queryByTestId("instrument-type-stock")).toBeNull();
    await fireEvent.press(getByTestId("instrument-type-etf"));

    await fireEvent.press(getByTestId("asset-class-stock"));
    expect(within(getByTestId("instrument-type-picker")).getByText("Stock")).toBeTruthy();
    expect(within(getByTestId("sector-type-picker")).getByText("Unknown")).toBeTruthy();
    await fireEvent.press(getByTestId("instrument-type-picker"));
    expect(getByTestId("instrument-type-stock")).toBeTruthy();
    expect(queryByTestId("instrument-type-etf")).toBeNull();
  });

  it("caps and filters the saved asset list", async () => {
    jest.useFakeTimers();
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });

    for (let index = 0; index < 8; index += 1) {
      store.getState().addAsset({
        assetClass: "stock",
        currency: "INR",
        exchange: "NSE" as const,
        id: `asset-${index}`,
        instrumentType: "stock",
        name: `Saved Asset ${index}`,
        quoteSourceId: `ASSET${index}.NS`,
        sectorType: "other",
        symbol: `ASSET${index}`,
        ticker: `ASSET${index}.NS`,
      });
    }

    const searchAssetLookupResults = jest.fn().mockResolvedValue({
      failures: [],
      results: [],
    });
    const {
      getAllByRole,
      getByLabelText,
      getByTestId,
      queryByTestId,
    } = await render(
      <AddOpeningPositionForm
        searchAssetLookupResults={searchAssetLookupResults}
        store={store}
      />,
    );

    // Saved rows render in batches; run the batch timer directly instead of polling with waitFor.
    await act(async () => {
      jest.advanceTimersByTime(100);
    });
    expect(getAllByRole("button", { name: /^Use Saved Asset/u })).toHaveLength(6);

    await fireEvent.changeText(getByLabelText("Search asset"), "Saved Asset 7");
    await act(async () => {
      jest.advanceTimersByTime(400);
    });

    expect(getByTestId("existing-asset-asset-7")).toBeTruthy();
    expect(queryByTestId("existing-asset-asset-0")).toBeNull();
  });

  it("shows a canonical saved asset instead of a duplicate provider result", async () => {
    jest.useFakeTimers();
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addAsset({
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
    });
    const duplicateResult: AssetLookupResult = {
      assetClass: "stock",
      currency: "INR",
      exchange: "NSE",
      id: "yahoo:HDFCBANK.NS",
      instrumentType: "stock",
      instrumentTypeConfidence: "inferred",
      metadataReviewMessage: "Provider details available.",
      name: "HDFC Bank Limited",
      provider: "yahoo",
      quoteSourceId: "HDFCBANK.NS",
      sectorType: "financialServices",
      sectorTypeConfidence: "provider",
      sourceLabel: "Yahoo Finance",
      symbol: "HDFCBANK",
      ticker: "HDFCBANK.NS",
    };
    const searchAssetLookupResults = jest.fn().mockResolvedValue({
      failures: [],
      results: [duplicateResult],
    });
    const { getByLabelText, getByTestId, queryByTestId } = await render(
      <AddOpeningPositionForm
        searchAssetLookupResults={searchAssetLookupResults}
        store={store}
      />,
    );

    await fireEvent.changeText(getByLabelText("Search asset"), "HDFC Bank");
    await act(async () => {
      jest.advanceTimersByTime(400);
    });

    await waitFor(() => {
      expect(getByTestId("existing-asset-asset-hdfc")).toBeTruthy();
      expect(
        queryByTestId("asset-lookup-result-yahoo:HDFCBANK.NS"),
      ).toBeNull();
    });
  });

  it("moves through Asset, Confirm details, Position, and Review phases", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const {
      getByLabelText,
      getByTestId,
      getByText,
      queryByTestId,
    } = await render(
      <AddOpeningPositionForm store={store} />,
    );

    await openManualAssetEntry(getByTestId);
    await fireEvent.changeText(getByLabelText("Asset name"), "Reliance Industries");
    await fireEvent.changeText(getByLabelText("Symbol"), "RELIANCE");
    await fireEvent.changeText(getByLabelText("Ticker"), "RELIANCE.NS");
    await fireEvent.changeText(getByLabelText("Quote source ID"), "RELIANCE.NS");
    await fireEvent.press(getByText("Continue to confirm details"));

    expect(getByTestId("add-holding-phase-class")).toBeTruthy();
    expect(getByTestId("provider-metadata-review-copy")).toBeTruthy();
    expect(queryByTestId("add-holding-phase-asset")).toBeNull();

    await fireEvent.press(getByText("Continue to position"));
    expect(getByTestId("add-holding-phase-position")).toBeTruthy();

    await fireEvent.changeText(getByLabelText("Quantity"), "25");
    await fireEvent.changeText(getByLabelText("Average cost, in rupees"), "1450");
    await fireEvent.changeText(getByLabelText("Current price, in rupees"), "1678.25");
    await selectDate(getByTestId, "date-input", "2026-04-15");
    await fireEvent.press(getByText("Review and save"));

    expect(getByTestId("add-holding-phase-review")).toBeTruthy();
    expect(getByText("Review holding")).toBeTruthy();
    expect(getByTestId("derived-preview")).toBeTruthy();
    expect(getByTestId("derived-preview-card")).toBeTruthy();
    expect(getByTestId("review-position")).toBeTruthy();
    expect(getByTestId("review-edit-position")).toBeTruthy();
    expect(getByTestId("save-holding-button")).toBeTruthy();
    expect(getByText("Manual price")).toBeTruthy();
    expect(getByTestId("toggle-review-details").props.accessibilityState).toEqual({
      expanded: false,
    });
    expect(queryByTestId("review-identity")).toBeNull();
    expect(queryByTestId("review-classification")).toBeNull();

    await toggleReviewDetails(getByTestId);
    expect(getByTestId("toggle-review-details").props.accessibilityState).toEqual({
      expanded: true,
    });
    expect(getByTestId("review-identity")).toBeTruthy();
    expect(getByTestId("review-classification")).toBeTruthy();
    expect(getByTestId("review-edit-asset")).toBeTruthy();

    await fireEvent.press(getByTestId("review-edit-classification"));
    expect(getByTestId("add-holding-phase-class")).toBeTruthy();
    await fireEvent.press(getByText("Continue to position"));
    expect(getByLabelText("Quantity")).toHaveProp("value", "25");
  });

  it("hides optional position fields by default and retains them through collapse and reopen", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const { getByLabelText, getByTestId, getByText, queryByTestId } = await render(
      <AddOpeningPositionForm store={store} />,
    );

    await openManualConfirmDetails(getByLabelText, getByTestId, getByText);
    await fireEvent.press(getByText("Continue to position"));

    expect(getByTestId("date-input")).toBeTruthy();
    expect(getByTestId("toggle-position-options").props.accessibilityState).toEqual({
      expanded: false,
    });
    expect(queryByTestId("conviction-4")).toBeNull();
    expect(queryByTestId("intended-hold-days-input")).toBeNull();
    expect(queryByTestId("notes-input")).toBeNull();

    await togglePositionOptions(getByTestId);
    await fireEvent.press(getByTestId("conviction-4"));
    await fireEvent.changeText(getByLabelText("Planned holding period (days)"), "730");
    await fireEvent.changeText(getByLabelText("Note"), "Long-term plan");
    expect(getByTestId("date-input")).toBeTruthy();

    await togglePositionOptions(getByTestId);
    expect(queryByTestId("conviction-4")).toBeNull();
    expect(queryByTestId("intended-hold-days-input")).toBeNull();
    expect(queryByTestId("notes-input")).toBeNull();

    await togglePositionOptions(getByTestId);
    expect(getByTestId("conviction-4").props.accessibilityState).toEqual({
      selected: true,
    });
    expect(getByLabelText("Planned holding period (days)")).toHaveProp("value", "730");
    expect(getByLabelText("Note")).toHaveProp("value", "Long-term plan");
  });

  it("reveals optional fields for invalid optional values and saves corrected optional data", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const { getByLabelText, getByTestId, getByText, queryByTestId } = await render(
      <AddOpeningPositionForm store={store} />,
    );

    await openManualConfirmDetails(getByLabelText, getByTestId, getByText);
    await fireEvent.press(getByText("Continue to position"));
    await fireEvent.changeText(getByLabelText("Quantity"), "25");
    await fireEvent.changeText(getByLabelText("Average cost, in rupees"), "1450");
    await fireEvent.changeText(getByLabelText("Current price, in rupees"), "1678.25");
    await togglePositionOptions(getByTestId);
    await fireEvent.press(getByTestId("conviction-4"));
    await fireEvent.changeText(getByLabelText("Planned holding period (days)"), "0");
    await fireEvent.changeText(getByLabelText("Note"), "Corrected after review");
    await togglePositionOptions(getByTestId);

    await fireEvent.press(getByText("Review and save"));

    expect(getByTestId("add-holding-phase-position")).toBeTruthy();
    expect(getByTestId("toggle-position-options").props.accessibilityState).toEqual({
      expanded: true,
    });
    expect(getByTestId("intended-hold-days-input")).toBeTruthy();
    expect(getByText("Planned holding period must be whole days.")).toBeTruthy();

    // The error is spoken with the field it belongs to (#669).
    await fireEvent.changeText(
      getByLabelText("Planned holding period (days), Error: Planned holding period must be whole days."),
      "365",
    );
    await fireEvent.press(getByText("Review and save"));
    expect(getByTestId("derived-preview")).toBeTruthy();
    await toggleReviewDetails(getByTestId);
    expect(getByTestId("review-optional-details")).toBeTruthy();
    expect(getByText("Corrected after review")).toBeTruthy();
    expect(getByText("4 of 5")).toBeTruthy();
    expect(getByText("365 days")).toBeTruthy();

    await fireEvent.press(getByText("Save Holding"));

    await waitFor(() => {
      expect(store.getState().openingPositions).toHaveLength(1);
      expect(getByText("Opening position saved.")).toBeTruthy();
    });
    expect(store.getState().openingPositions[0]).toMatchObject({
      conviction: 4,
      intendedHoldDays: 365,
      notes: "Corrected after review",
      quantity: 25,
    });
    expect(queryByTestId("save-holding-button")).toBeNull();
  });

  it("omits the optional review section when every optional value is empty", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const { getByLabelText, getByTestId, getByText, queryByTestId } = await render(
      <AddOpeningPositionForm store={store} />,
    );

    await openManualConfirmDetails(getByLabelText, getByTestId, getByText);
    await fireEvent.press(getByText("Continue to position"));
    await fireEvent.changeText(getByLabelText("Quantity"), "2");
    await fireEvent.changeText(getByLabelText("Average cost, in rupees"), "100");
    await fireEvent.changeText(getByLabelText("Current price, in rupees"), "120");
    await fireEvent.press(getByText("I don't know"));
    await fireEvent.press(getByText("Review and save"));

    await toggleReviewDetails(getByTestId);
    expect(queryByTestId("review-optional-details")).toBeNull();
  });

  it("shows nonempty date and optional details in the review disclosure", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const { getByLabelText, getByTestId, getByText, queryByTestId } = await render(
      <AddOpeningPositionForm store={store} />,
    );

    await openManualConfirmDetails(getByLabelText, getByTestId, getByText);
    await fireEvent.press(getByText("Continue to position"));
    await fireEvent.changeText(getByLabelText("Quantity"), "2");
    await fireEvent.changeText(getByLabelText("Average cost, in rupees"), "100");
    await fireEvent.changeText(getByLabelText("Current price, in rupees"), "120");
    await togglePositionOptions(getByTestId);
    await fireEvent.press(getByTestId("conviction-3"));
    await fireEvent.changeText(getByLabelText("Planned holding period (days)"), "180");
    await fireEvent.changeText(getByLabelText("Note"), "Review note");
    await selectDate(getByTestId, "date-input", "2026-04-15");
    await fireEvent.press(getByText("Review and save"));

    expect(queryByTestId("review-identity")).toBeNull();
    await toggleReviewDetails(getByTestId);
    expect(getByTestId("review-optional-details")).toBeTruthy();
    expect(getByText("2026-04-15")).toBeTruthy();
    expect(getByText("Review note")).toBeTruthy();
    expect(getByText("3 of 5")).toBeTruthy();
    expect(getByText("180 days")).toBeTruthy();
  });

  it("allows returning to completed phases before saving", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const { getByLabelText, getByTestId, getByText } = await render(
      <AddOpeningPositionForm store={store} />,
    );

    await openManualAssetEntry(getByTestId);
    await fireEvent.changeText(getByLabelText("Asset name"), "Reliance Industries");
    await fireEvent.changeText(getByLabelText("Symbol"), "RELIANCE");
    await fireEvent.changeText(getByLabelText("Ticker"), "RELIANCE.NS");
    await fireEvent.changeText(getByLabelText("Quote source ID"), "RELIANCE.NS");
    await fireEvent.press(getByText("Continue to confirm details"));
    await fireEvent.press(getByText("Continue to position"));
    await fireEvent.press(getByText("Back"));

    expect(getByTestId("add-holding-phase-class")).toBeTruthy();

    await fireEvent.press(getByTestId("add-holding-step-asset"));

    expect(getByTestId("add-holding-phase-asset")).toBeTruthy();
    expect(getByLabelText("Asset name")).toHaveProp(
      "value",
      "Reliance Industries",
    );
  });

  it("creates a manual asset and persists a reviewed opening position", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().updatePreferences({ displayMode: "minimal" });
    const { getByLabelText, getByTestId, getByText } = await render(
      <AddOpeningPositionForm store={store} />,
    );

    expect(getByTestId("add-holding-screen")).toBeTruthy();
    await openManualAssetEntry(getByTestId);
    expect(getByTestId("asset-input")).toBeTruthy();
    expect(getByTestId("symbol-input")).toBeTruthy();
    expect(getByTestId("ticker-input")).toBeTruthy();
    expect(getByTestId("quote-source-id-input")).toBeTruthy();
    await fireEvent.changeText(getByLabelText("Asset name"), "Reliance Industries");
    await fireEvent.changeText(getByLabelText("Symbol"), "RELIANCE");
    await fireEvent.changeText(getByLabelText("Ticker"), "RELIANCE.NS");
    await fireEvent.changeText(getByLabelText("Quote source ID"), "RELIANCE.NS");
    await fireEvent.press(getByText("Continue to confirm details"));

    expect(getByTestId("asset-class-stock")).toBeTruthy();
    expect(getByTestId("instrument-type-picker")).toBeTruthy();
    expect(getByTestId("sector-type-picker")).toBeTruthy();

    await selectOption(getByTestId, "sector-type", "energy");
    await fireEvent.press(getByText("Continue to position"));

    expect(getByTestId("quantity-input")).toBeTruthy();
    expect(getByTestId("average-cost-input")).toBeTruthy();
    expect(getByTestId("price-input")).toBeTruthy();
    expect(getByTestId("date-input")).toBeTruthy();
    expect(getByTestId("review-holding-button")).toBeTruthy();

    await fireEvent.changeText(getByLabelText("Quantity"), "25");
    await fireEvent.changeText(getByLabelText("Average cost, in rupees"), "1450");
    await fireEvent.changeText(getByLabelText("Current price, in rupees"), "1678.25");
    await selectDate(getByTestId, "date-input", "2026-04-15");
    await togglePositionOptions(getByTestId);
    await fireEvent.press(getByTestId("conviction-4"));
    await fireEvent.changeText(getByLabelText("Note"), "Excel opening position");

    await fireEvent.press(getByText("Review and save"));
    expect(getByTestId("derived-preview")).toBeTruthy();
    expect(getByText("₹36,250.00")).toBeTruthy();
    expect(getByText("₹41,956.25")).toBeTruthy();
    expect(getByText("+₹5,706.25")).toBeTruthy();
    expect(
      StyleSheet.flatten(getByTestId("derived-preview-pnl").props.style),
    ).toMatchObject({
      color: colors.profit,
      fontWeight: typography.weights.medium,
    });
    expect(
      StyleSheet.flatten(getByTestId("derived-preview-pnl-percent").props.style),
    ).toMatchObject({
      color: colors.profit,
      fontWeight: typography.weights.medium,
    });
    expect(getByText("Cash impact")).toBeTruthy();
    expect(
      getByText(
        "No cash movement. Opening positions are existing holdings funded outside CogVest.",
      ),
    ).toBeTruthy();
    expect(getByTestId("save-holding-button")).toBeTruthy();

    await fireEvent.press(getByText("Save Holding"));

    await waitFor(() => {
      expect(store.getState().assets).toHaveLength(1);
      expect(store.getState().openingPositions).toHaveLength(1);
    });

    expect(store.getState().assets[0]).toMatchObject({
      assetClass: "stock",
      instrumentType: "stock",
      name: "Reliance Industries",
      quoteSourceId: "RELIANCE.NS",
      sectorType: "energy",
      symbol: "RELIANCE",
      ticker: "RELIANCE.NS",
    });
    expect(store.getState().openingPositions[0]).toMatchObject({
      assetId: store.getState().assets[0].id,
      averageCostPrice: 1450,
      conviction: 4,
      manualValuation: {
        currency: "INR",
        price: 1678.25,
        provenance: "user",
        source: "manual",
      },
      notes: "Excel opening position",
      quantity: 25,
    });
    expect(store.getState().trades).toEqual([]);
    expect(store.getState().quoteCache).toEqual({});
    expect(Haptics.notificationAsync).toHaveBeenCalledWith("success");
    expect(getByText("Opening position saved.")).toBeTruthy();
    expect(getByTestId("view-holding-button")).toBeTruthy();
    expect(getByTestId("add-another-holding-button")).toBeTruthy();
  });

  it.each([
    {
      assetClass: "stock" as const,
      expectedSectorType: "energy" as const,
      instrumentType: "stock" as const,
    },
    {
      assetClass: "etf" as const,
      expectedSectorType: "diversified" as const,
      instrumentType: "etf" as const,
    },
  ])(
    "persists the $assetClass class, instrument, and financial records",
    async ({ assetClass, expectedSectorType, instrumentType }) => {
      const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
      const { getByLabelText, getByTestId, getByText } = await render(
        <AddOpeningPositionForm store={store} />,
      );

      await openManualConfirmDetails(getByLabelText, getByTestId, getByText);
      await fireEvent.press(getByTestId(`asset-class-${assetClass}`));
      await selectOption(getByTestId, "instrument-type", instrumentType);
      if (assetClass === "stock") {
        await selectOption(getByTestId, "sector-type", "energy");
      }
      await fireEvent.press(getByText("Continue to position"));
      await fireEvent.changeText(getByLabelText("Quantity"), "25");
      await fireEvent.changeText(getByLabelText("Average cost, in rupees"), "1450");
      await fireEvent.changeText(getByLabelText("Current price, in rupees"), "1678.25");
      await selectDate(getByTestId, "date-input", "2026-04-15");
      await fireEvent.press(getByText("Review and save"));
      await fireEvent.press(getByText("Save Holding"));

      await waitFor(() => {
        expect(store.getState().assets).toHaveLength(1);
        expect(store.getState().openingPositions).toHaveLength(1);
      });

      const savedAsset = store.getState().assets[0]!;
      const savedPosition = store.getState().openingPositions[0]!;
      expect(savedAsset).toMatchObject({
        assetClass,
        exchange: "NSE",
        instrumentType,
        sectorType: expectedSectorType,
      });
      expect(savedPosition).toMatchObject({
        assetId: savedAsset.id,
        averageCostPrice: 1450,
        date: "2026-04-15",
        manualValuation: {
          currency: "INR",
          price: 1678.25,
          provenance: "user",
          source: "manual",
        },
        quantity: 25,
      });
      expect(store.getState().trades).toEqual([]);
      expect(store.getState().quoteCache).toEqual({});
    },
  );

  it("takes a saved asset straight to Position, in three steps (#904)", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const savedAssetId = "asset-hdfc-bank";
    store.getState().addAsset({
      assetClass: "stock",
      currency: "INR",
      exchange: "NSE",
      id: savedAssetId,
      instrumentType: "stock",
      name: "HDFC Bank",
      quoteSourceId: "HDFCBANK.NS",
      sectorType: "other",
      symbol: "HDFCBANK",
      ticker: "HDFCBANK.NS",
    });
    const { getByLabelText, getByTestId, getByText } = await render(
      <AddOpeningPositionForm store={store} />,
    );

    await fireEvent.press(getByTestId(`existing-asset-${savedAssetId}`));
    expect(getByTestId("selected-asset-summary")).toBeTruthy();
    expect(getByTestId("add-holding-step-asset").props.accessibilityValue.text).toBe("Step 1 of 3: Choose asset");

    await fireEvent.press(getByText("Continue to position"));
    expect(getByLabelText("Position, step 2 of 3")).toBeTruthy();
    expect(() => getByLabelText(/Confirm details, step/u)).toThrow();
    await fireEvent.changeText(getByLabelText("Quantity"), "25");
    await fireEvent.changeText(getByLabelText("Average cost, in rupees"), "1450");
    await fireEvent.changeText(getByLabelText("Current price, in rupees"), "1678.25");
    await selectDate(getByTestId, "date-input", "2026-04-15");

    await fireEvent.press(getByText("Review and save"));
    expect(getByTestId("derived-preview")).toBeTruthy();
    await fireEvent.press(getByText("Save Holding"));

    await waitFor(() => {
      expect(store.getState().openingPositions).toHaveLength(1);
    });

    const savedPosition = store.getState().openingPositions[0];
    const editedAsset = store
      .getState()
      .assets.find((asset) => asset.id === savedPosition?.assetId);

    expect(store.getState().assets).toHaveLength(1);
    expect(savedPosition?.assetId).toBe(savedAssetId);
    expect(editedAsset).toMatchObject({
      name: "HDFC Bank",
      sectorType: "other",
      symbol: "HDFCBANK",
      ticker: "HDFCBANK.NS",
    });
    expect(store.getState().assets[0]).toMatchObject({
      id: savedAssetId,
      sectorType: "other",
    });
  });

  it("offers explicit completion actions after saving", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const onComplete = jest.fn();
    const { getByLabelText, getByTestId, getByText, queryByTestId } = await render(
      <AddOpeningPositionForm onComplete={onComplete} store={store} />,
    );

    await openManualAssetEntry(getByTestId);
    await fireEvent.changeText(getByLabelText("Asset name"), "Reliance Industries");
    await fireEvent.changeText(getByLabelText("Symbol"), "RELIANCE");
    await fireEvent.changeText(getByLabelText("Ticker"), "RELIANCE.NS");
    await fireEvent.press(getByText("Continue to confirm details"));
    await fireEvent.press(getByText("Continue to position"));
    await fireEvent.changeText(getByLabelText("Quantity"), "2");
    await fireEvent.changeText(getByLabelText("Average cost, in rupees"), "100");
    await fireEvent.changeText(getByLabelText("Current price, in rupees"), "120");
    await fireEvent.press(getByLabelText("First purchase date unknown"));
    await fireEvent.press(getByText("Review and save"));
    await fireEvent.press(getByText("Save Holding"));

    await waitFor(() => {
      expect(getByTestId("holding-save-complete")).toBeTruthy();
    });
    expect(onComplete).not.toHaveBeenCalled();
    expect(queryByTestId("save-holding-button")).toBeNull();

    await fireEvent.press(getByTestId("view-holding-button"));
    expect(onComplete).toHaveBeenCalledWith(store.getState().assets[0].id);

    await fireEvent.press(getByTestId("add-another-holding-button"));

    expect(getByTestId("add-holding-phase-asset")).toBeTruthy();
    expect(queryByTestId("manual-asset-fields")).toBeNull();
    expect(queryByTestId("holding-save-complete")).toBeNull();
  });

  it("uses the simplified quick-setup flow and saves immediately for the chosen action", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const onQuickSetupItemSaved = jest.fn();
    const { getByLabelText, getByTestId, getByText, queryByTestId } = await render(
      <AddOpeningPositionForm
        onQuickSetupItemSaved={onQuickSetupItemSaved}
        quickSetup
        store={store}
      />,
    );

    expect(getByText("Set up portfolio")).toBeTruthy();
    expect(queryByTestId("add-holding-step-class")).toBeNull();
    await openManualAssetEntry(getByTestId);
    await fireEvent.changeText(getByLabelText("Asset name"), "Reliance Industries");
    await fireEvent.changeText(getByLabelText("Symbol"), "RELIANCE");
    await fireEvent.changeText(getByLabelText("Ticker"), "RELIANCE.NS");
    await fireEvent.press(getByText("Continue to position"));

    expect(getByTestId("add-holding-phase-position")).toBeTruthy();
    expect(queryByTestId("conviction-1")).toBeNull();
    expect(queryByTestId("notes-input")).toBeNull();
    await fireEvent.changeText(getByLabelText("Quantity"), "2");
    await fireEvent.changeText(getByLabelText("Average cost, in rupees"), "100");
    await fireEvent.press(getByLabelText("First purchase date unknown"));
    await fireEvent.press(getByText("Review and save"));
    await fireEvent.press(getByTestId("quick-setup-save-add-next"));

    await waitFor(() => {
      expect(store.getState().openingPositions).toHaveLength(1);
      expect(onQuickSetupItemSaved).toHaveBeenCalledWith(
        expect.objectContaining({ status: "applied" }),
        "addNext",
      );
    });
    expect(getByTestId("add-holding-phase-asset")).toBeTruthy();
  });

  it("explains that only unfinished quick-setup input is discarded on exit", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const onCancel = jest.fn();
    const { getByLabelText, getByTestId, getByText } = await render(
      <AddOpeningPositionForm onCancel={onCancel} quickSetup store={store} />,
    );

    await openManualAssetEntry(getByTestId);
    await fireEvent.changeText(getByLabelText("Asset name"), "Draft holding");
    await fireEvent.press(getByLabelText("Exit portfolio setup"));

    expect(getByText("Leave portfolio setup?")).toBeTruthy();
    expect(
      getByText(
        "Confirmed holdings are already saved. Unfinished details on this screen will be discarded.",
      ),
    ).toBeTruthy();
    expect(onCancel).not.toHaveBeenCalled();

    await fireEvent.press(getByTestId("quick-setup-confirm-exit"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(store.getState().assets).toHaveLength(0);
    expect(store.getState().openingPositions).toHaveLength(0);
  });

  it("guards an unfinished quick-setup draft from Android system back", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const onCancel = jest.fn();
    let hardwareBack: (() => boolean | null | undefined) | undefined;
    const backHandlerSpy = jest
      .spyOn(BackHandler, "addEventListener")
      .mockImplementation((_event, handler) => {
        hardwareBack = () => handler(backPress);
        return { remove: jest.fn() };
      });
    const { getByLabelText, getByTestId, getByText } = await render(
      <AddOpeningPositionForm onCancel={onCancel} quickSetup store={store} />,
    );

    await openManualAssetEntry(getByTestId);
    await fireEvent.changeText(getByLabelText("Asset name"), "Draft holding");
    await act(() => {
      expect(hardwareBack?.()).toBe(true);
    });

    expect(getByText("Leave portfolio setup?")).toBeTruthy();
    expect(onCancel).not.toHaveBeenCalled();
    backHandlerSpy.mockRestore();
  });

  it("does not register the setup back guard while its route is unfocused", async () => {
    const backHandlerSpy = jest.spyOn(BackHandler, "addEventListener");

    await render(
      <AddOpeningPositionForm
        hardwareBackEnabled={false}
        onCancel={jest.fn()}
        quickSetup
        store={createPortfolioStore({ storage: createMemoryJsonStorage() })}
      />,
    );

    expect(backHandlerSpy).not.toHaveBeenCalled();
    backHandlerSpy.mockRestore();
  });

  it("prefills and explicitly updates one safe aggregate opening position", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const assetId = "asset-hdfc";
    store.getState().addAsset({
      assetClass: "stock",
      currency: "INR",
      exchange: "NSE",
      id: assetId,
      instrumentType: "stock",
      name: "HDFC Bank",
      quoteSourceId: "HDFCBANK.NS",
      sectorType: "financialServices",
      symbol: "HDFCBANK",
      ticker: "HDFCBANK.NS",
    });
    store.getState().addOpeningPosition({
      assetId,
      averageCostPrice: 100,
      date: null,
      id: "opening-hdfc",
      conviction: 4,
      intendedHoldDays: 730,
      measuredAsOf: "2026-04-22",
      notes: "Long-term opening position",
      quantity: 2,
    });
    const { getByLabelText, getByTestId, getByText } = await render(
      <AddOpeningPositionForm quickSetup store={store} />,
    );

    await fireEvent.press(getByTestId(`existing-asset-${assetId}`));
    expect(getByTestId("quick-setup-duplicate-update")).toBeTruthy();
    await fireEvent.press(getByText("Continue to position"));
    expect(getByLabelText("Quantity").props.value).toBe("2");
    await fireEvent.changeText(getByLabelText("Quantity"), "3");
    await fireEvent.press(getByText("Review and save"));
    await fireEvent.press(getByTestId("quick-setup-save-finish"));

    await waitFor(() => {
      expect(store.getState().openingPositions).toHaveLength(1);
      expect(store.getState().openingPositions[0]).toMatchObject({
        id: "opening-hdfc",
        conviction: 4,
        intendedHoldDays: 730,
        measuredAsOf: "2026-04-22",
        notes: "Long-term opening position",
        quantity: 3,
      });
    });
  });

  it("rechecks manual identity and prefills a safe existing aggregate", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addAsset({
      assetClass: "stock",
      currency: "INR",
      exchange: "NSE",
      id: "asset-manual-existing",
      instrumentType: "stock",
      name: "Reliance Industries",
      sectorType: "energy",
      symbol: "RELIANCE",
      ticker: "RELIANCE.NS",
    });
    store.getState().addOpeningPosition({
      assetId: "asset-manual-existing",
      averageCostPrice: 100,
      date: null,
      id: "opening-manual-existing",
      quantity: 2,
    });
    const { getByLabelText, getByTestId, getByText, queryByTestId } = await render(
      <AddOpeningPositionForm quickSetup store={store} />,
    );

    await openManualAssetEntry(getByTestId);
    await fireEvent.changeText(getByLabelText("Asset name"), "Reliance Industries");
    await fireEvent.changeText(getByLabelText("Symbol"), "RELIANCE");
    await fireEvent.changeText(getByLabelText("Ticker"), "RELIANCE.NS");
    await fireEvent.press(getByText("Continue to position"));

    expect(getByTestId("quick-setup-duplicate-update")).toBeTruthy();
    expect(queryByTestId("add-holding-phase-position")).toBeNull();
    await fireEvent.press(getByText("Continue to position"));
    expect(getByLabelText("Quantity").props.value).toBe("2");
  });

  it("rechecks a provider selection when the same asset is saved during lookup", async () => {
    jest.useFakeTimers();
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const result: AssetLookupResult = {
      assetClass: "stock",
      currency: "INR",
      exchange: "NSE",
      id: "yahoo:HDFCBANK.NS",
      instrumentType: "stock",
      instrumentTypeConfidence: "provider",
      metadataReviewMessage: "Provider details available.",
      name: "HDFC Bank",
      provider: "yahoo",
      quoteSourceId: "HDFCBANK.NS",
      sectorType: "financialServices",
      sectorTypeConfidence: "provider",
      sourceLabel: "Yahoo Finance",
      symbol: "HDFCBANK",
      ticker: "HDFCBANK.NS",
    };
    const searchAssetLookupResults = jest.fn().mockResolvedValue({
      failures: [],
      results: [result],
    });
    const { getByLabelText, getByTestId } = await render(
      <AddOpeningPositionForm
        quickSetup
        searchAssetLookupResults={searchAssetLookupResults}
        store={store}
      />,
    );

    await fireEvent.changeText(getByLabelText("Search asset"), "hdfc");
    await act(async () => {
      jest.advanceTimersByTime(400);
    });
    await waitFor(() => {
      expect(getByTestId(`asset-lookup-result-${result.id}`)).toBeTruthy();
    });
    await act(() => {
      store.getState().addAsset({
        assetClass: "stock",
        currency: "INR",
        exchange: "NSE",
        id: "asset-race-hdfc",
        instrumentType: "stock",
        name: "HDFC Bank",
        sectorType: "financialServices",
        symbol: "HDFCBANK",
        ticker: "HDFCBANK.NS",
      });
      store.getState().addOpeningPosition({
        assetId: "asset-race-hdfc",
        averageCostPrice: 100,
        date: null,
        id: "opening-race-hdfc",
        quantity: 2,
      });
    });
    await fireEvent.press(getByTestId("existing-asset-asset-race-hdfc"));

    expect(getByTestId("quick-setup-duplicate-update")).toBeTruthy();
  });

  it("blocks quick-setup overwrite when an asset has transaction history", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const assetId = "asset-history";
    store.getState().addAsset({
      assetClass: "stock",
      currency: "INR",
      exchange: "NSE",
      id: assetId,
      name: "History Asset",
      symbol: "HISTORY",
      ticker: "HISTORY.NS",
    });
    store.getState().addTrade({
      assetId,
      date: "2026-01-10",
      id: "trade-history",
      pricePerUnit: 100,
      quantity: 1,
      totalValue: 100,
      type: "buy",
    });
    const { getByTestId, getByText, queryByTestId } = await render(
      <AddOpeningPositionForm quickSetup store={store} />,
    );

    await fireEvent.press(getByTestId(`existing-asset-${assetId}`));

    expect(getByTestId("quick-setup-duplicate-blocked")).toBeTruthy();
    await fireEvent.press(getByText("Continue to position"));
    expect(queryByTestId("add-holding-phase-position")).toBeNull();
  });

  it("ignores repeated save presses while the holding command is completing", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const onCancel = jest.fn();
    let hardwareBack: (() => boolean | null | undefined) | undefined;
    const spy = jest.spyOn(BackHandler, "addEventListener").mockImplementation((_event, handler) => {
      hardwareBack = () => handler(backPress);
      return { remove: jest.fn() };
    });
    let finishHaptics: (() => void) | undefined;

    jest.mocked(Haptics.notificationAsync).mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finishHaptics = resolve;
      }),
    );
    const screen = await render(
      <AddOpeningPositionForm
        initialVisualQaState="review"
        onCancel={onCancel}
        store={store}
      />,
    );
    const { getByTestId, getByText } = screen;

    const save = getPressHandler(screen, "save-holding-button");
    await act(() => {
      save();
      save();
    });

    expect(store.getState().assets).toHaveLength(1);
    expect(store.getState().openingPositions).toHaveLength(1);
    expect(getByText("Saving...")).toBeTruthy();
    await act(() => { expect(hardwareBack?.()).toBe(true); });
    await fireEvent.press(getByTestId("add-holding-exit"));
    expect(getByTestId("add-holding-phase-review")).toBeTruthy();
    expect(onCancel).not.toHaveBeenCalled();

    finishHaptics?.();

    await waitFor(() => {
      expect(getByText("Opening position saved.")).toBeTruthy();
    });
    expect(store.getState().openingPositions).toHaveLength(1);
    await act(() => { expect(hardwareBack?.()).toBe(true); });
    expect(onCancel).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it("persists a manual valuation without depending on optional quote caching", async () => {
    const storage = createMemoryJsonStorage();
    const store = createPortfolioStore({ storage });
    const originalSetItem = storage.setItem;

    storage.setItem = (key, value) => {
      if (key === quoteCacheStorageKey) {
        throw new Error("simulated quote cache failure");
      }

      originalSetItem(key, value);
    };
    const { getByTestId, getByText } = await render(
      <AddOpeningPositionForm
        initialVisualQaState="review"
        store={store}
      />,
    );

    await fireEvent.press(getByTestId("save-holding-button"));

    await waitFor(() => {
      expect(
        getByText("Opening position saved."),
      ).toBeTruthy();
    });
    expect(store.getState().openingPositions).toHaveLength(1);
    expect(store.getState().quoteCache).toEqual({});
  });

  it("creates a non-PPF debt opening position without trade records", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const { getByLabelText, getByTestId, getByText, queryByTestId } = await render(
      <AddOpeningPositionForm store={store} />,
    );

    await openManualAssetEntry(getByTestId);
    await fireEvent.changeText(getByLabelText("Asset name"), "Sovereign Gold Bond");
    await fireEvent.changeText(getByLabelText("Symbol"), "SGB");
    await fireEvent.changeText(getByLabelText("Ticker"), "SGB");
    await fireEvent.changeText(getByLabelText("Quote source ID"), "SGB");
    await fireEvent.press(getByText("Continue to confirm details"));
    await fireEvent.press(getByTestId("asset-class-debt"));
    expect(queryByTestId("sector-type-picker")).toBeNull();
    expect(getByTestId("sector-not-applicable")).toBeTruthy();
    await selectOption(getByTestId, "instrument-type", "bond");
    await fireEvent.press(getByText("Continue to position"));
    await fireEvent.changeText(getByLabelText("Quantity"), "10");
    await fireEvent.changeText(getByLabelText("Average cost, in rupees"), "5300");
    await fireEvent.changeText(getByLabelText("Current price, in rupees"), "5711");
    await selectDate(getByTestId, "date-input", "2026-04-15");

    await fireEvent.press(getByText("Review and save"));
    await fireEvent.press(getByText("Save Holding"));

    await waitFor(() => {
      expect(store.getState().openingPositions).toHaveLength(1);
    });

    expect(store.getState().assets[0]?.assetClass).toBe("debt");
    expect(store.getState().assets[0]?.instrumentType).toBe("bond");
    expect(store.getState().assets[0]?.sectorType).toBe("fixedIncome");
    expect(store.getState().trades).toEqual([]);
  });

  it("creates a crypto opening position with a case-sensitive quote source", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const { getByLabelText, getByTestId, getByText } = await render(
      <AddOpeningPositionForm store={store} />,
    );

    await openManualAssetEntry(getByTestId);
    await fireEvent.changeText(getByLabelText("Asset name"), "Bitcoin");
    await fireEvent.changeText(getByLabelText("Symbol"), "BTC");
    await fireEvent.changeText(getByLabelText("Ticker"), "bitcoin");
    await fireEvent.changeText(getByLabelText("Quote source ID"), "bitcoin");
    await fireEvent.press(getByText("Continue to confirm details"));
    await fireEvent.press(getByTestId("asset-class-crypto"));
    await fireEvent.press(getByText("Continue to position"));
    await fireEvent.changeText(getByLabelText("Quantity"), "0.05");
    await fireEvent.changeText(getByLabelText("Average cost, in rupees"), "5000000");
    await fireEvent.changeText(getByLabelText("Current price, in rupees"), "5800000");
    await selectDate(getByTestId, "date-input", "2026-04-15");

    await fireEvent.press(getByText("Review and save"));
    await fireEvent.press(getByText("Save Holding"));

    await waitFor(() => {
      expect(store.getState().openingPositions).toHaveLength(1);
    });

    expect(store.getState().assets[0]).toMatchObject({
      assetClass: "crypto",
      exchange: "CRYPTO",
      instrumentType: "crypto",
      quoteSourceId: "bitcoin",
      sectorType: "digitalAsset",
      ticker: "bitcoin",
    });
  });

  it("autofills asset metadata and current price from a selected lookup result", async () => {
    jest.useFakeTimers();
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const lookupResult: AssetLookupResult = {
      assetClass: "stock",
      currency: "INR",
      exchange: "NSE",
      id: "yahoo:HDFCBANK.NS",
      instrumentType: "stock",
      instrumentTypeConfidence: "inferred",
      metadataReviewMessage: "Sector needs review. Yahoo did not provide a sector.",
      name: "HDFC Bank Limited",
      provider: "yahoo",
      quoteSourceId: "HDFCBANK.NS",
      sectorType: "other",
      sectorTypeConfidence: "reviewRequired",
      sourceLabel: "Yahoo Finance",
      symbol: "HDFCBANK",
      ticker: "HDFCBANK.NS",
    };
    const searchAssetLookupResults = jest.fn().mockResolvedValue({
      failures: [],
      results: [lookupResult],
    });
    const resolveQuote = jest.fn().mockImplementation(({ asset }) =>
      Promise.resolve({
        ok: true,
        quote: {
          assetId: asset.id,
          asOf: "2026-05-10T10:00:00.000Z",
          currency: "INR",
          price: 1678.25,
          source: "yahoo",
        },
      }),
    );
    const {
      getByLabelText,
      getByTestId,
      getByText,
      queryByTestId,
    } = await render(
      <AddOpeningPositionForm
        resolveQuote={resolveQuote}
        searchAssetLookupResults={searchAssetLookupResults}
        store={store}
      />,
    );

    await fireEvent.changeText(getByLabelText("Search asset"), "hdfc bank");
    await act(async () => {
      jest.advanceTimersByTime(400);
    });

    await waitFor(() => {
      expect(getByText("HDFC Bank Limited")).toBeTruthy();
    });
    expect(getByTestId("asset-lookup-results")).toBeTruthy();

    await fireEvent.press(getByTestId("asset-lookup-result-yahoo:HDFCBANK.NS"));

    await waitFor(() => {
      expect(getByTestId("selected-asset-summary")).toBeTruthy();
    });
    expect(getByText("HDFC Bank Limited")).toBeTruthy();
    expect(
      getByText("HDFCBANK • HDFCBANK.NS • Yahoo Finance suggestion"),
    ).toBeTruthy();
    expect(queryByTestId("asset-lookup-results")).toBeNull();
    expect(queryByTestId("manual-asset-fields")).toBeNull();
    expect(getByText("Live price autofilled from Yahoo Finance.")).toBeTruthy();
    await fireEvent.press(getByText("Continue to confirm details"));
    expect(getByTestId("add-holding-step-class")).toBeTruthy();
    expect(getByTestId("provider-metadata-review-copy")).toBeTruthy();
    await fireEvent.press(getByText("Continue to position"));
    expect(getByLabelText("Current price, in rupees")).toHaveProp("value", "1678.25");
    await fireEvent.changeText(getByLabelText("Quantity"), "25");
    await fireEvent.changeText(getByLabelText("Average cost, in rupees"), "1450");
    await fireEvent.changeText(getByLabelText("Current price, in rupees"), "1700");
    await selectDate(getByTestId, "date-input", "2026-04-15");
    await fireEvent.press(getByText("Review and save"));

    expect(
      getByText("Manual price • Yahoo Finance identity"),
    ).toBeTruthy();
  });

  it.each([
    ["yahoo", "Saved live quote • Yahoo Finance"],
    ["manual", "Saved manual price"],
  ] as const)(
    "shows %s provenance for a saved asset quote",
    async (source, expectedLabel) => {
      const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
      const asset = {
        assetClass: "stock" as const,
        currency: "INR" as const,
        exchange: "NSE" as const,
        id: `saved-${source}`,
        instrumentType: "stock" as const,
        name: "Saved HDFC Bank",
        quoteSourceId: "HDFCBANK.NS",
        sectorType: "financialServices" as const,
        symbol: "HDFCBANK",
        ticker: "HDFCBANK.NS",
      };

      store.getState().addAsset(asset);
      store.getState().upsertQuote({
        assetId: asset.id,
        asOf: "2026-07-26T10:00:00.000Z",
        currency: "INR",
        price: 1678.25,
        source,
      });
      const { getByLabelText, getByTestId, getByText } = await render(
        <AddOpeningPositionForm store={store} />,
      );

      await fireEvent.press(getByTestId(`existing-asset-${asset.id}`));
      await fireEvent.press(getByText("Continue to position"));
      await fireEvent.changeText(getByLabelText("Quantity"), "25");
      await fireEvent.changeText(getByLabelText("Average cost, in rupees"), "1450");
      await selectDate(getByTestId, "date-input", "2026-04-15");
      await fireEvent.press(getByText("Review and save"));

      expect(getByText(expectedLabel)).toBeTruthy();
    },
  );

  it("shows the cached Yahoo quote as Current price for a saved asset review", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const asset = {
      assetClass: "stock" as const,
      currency: "INR" as const,
      exchange: "NSE" as const,
      id: "saved-yahoo-review",
      instrumentType: "stock" as const,
      name: "Saved HDFC Bank",
      quoteSourceId: "HDFCBANK.NS",
      sectorType: "financialServices" as const,
      symbol: "HDFCBANK",
      ticker: "HDFCBANK.NS",
    };

    store.getState().addAsset(asset);
    store.getState().upsertQuote({
      assetId: asset.id,
      asOf: "2026-07-26T10:00:00.000Z",
      currency: "INR",
      price: 1678.25,
      source: "yahoo",
    });

    const { getByLabelText, getByTestId, getByText } = await render(
      <AddOpeningPositionForm store={store} />,
    );

    await fireEvent.press(getByTestId(`existing-asset-${asset.id}`));
    await fireEvent.press(getByText("Continue to position"));
    await fireEvent.changeText(getByLabelText("Quantity"), "25");
    await fireEvent.changeText(getByLabelText("Average cost, in rupees"), "1450");
    await fireEvent.press(getByText("Review and save"));

    const reviewPosition = getByTestId("review-position");
    expect(within(reviewPosition).getByText("₹1,678.25")).toBeTruthy();
    expect(within(reviewPosition).queryByText("Valuation pending")).toBeNull();
  });

  it("lets the user change a selected lookup asset before continuing", async () => {
    jest.useFakeTimers();
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const lookupResult: AssetLookupResult = {
      assetClass: "stock",
      currency: "INR",
      exchange: "NSE",
      id: "yahoo:HDFCBANK.NS",
      instrumentType: "stock",
      instrumentTypeConfidence: "inferred",
      metadataReviewMessage: "Sector needs review. Yahoo did not provide a sector.",
      name: "HDFC Bank Limited",
      provider: "yahoo",
      quoteSourceId: "HDFCBANK.NS",
      sectorType: "other",
      sectorTypeConfidence: "reviewRequired",
      sourceLabel: "Yahoo Finance",
      symbol: "HDFCBANK",
      ticker: "HDFCBANK.NS",
    };
    const searchAssetLookupResults = jest.fn().mockResolvedValue({
      failures: [],
      results: [lookupResult],
    });
    const resolveQuote = jest.fn().mockResolvedValue({
      ok: true,
      quote: {
        assetId: "asset-id",
        asOf: "2026-05-10T10:00:00.000Z",
        currency: "INR",
        price: 1678.25,
        source: "yahoo",
      },
    });
    const { getByLabelText, getByTestId, queryByTestId } = await render(
      <AddOpeningPositionForm
        resolveQuote={resolveQuote}
        searchAssetLookupResults={searchAssetLookupResults}
        store={store}
      />,
    );

    await fireEvent.changeText(getByLabelText("Search asset"), "hdfc bank");
    await act(async () => {
      jest.advanceTimersByTime(400);
    });

    await waitFor(() => {
      expect(getByTestId("asset-lookup-result-yahoo:HDFCBANK.NS")).toBeTruthy();
    });

    await fireEvent.press(getByTestId("asset-lookup-result-yahoo:HDFCBANK.NS"));

    await waitFor(() => {
      expect(getByTestId("selected-asset-summary")).toBeTruthy();
    });

    expect(getByTestId("selected-asset-change")).toHaveStyle({
      minHeight: interaction.minimumTouchTarget,
      minWidth: interaction.minimumTouchTarget,
    });
    expect(getByTestId("selected-asset-change").props.accessibilityLabel).toBe(
      "Change selected asset",
    );

    await fireEvent.press(getByTestId("selected-asset-change"));

    expect(queryByTestId("selected-asset-summary")).toBeNull();
    expect(getByTestId("asset-lookup-input")).toBeTruthy();
  });

  it("shows review-required metadata hints for low-confidence lookup fields", async () => {
    jest.useFakeTimers();
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const lookupResult: AssetLookupResult = {
      assetClass: "stock",
      currency: "INR",
      exchange: "NSE",
      id: "yahoo:HDFCBANK.NS",
      instrumentType: "stock",
      instrumentTypeConfidence: "reviewRequired",
      metadataReviewMessage:
        "Instrument type and sector need review. Yahoo did not provide enough detail.",
      name: "HDFC Bank Limited",
      provider: "yahoo",
      quoteSourceId: "HDFCBANK.NS",
      sectorType: "other",
      sectorTypeConfidence: "reviewRequired",
      sourceLabel: "Yahoo Finance",
      symbol: "HDFCBANK",
      ticker: "HDFCBANK.NS",
    };
    const searchAssetLookupResults = jest.fn().mockResolvedValue({
      failures: [],
      results: [lookupResult],
    });
    const resolveQuote = jest.fn().mockResolvedValue({
      ok: true,
      quote: {
        assetId: "asset-id",
        asOf: "2026-05-10T10:00:00.000Z",
        currency: "INR",
        price: 1678.25,
        source: "yahoo",
      },
    });
    const { getByLabelText, getByTestId, getByText } = await render(
      <AddOpeningPositionForm
        resolveQuote={resolveQuote}
        searchAssetLookupResults={searchAssetLookupResults}
        store={store}
      />,
    );

    await fireEvent.changeText(getByLabelText("Search asset"), "hdfc bank");
    await act(async () => {
      jest.advanceTimersByTime(400);
    });
    await waitFor(() => {
      expect(getByTestId("asset-lookup-result-yahoo:HDFCBANK.NS")).toBeTruthy();
    });
    await fireEvent.press(getByTestId("asset-lookup-result-yahoo:HDFCBANK.NS"));
    await waitFor(() => {
      expect(getByTestId("selected-asset-summary")).toBeTruthy();
    });

    await fireEvent.press(getByText("Continue to confirm details"));

    expect(
      getByText("Suggested details. Confirm anything marked for review."),
    ).toBeTruthy();
    expect(getByTestId("metadata-review-message")).toBeTruthy();
    expect(
      getByText(
        "Instrument type and sector need review. Yahoo did not provide enough detail.",
      ),
    ).toBeTruthy();
    expect(getByTestId("instrument-type-review-hint")).toBeTruthy();
    expect(getByTestId("sector-type-review-hint")).toBeTruthy();
    expect(getByText("Unknown")).toBeTruthy();
  });

  it("keeps selected lookup summary after metadata edits", async () => {
    jest.useFakeTimers();
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const lookupResult: AssetLookupResult = {
      assetClass: "stock",
      currency: "INR",
      exchange: "NSE",
      id: "yahoo:HDFCBANK.NS",
      instrumentType: "stock",
      instrumentTypeConfidence: "inferred",
      metadataReviewMessage: "Sector needs review. Yahoo did not provide a sector.",
      name: "HDFC Bank Limited",
      provider: "yahoo",
      quoteSourceId: "HDFCBANK.NS",
      sectorType: "other",
      sectorTypeConfidence: "reviewRequired",
      sourceLabel: "Yahoo Finance",
      symbol: "HDFCBANK",
      ticker: "HDFCBANK.NS",
    };
    const searchAssetLookupResults = jest.fn().mockResolvedValue({
      failures: [],
      results: [lookupResult],
    });
    const resolveQuote = jest.fn().mockResolvedValue({
      ok: true,
      quote: {
        assetId: "asset-id",
        asOf: "2026-05-10T10:00:00.000Z",
        currency: "INR",
        price: 1678.25,
        source: "yahoo",
      },
    });
    const { getByLabelText, getByTestId, getByText } = await render(
      <AddOpeningPositionForm
        resolveQuote={resolveQuote}
        searchAssetLookupResults={searchAssetLookupResults}
        store={store}
      />,
    );

    await fireEvent.changeText(getByLabelText("Search asset"), "hdfc bank");
    await act(async () => {
      jest.advanceTimersByTime(400);
    });
    await waitFor(() => {
      expect(getByTestId("asset-lookup-result-yahoo:HDFCBANK.NS")).toBeTruthy();
    });
    await fireEvent.press(getByTestId("asset-lookup-result-yahoo:HDFCBANK.NS"));
    await waitFor(() => {
      expect(getByTestId("selected-asset-summary")).toBeTruthy();
    });

    await fireEvent.press(getByText("Continue to confirm details"));
    await selectOption(getByTestId, "sector-type", "financialServices");
    await fireEvent.press(getByText("Asset"));

    expect(getByTestId("selected-asset-summary")).toBeTruthy();
  });

  it("persists edited review-required sector metadata from a selected lookup result", async () => {
    jest.useFakeTimers();
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const lookupResult: AssetLookupResult = {
      assetClass: "stock",
      currency: "INR",
      exchange: "NSE",
      id: "yahoo:HDFCBANK.NS",
      instrumentType: "stock",
      instrumentTypeConfidence: "inferred",
      metadataReviewMessage: "Sector needs review. Yahoo did not provide a sector.",
      name: "HDFC Bank Limited",
      provider: "yahoo",
      quoteSourceId: "HDFCBANK.NS",
      sectorType: "other",
      sectorTypeConfidence: "reviewRequired",
      sourceLabel: "Yahoo Finance",
      symbol: "HDFCBANK",
      ticker: "HDFCBANK.NS",
    };
    const searchAssetLookupResults = jest.fn().mockResolvedValue({
      failures: [],
      results: [lookupResult],
    });
    const resolveQuote = jest.fn().mockResolvedValue({
      ok: true,
      quote: {
        assetId: "asset-id",
        asOf: "2026-05-10T10:00:00.000Z",
        currency: "INR",
        price: 1678.25,
        source: "yahoo",
      },
    });
    const { getByLabelText, getByTestId, getByText } = await render(
      <AddOpeningPositionForm
        resolveQuote={resolveQuote}
        searchAssetLookupResults={searchAssetLookupResults}
        store={store}
      />,
    );

    await fireEvent.changeText(getByLabelText("Search asset"), "hdfc bank");
    await act(async () => {
      jest.advanceTimersByTime(400);
    });
    await waitFor(() => {
      expect(getByTestId("asset-lookup-result-yahoo:HDFCBANK.NS")).toBeTruthy();
    });
    await fireEvent.press(getByTestId("asset-lookup-result-yahoo:HDFCBANK.NS"));
    await waitFor(() => {
      expect(getByTestId("selected-asset-summary")).toBeTruthy();
    });

    await fireEvent.press(getByText("Continue to confirm details"));
    expect(getByText("Unknown")).toBeTruthy();
    await selectOption(getByTestId, "sector-type", "financialServices");
    await fireEvent.press(getByText("Continue to position"));
    await fireEvent.changeText(getByLabelText("Quantity"), "25");
    await fireEvent.changeText(getByLabelText("Average cost, in rupees"), "1450");
    await fireEvent.changeText(getByLabelText("Current price, in rupees"), "1678.25");
    await selectDate(getByTestId, "date-input", "2026-04-15");

    await fireEvent.press(getByText("Review and save"));
    expect(getByTestId("derived-preview")).toBeTruthy();
    await fireEvent.press(getByText("Save Holding"));

    await waitFor(() => {
      expect(store.getState().assets).toHaveLength(1);
      expect(store.getState().openingPositions).toHaveLength(1);
    });

    expect(store.getState().assets[0]).toMatchObject({
      currency: "INR",
      exchange: "NSE",
      instrumentType: "stock",
      quoteSourceId: "HDFCBANK.NS",
      sectorType: "financialServices",
    });
    expect(store.getState().quoteCache[store.getState().assets[0].id]).toMatchObject({
      currency: "INR",
      price: 1678.25,
      source: "yahoo",
    });
  });

  it("does not autofill exact lookup matches before explicit selection", async () => {
    jest.useFakeTimers();
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const lookupResult: AssetLookupResult = {
      assetClass: "crypto",
      currency: "INR",
      exchange: "CRYPTO",
      id: "coingecko:bitcoin",
      instrumentType: "crypto",
      instrumentTypeConfidence: "inferred",
      metadataReviewMessage: "Provider details look ready. Confirm before saving.",
      name: "Bitcoin",
      provider: "coingecko",
      quoteSourceId: "bitcoin",
      sectorType: "digitalAsset",
      sectorTypeConfidence: "inferred",
      sourceLabel: "CoinGecko",
      symbol: "BTC",
      ticker: "bitcoin",
    };
    const searchAssetLookupResults = jest.fn().mockResolvedValue({
      failures: [],
      results: [lookupResult],
    });
    const resolveQuote = jest.fn().mockResolvedValue({
      ok: true,
      quote: {
        assetId: "asset-id",
        asOf: "2026-05-10T10:00:00.000Z",
        currency: "INR",
        price: 5800000,
        source: "coingecko",
      },
    });
    const { getByLabelText, getByTestId, getByText, queryByTestId } = await render(
      <AddOpeningPositionForm
        resolveQuote={resolveQuote}
        searchAssetLookupResults={searchAssetLookupResults}
        store={store}
      />,
    );

    await fireEvent.changeText(getByLabelText("Search asset"), "bitcoin");
    await act(async () => {
      jest.advanceTimersByTime(400);
    });

    await waitFor(() => {
      expect(getByText("Bitcoin")).toBeTruthy();
    });

    expect(queryByTestId("manual-asset-fields")).toBeNull();
    expect(resolveQuote).not.toHaveBeenCalled();

    await fireEvent(getByLabelText("Search asset"), "submitEditing");

    expect(queryByTestId("manual-asset-fields")).toBeNull();
    expect(resolveQuote).not.toHaveBeenCalled();

    await fireEvent.press(getByTestId("asset-lookup-result-coingecko:bitcoin"));

    await waitFor(() => {
      expect(getByTestId("selected-asset-summary")).toBeTruthy();
    });
    expect(getByText("BTC • bitcoin • CoinGecko suggestion")).toBeTruthy();
    expect(resolveQuote).toHaveBeenCalledTimes(1);
  });

  it("keeps manual price fallback available when selected lookup quote fails", async () => {
    jest.useFakeTimers();
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const lookupResult: AssetLookupResult = {
      assetClass: "crypto",
      currency: "INR",
      exchange: "CRYPTO",
      id: "coingecko:bitcoin",
      instrumentType: "crypto",
      instrumentTypeConfidence: "inferred",
      metadataReviewMessage: "Provider details look ready. Confirm before saving.",
      name: "Bitcoin",
      provider: "coingecko",
      quoteSourceId: "bitcoin",
      sectorType: "digitalAsset",
      sectorTypeConfidence: "inferred",
      sourceLabel: "CoinGecko",
      symbol: "BTC",
      ticker: "bitcoin",
    };
    const searchAssetLookupResults = jest.fn().mockResolvedValue({
      failures: [],
      results: [lookupResult],
    });
    const resolveQuote = jest.fn().mockResolvedValue({
      error: "CoinGecko quote response did not include an INR price.",
      ok: false,
    });
    const {
      getAllByText,
      getByLabelText,
      getByTestId,
      getByText,
      queryByTestId,
    } = await render(
      <AddOpeningPositionForm
        resolveQuote={resolveQuote}
        searchAssetLookupResults={searchAssetLookupResults}
        store={store}
      />,
    );

    await fireEvent.changeText(getByLabelText("Search asset"), "bitcoin");
    await act(async () => {
      jest.advanceTimersByTime(400);
    });

    await waitFor(() => {
      expect(getByText("Bitcoin")).toBeTruthy();
    });
    expect(queryByTestId("manual-asset-fields")).toBeNull();

    await fireEvent.press(getByText("Bitcoin"));

    await waitFor(() => {
      expect(getByTestId("selected-asset-summary")).toBeTruthy();
      expect(
        getByText("Live price unavailable. Enter current price manually."),
      ).toBeTruthy();
    });
    expect(getByText("BTC • bitcoin • CoinGecko suggestion")).toBeTruthy();
    await fireEvent.press(getByText("Continue to confirm details"));
    await fireEvent.press(getByText("Continue to position"));
    expect(getByLabelText("Current price, in rupees")).toHaveProp("value", "");
    await fireEvent.changeText(getByLabelText("Quantity"), "2");
    await fireEvent.changeText(getByLabelText("Average cost, in rupees"), "5000000");
    await fireEvent.press(getByText("I don't know"));
    await fireEvent.press(getByText("Review and save"));
    expect(getAllByText("Valuation pending").length).toBeGreaterThan(1);
  });

  describe("prefilled from the statement check (#952)", () => {
    const prefill = { isin: "INE000Z01019", quantity: "25", query: "SYNTHETIC HOLDINGS LTD" };
    const noLookup = jest.fn().mockResolvedValue({ failures: [], results: [] });

    async function savePosition(screen: Awaited<ReturnType<typeof render>>) {
      await fireEvent.changeText(screen.getByLabelText("Average cost, in rupees"), "100");
      await fireEvent.changeText(screen.getByLabelText("Current price, in rupees"), "120");
      await selectDate(screen.getByTestId, "date-input", "2026-04-15");
      await fireEvent.press(screen.getByText("Review and save"));
      await fireEvent.press(screen.getByText("Save Holding"));
      await waitFor(() => expect(screen.getByText("Opening position saved.")).toBeTruthy());
    }

    it("starts with the statement's name and units, and saves its ISIN on a new asset", async () => {
      const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
      const screen = await render(<AddOpeningPositionForm prefill={prefill} searchAssetLookupResults={noLookup} store={store} />);
      expect(screen.getByTestId("asset-lookup-input")).toHaveProp("value", "SYNTHETIC HOLDINGS LTD");

      await openManualConfirmDetails(screen.getByLabelText, screen.getByTestId, screen.getByText);
      await fireEvent.press(screen.getByText("Continue to position"));
      expect(screen.getByLabelText("Quantity")).toHaveProp("value", "25");
      await savePosition(screen);

      expect(store.getState().assets).toEqual([expect.objectContaining({ isin: "INE000Z01019", name: "Reliance Industries" })]);
      expect(store.getState().openingPositions[0]).toMatchObject({ quantity: 25 });
    });

    it("never changes a saved asset's ISIN", async () => {
      const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
      store.getState().addAsset({ assetClass: "stock", currency: "INR", exchange: "NSE", id: "saved", instrumentType: "stock",
        name: "Synthetic Holdings", quoteSourceId: "SYNH.NS", sectorType: "other", symbol: "SYNH", ticker: "SYNH.NS" });
      const screen = await render(<AddOpeningPositionForm prefill={prefill} searchAssetLookupResults={noLookup} store={store} />);
      await fireEvent.changeText(screen.getByTestId("asset-lookup-input"), "Synthetic");
      await fireEvent.press(screen.getByTestId("existing-asset-saved"));
      await fireEvent.press(screen.getByText("Continue to position"));
      await savePosition(screen);

      expect(store.getState().assets[0]?.isin).toBeUndefined();
      expect(store.getState().openingPositions[0]).toMatchObject({ assetId: "saved", quantity: 25 });
    });
  });
});
