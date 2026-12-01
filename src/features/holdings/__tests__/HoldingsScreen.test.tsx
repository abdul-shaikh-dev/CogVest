import {
  act,
  fireEvent,
  render as renderNative,
  waitFor,
  within,
} from "@testing-library/react-native";
import type { ReactElement } from "react";
import { Modal, PanResponder, ScrollView, type GestureResponderEvent, type PanResponderGestureState } from "react-native";
import { useReducedMotion, withTiming } from "react-native-reanimated";
import { SafeAreaProvider } from "react-native-safe-area-context";

import {
  MASKED_INR_VALUE,
  MASKED_VALUE_ACCESSIBILITY_LABEL,
} from "@/src/components/common";
import { HoldingsScreen } from "@/src/features/holdings";
import type {
  QuoteRefreshResult,
  RefreshQuotesInput,
} from "@/src/services/quotes";
import { createMemoryJsonStorage } from "@/src/services/storage";
import { createPortfolioStore } from "@/src/store";
import { colors } from "@/src/theme";
import type { Asset, BuyTrade, PpfAccount } from "@/src/types";
import { getByComponentType } from "@/src/testing/componentQueries";

jest.mock("@/src/hooks/useReducedMotionPreference", () => ({
  useReducedMotionPreference: jest.fn(() => true),
}));

jest.mock("../useAssetHistory", () => ({
  useAssetHistory: () => ({ loading: false, retry: jest.fn() }),
}));

const testSafeAreaMetrics = {
  frame: { height: 640, width: 360, x: 0, y: 0 },
  insets: { bottom: 0, left: 0, right: 0, top: 0 },
};

async function render(ui: ReactElement) {
  return await renderNative(
    <SafeAreaProvider initialMetrics={testSafeAreaMetrics}>
      {ui}
    </SafeAreaProvider>,
  );
}

const asset: Asset = {
  assetClass: "stock",
  currency: "INR",
  exchange: "NSE",
  id: "asset-reliance",
  name: "Reliance Industries",
  symbol: "RELIANCE",
  ticker: "RELIANCE.NS",
};

const buyTrade: BuyTrade = {
  assetId: asset.id,
  date: "2026-04-20",
  id: "trade-buy",
  pricePerUnit: 100,
  quantity: 2,
  totalValue: 200,
  type: "buy",
};

const debtAsset: Asset = {
  assetClass: "debt",
  currency: "INR",
  id: "asset-ppf",
  instrumentType: "ppf",
  name: "Public Provident Fund",
  sectorType: "fixedIncome",
  symbol: "PPF",
  ticker: "PPF",
};

const cryptoAsset: Asset = {
  assetClass: "crypto",
  currency: "INR",
  exchange: "CRYPTO",
  id: "asset-bitcoin",
  instrumentType: "crypto",
  name: "Bitcoin",
  sectorType: "digitalAsset",
  symbol: "BTC",
  ticker: "BTC-INR",
};

function seedMixedHoldings() {
  const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
  store.getState().addAsset(asset);
  store.getState().addAsset(debtAsset);
  store.getState().addAsset(cryptoAsset);
  store.getState().addTrade(buyTrade);
  store.getState().addOpeningPosition({
    assetId: debtAsset.id,
    averageCostPrice: 1000,
    currentPrice: 1100,
    date: "2026-04-20",
    id: "opening-ppf",
    quantity: 2,
  });
  store.getState().addOpeningPosition({
    assetId: cryptoAsset.id,
    averageCostPrice: 100,
    currentPrice: 80,
    date: "2026-04-20",
    id: "opening-bitcoin",
    quantity: 10,
  });
  store.getState().upsertQuote({
    asOf: "2026-04-20T10:00:00.000Z",
    assetId: asset.id,
    currency: "INR",
    price: 125,
    source: "yahoo",
  });

  return store;
}

function seedListHoldings(count: number) {
  const store = createPortfolioStore({ storage: createMemoryJsonStorage() });

  for (let index = 0; index < count; index += 1) {
    const id = `asset-list-${index + 1}`;
    const listAsset: Asset = {
      ...asset,
      id,
      name: `List holding ${index + 1}`,
      symbol: `LIST${index + 1}`,
      ticker: `LIST${index + 1}.NS`,
    };

    store.getState().addAsset(listAsset);
    store.getState().addTrade({
      ...buyTrade,
      assetId: id,
      id: `trade-list-${index + 1}`,
      totalValue: 200,
    });
    store.getState().upsertQuote({
      asOf: "2026-04-20T10:00:00.000Z",
      assetId: id,
      currency: "INR",
      price: 125,
      source: "yahoo",
    });
  }

  return store;
}

const ppfAccount: PpfAccount = {
  balanceAsOf: "2026-07-31",
  confirmedBalance: 100_000,
  createdAt: "2026-08-01T10:00:00.000Z",
  id: "ppf-1",
  nickname: "Primary PPF",
  opening: { financialYearStart: 2020, kind: "financialYear" },
  provider: "India Post",
  status: "active",
};

function seedMarketAndPpf() {
  const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
  store.getState().addAsset(asset);
  store.getState().addAsset(cryptoAsset);
  store.getState().addTrade(buyTrade);
  store.getState().addOpeningPosition({
    assetId: cryptoAsset.id,
    averageCostPrice: 100,
    currentPrice: 80,
    date: "2026-04-20",
    id: "opening-bitcoin",
    quantity: 10,
  });
  store.getState().upsertQuote({
    asOf: "2026-04-20T10:00:00.000Z",
    assetId: asset.id,
    currency: "INR",
    price: 125,
    source: "yahoo",
  });
  store.getState().addPpfAccount(ppfAccount);
  return store;
}

function destinationResponder(createSpy: jest.SpyInstance) {
  const responder = [...createSpy.mock.calls]
    .reverse()
    .map(([callbacks]) => callbacks)
    .find((callbacks) => callbacks.onPanResponderRelease !== undefined);

  if (!responder) throw new Error("Holdings destination responder was not created.");

  return responder;
}

function gesture(
  dx: number,
  dy: number,
  numberActiveTouches = 1,
): PanResponderGestureState {
  return { dx, dy, numberActiveTouches } as PanResponderGestureState;
}

function startGesture(responder: ReturnType<typeof destinationResponder>) {
  responder.onStartShouldSetPanResponderCapture?.(
    {} as GestureResponderEvent,
    gesture(0, 0),
  );
}

function testIdOrder(node: unknown, ids: string[] = [], seen = new WeakSet<object>()) {
  if (!node || typeof node !== "object" || seen.has(node)) return ids;

  seen.add(node);
  const candidate = node as {
    children?: unknown[];
    props?: { testID?: unknown };
  };
  if (typeof candidate.props?.testID === "string") {
    ids.push(candidate.props.testID);
  }
  candidate.children?.forEach((child) => testIdOrder(child, ids, seen));

  return ids;
}

describe("HoldingsScreen", () => {
  it("distinguishes cash-funded purchases from existing holdings in the Add menu", async () => {
    const onRecordPurchase = jest.fn();
    const onAddTrade = jest.fn();
    const ui = await render(<HoldingsScreen store={createPortfolioStore({ storage: createMemoryJsonStorage() })}
      onRecordPurchase={onRecordPurchase} onAddTrade={onAddTrade} />);
    await fireEvent.press(ui.getByTestId("holdings-add-button"));
    expect(ui.getByText("Add existing holding")).toBeTruthy();
    await fireEvent.press(ui.getByTestId("record-purchase-option"));
    expect(onRecordPurchase).toHaveBeenCalledTimes(1);
    expect(onAddTrade).not.toHaveBeenCalled();
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("renders four and thirty holding fixtures with directly visible search", async () => {
    const fourScreen = await render(<HoldingsScreen store={seedListHoldings(4)} />);

    expect(fourScreen.getAllByTestId(/^holding-row-/)).toHaveLength(4);
    expect(fourScreen.getByTestId("holdings-search-input")).toBeTruthy();
    expect(fourScreen.queryByTestId("holdings-search-toggle")).toBeNull();
    await fireEvent.changeText(
      fourScreen.getByTestId("holdings-search-input"),
      "List holding 4",
    );
    expect(fourScreen.getAllByTestId(/^holding-row-/)).toHaveLength(1);

    await fourScreen.unmount();
    // Fake timers hold the next batch until the test releases it. On real
    // timers a slow runner could fire it before the first check (#686).
    jest.useFakeTimers();
    const thirtyScreen = await render(
      <HoldingsScreen store={seedListHoldings(30)} />,
    );
    // The list is virtualised: the first commit mounts one screenful, not all 30 (#664).
    expect(thirtyScreen.getAllByTestId(/^holding-row-/)).toHaveLength(12);
    // A holding that is not mounted yet is still found by search.
    await fireEvent.changeText(
      thirtyScreen.getByTestId("holdings-search-input"),
      "List holding 30",
    );
    expect(thirtyScreen.getAllByTestId(/^holding-row-/)).toHaveLength(1);
  });

  it("keeps portfolio insights behind an on-demand action", async () => {
    const store = seedMixedHoldings();
    const { getByTestId, getByText, queryByText } = await render(
      <HoldingsScreen store={store} />,
    );

    expect(getByTestId("holdings-insights-button")).toBeTruthy();
    expect(getByTestId("holdings-allocation-scope")).toHaveTextContent(
      "Value order",
    );
    expect(getByTestId("holdings-list-footnote")).toHaveTextContent(
      "Returns are since investment, not today. Weight excludes cash and PPF.",
    );
    expect(queryByText("Dominant position")).toBeNull();

    await fireEvent.press(getByTestId("holdings-insights-button"));
    expect(getByText("Dominant position")).toBeTruthy();
    expect(getByText("Asset mix")).toBeTruthy();
    await fireEvent.press(getByTestId("holdings-panel-close"));
    expect(queryByText("Dominant position")).toBeNull();
  });

  it("opens the insights sheet with the reports before the analysis (#922)", async () => {
    const store = seedMixedHoldings();
    const onOpenDuration = jest.fn();
    const onOpenCapitalGains = jest.fn();
    const { container, getByTestId, queryByText } = await render(
      <HoldingsScreen onOpenCapitalGains={onOpenCapitalGains} onOpenDuration={onOpenDuration} store={store} />,
    );

    await fireEvent.press(getByTestId("holdings-insights-button"));
    // Document order of text and testIDs: the reports lead, so they show without scrolling.
    const order: string[] = [];
    const walk = (node: unknown) => {
      if (typeof node === "string") {
        order.push(node);
        return;
      }
      const instance = node as { children: unknown[]; props: { testID?: string } };
      if (typeof instance.props?.testID === "string") order.push(instance.props.testID);
      instance.children.forEach(walk);
    };
    walk(container);
    const gains = order.indexOf("holdings-capital-gains-button");
    const duration = order.indexOf("holdings-duration-button");
    expect(gains).toBeGreaterThan(-1);
    expect(gains).toBeLessThan(duration);
    expect(duration).toBeLessThan(order.indexOf("Dominant position"));
    expect(duration).toBeLessThan(order.indexOf("Top three concentration"));
    await fireEvent.press(getByTestId("holdings-duration-button"));
    expect(onOpenDuration).toHaveBeenCalledTimes(1);
    expect(queryByText("Dominant position")).toBeNull();
    await fireEvent.press(getByTestId("holdings-insights-button"));
    await fireEvent.press(getByTestId("holdings-capital-gains-button"));
    expect(onOpenCapitalGains).toHaveBeenCalledTimes(1);
  });

  it("lists Capital gains in the more options menu (#922)", async () => {
    const store = seedMixedHoldings();
    const onOpenCapitalGains = jest.fn();
    const { getByTestId } = await render(<HoldingsScreen onOpenCapitalGains={onOpenCapitalGains} store={store} />);
    await fireEvent.press(getByTestId("holdings-more-button"));
    await fireEvent.press(getByTestId("holdings-more-capital-gains"));
    expect(onOpenCapitalGains).toHaveBeenCalledTimes(1);
  });

  it("uses counted market and PPF destinations for mixed accounts", async () => {
    const { getByTestId, getByText, queryByText } = await render(
      <HoldingsScreen store={seedMarketAndPpf()} />,
    );

    expect(getByTestId("holdings-market-tab")).toHaveTextContent("Market 2");
    expect(getByTestId("holdings-ppf-tab")).toHaveTextContent("PPF 1");
    expect(getByText("Reliance Industries")).toBeTruthy();

    await fireEvent.press(getByTestId("holdings-ppf-tab"));
    expect(getByText("Primary PPF")).toBeTruthy();
    expect(queryByText("Reliance Industries")).toBeNull();

    await fireEvent.press(getByTestId("holdings-market-tab"));
    expect(getByText("Reliance Industries")).toBeTruthy();
  });

  it("adds a counted FD destination with held value, status rows and the add action (#763)", async () => {
    const store = seedMarketAndPpf();
    const base = { institution: "Synthetic Bank", principal: 100000, maturityAmount: 107100, fundedFromCash: false };
    store.getState().saveFixedDeposit({ ...base, id: "fd-held", nickname: "Held FD", startDate: "2025-01-02", maturityDate: "2027-01-02" });
    store.getState().saveFixedDeposit({ ...base, id: "fd-closed", nickname: "Closed FD", startDate: "2024-01-02", maturityDate: "2025-01-02",
      closure: { kind: "matured", date: "2025-01-02", amountReceived: 107100, toCash: false } });
    const onReviewFixedDeposit = jest.fn();
    const onAddFixedDeposit = jest.fn();
    const screen = await render(<HoldingsScreen onAddFixedDeposit={onAddFixedDeposit} onReviewFixedDeposit={onReviewFixedDeposit} store={store} />);
    expect(screen.getByTestId("holdings-fd-tab")).toHaveTextContent("FD 2");
    await fireEvent.press(screen.getByTestId("holdings-fd-tab"));
    expect(screen.getByTestId("fd-row-status-fd-held")).toHaveTextContent(/^Accrued per receipt/);
    expect(screen.getByTestId("fd-row-status-fd-closed")).toHaveTextContent("Paid out 02 Jan 2025");
    expect(screen.queryByText("Reliance Industries")).toBeNull();
    await fireEvent.press(screen.getByTestId("fd-row-fd-held"));
    expect(onReviewFixedDeposit).toHaveBeenCalledWith("fd-held");
    await fireEvent.press(screen.getByTestId("add-fixed-deposit"));
    expect(onAddFixedDeposit).toHaveBeenCalledTimes(1);
  });

  it("adds a counted EPF destination with its recorded total, rows and requested opening", async () => {
    const store = seedMarketAndPpf();
    store.getState().applyEpfCommand({ commandId: "epf", reason: "Statement", change: { type: "accountPut", account: {
      id: "acme", nickname: "Acme EPF", provider: "epfo", employerLabel: "Acme Ltd", status: "transferred", currency: "INR",
      historyCompleteThrough: null, checkpoint: { date: "2026-03-31", balance: { total: 140000, components: { employee: 100000, employer: 40000 } },
        capital: null, source: "epfoStatement", recordedAt: "2026-04-01T00:00:00Z" } } } }, store.getState().getBackupRevision());
    const onReviewEpfAccount = jest.fn();
    const onAddEpfAccount = jest.fn();
    const screen = await render(<HoldingsScreen onAddEpfAccount={onAddEpfAccount} onReviewEpfAccount={onReviewEpfAccount} store={store} />);
    expect(screen.getByTestId("holdings-epf-tab")).toHaveTextContent("EPF 1");
    expect(screen.queryByTestId("holdings-epf-section")).toBeNull();
    await fireEvent.press(screen.getByTestId("holdings-epf-tab"));
    expect(screen.getByTestId("holdings-epf-total-value").props.accessibilityLabel).toBe("₹1,40,000.00");
    expect(screen.getByTestId("epf-account-acme")).toHaveTextContent(/Acme Ltd · Transferred/);
    expect(screen.queryByText("Reliance Industries")).toBeNull();
    await fireEvent.press(screen.getByTestId("epf-account-acme"));
    expect(onReviewEpfAccount).toHaveBeenCalledWith("acme");
    await fireEvent.press(screen.getByTestId("add-epf-account"));
    expect(onAddEpfAccount).toHaveBeenCalledTimes(1);
    await screen.unmount();

    const requested = await render(<HoldingsScreen destinationRequest={{ destination: "epf" }} store={store} />);
    expect(requested.getByTestId("holdings-epf-section")).toBeTruthy();
    await requested.unmount();
    const onlyEpf = createPortfolioStore({ storage: createMemoryJsonStorage() });
    onlyEpf.getState().applyEpfCommand({ commandId: "epf", reason: "Statement", change: { type: "accountPut",
      account: store.getState().epf.accounts[0] } }, onlyEpf.getState().getBackupRevision());
    const epfOnly = await render(<HoldingsScreen store={onlyEpf} />);
    expect(epfOnly.queryByTestId("holdings-destination-tabs")).toBeNull();
    expect(epfOnly.getByTestId("holdings-epf-section")).toBeTruthy();
    expect(epfOnly.queryByText("No holdings yet")).toBeNull();
  });

  it("keeps Add EPF in the Add menu", async () => {
    const onAddEpfAccount = jest.fn();
    const { getByTestId } = await render(
      <HoldingsScreen onAddEpfAccount={onAddEpfAccount} onAddTrade={jest.fn()} onQuickSetup={jest.fn()}
        store={createPortfolioStore({ storage: createMemoryJsonStorage() })} />,
    );
    await fireEvent.press(getByTestId("holdings-add-button"));
    await fireEvent.press(getByTestId("add-epf-account-option"));
    expect(onAddEpfAccount).toHaveBeenCalledTimes(1);
  });

  it("renders Market and PPF tabs before the market search field", async () => {
    const screen = await render(<HoldingsScreen store={seedMarketAndPpf()} />);
    const order = testIdOrder(screen.toJSON());

    expect(order.indexOf("holdings-destination-tabs")).toBeLessThan(
      order.indexOf("holdings-search-input"),
    );
  });

  it("switches destinations only for intentional left and right responder gestures", async () => {
    const createSpy = jest.spyOn(PanResponder, "create");
    const screen = await render(<HoldingsScreen store={seedMarketAndPpf()} />);
    const responder = destinationResponder(createSpy);

    startGesture(responder);
    expect(
      responder.onMoveShouldSetPanResponderCapture?.(
        {} as GestureResponderEvent,
        gesture(-80, 4),
      ),
    ).toBe(true);
    await act(() =>
      responder.onPanResponderRelease?.(
        {} as GestureResponderEvent,
        gesture(-80, 4),
      ),
    );
    expect(screen.getByText("Primary PPF")).toBeTruthy();

    const updatedResponder = destinationResponder(createSpy);
    startGesture(updatedResponder);
    expect(
      updatedResponder.onMoveShouldSetPanResponderCapture?.(
        {} as GestureResponderEvent,
        gesture(80, -4),
      ),
    ).toBe(true);
    await act(() =>
      updatedResponder.onPanResponderRelease?.(
        {} as GestureResponderEvent,
        gesture(80, -4),
      ),
    );
    expect(screen.getByText("Reliance Industries")).toBeTruthy();
  });

  it("does not switch destinations for vertical, small, or diagonal responder gestures", async () => {
    const createSpy = jest.spyOn(PanResponder, "create");
    const screen = await render(<HoldingsScreen store={seedMarketAndPpf()} />);
    const responder = destinationResponder(createSpy);

    const gestures: Array<[number, number, boolean]> = [
      [8, 100, false],
      [45, 2, true],
      [80, 80, false],
    ];
    for (const [dx, dy, captures] of gestures) {
      startGesture(responder);
      expect(
        responder.onMoveShouldSetPanResponderCapture?.(
          {} as GestureResponderEvent,
          gesture(dx, dy),
        ),
      ).toBe(captures);
      await act(() =>
        responder.onPanResponderRelease?.(
          {} as GestureResponderEvent,
          gesture(dx, dy),
        ),
      );
    }

    expect(screen.getByText("Reliance Industries")).toBeTruthy();
    expect(screen.queryByText("Primary PPF")).toBeNull();
  });

  it("keeps pre-capture multi-touch cancelled after one finger lifts", async () => {
    const createSpy = jest.spyOn(PanResponder, "create");
    const screen = await render(<HoldingsScreen store={seedMarketAndPpf()} />);
    const responder = destinationResponder(createSpy);
    startGesture(responder);
    responder.onStartShouldSetPanResponderCapture?.({} as GestureResponderEvent, gesture(-10, 0, 2));
    expect(responder.onMoveShouldSetPanResponderCapture?.({} as GestureResponderEvent, gesture(-40, 0, 2))).toBe(false);
    expect(responder.onMoveShouldSetPanResponderCapture?.({} as GestureResponderEvent, gesture(-90, 0, 1))).toBe(false);
    await act(() => responder.onPanResponderRelease?.({} as GestureResponderEvent, gesture(-90, 0, 0)));
    expect(screen.queryByText("Primary PPF")).toBeNull();
    createSpy.mockRestore();
  });

  it("invalidates a captured gesture after multi-touch, vertical movement, or termination", async () => {
    const createSpy = jest.spyOn(PanResponder, "create");
    const screen = await render(<HoldingsScreen store={seedMarketAndPpf()} />);
    const responder = destinationResponder(createSpy);

    for (const invalidate of [
      () => responder.onPanResponderMove?.({} as GestureResponderEvent, gesture(-80, 4, 2)),
      () => responder.onPanResponderMove?.({} as GestureResponderEvent, gesture(-80, 100)),
      () => responder.onPanResponderTerminate?.({} as GestureResponderEvent, gesture(-80, 4)),
    ]) {
      startGesture(responder);
      expect(
        responder.onMoveShouldSetPanResponderCapture?.(
          {} as GestureResponderEvent,
          gesture(-80, 4),
        ),
      ).toBe(true);
      invalidate();
      await act(() =>
        responder.onPanResponderRelease?.(
          {} as GestureResponderEvent,
          gesture(-80, 4),
        ),
      );
      expect(screen.getByText("Reliance Industries")).toBeTruthy();
      expect(screen.queryByText("Primary PPF")).toBeNull();
    }
  });

  it("does not capture destination gestures while an add modal is open", async () => {
    const createSpy = jest.spyOn(PanResponder, "create");
    const screen = await render(
      <HoldingsScreen openAddMenu store={seedMarketAndPpf()} />,
    );
    const responder = destinationResponder(createSpy);

    startGesture(responder);
    expect(
      responder.onMoveShouldSetPanResponderCapture?.(
        {} as GestureResponderEvent,
        gesture(-80, 4),
      ),
    ).toBe(false);
    await act(() =>
      responder.onPanResponderRelease?.(
        {} as GestureResponderEvent,
        gesture(-80, 4),
      ),
    );

    await fireEvent.press(screen.getByTestId("holdings-panel-close"));
    expect(screen.getByText("Reliance Industries")).toBeTruthy();
    expect(screen.queryByText("Primary PPF")).toBeNull();
  });

  it("keeps legacy PPF holdings in the counted destination and migration path", async () => {
    const { getByTestId, getByText } = await render(
      <HoldingsScreen
        onAddPpfAccount={jest.fn()}
        store={seedMixedHoldings()}
      />,
    );

    expect(getByTestId("holdings-market-tab")).toHaveTextContent("Market 2");
    expect(getByTestId("holdings-ppf-tab")).toHaveTextContent("PPF 1");

    await fireEvent.press(getByTestId("holdings-ppf-tab"));
    expect(getByTestId("legacy-ppf-asset-ppf")).toBeTruthy();
    expect(
      getByText("Move Public Provident Fund to the PPF ledger"),
    ).toBeTruthy();
    expect(getByTestId("convert-legacy-ppf-asset-ppf")).toBeTruthy();
  });

  it("starts PPF-only portfolios at accounts without a market empty promo", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addPpfAccount(ppfAccount);
    const { getByText, queryByTestId, queryByText } = await render(
      <HoldingsScreen store={store} />,
    );

    expect(queryByTestId("holdings-ppf-tab")).toBeNull();
    expect(queryByTestId("holdings-market-tab")).toBeNull();
    expect(getByText("Primary PPF")).toBeTruthy();
    expect(queryByText("No holdings yet")).toBeNull();
    expect(queryByText("No market holdings yet")).toBeNull();
  });

  it("opens More for management, transactions, and masking", async () => {
    const onManageAssets = jest.fn();
    const onReviewAllTrades = jest.fn();
    const store = seedMixedHoldings();
    const { getByTestId } = await render(
      <HoldingsScreen
        onManageAssets={onManageAssets}
        onReviewAllTrades={onReviewAllTrades}
        store={store}
      />,
    );

    await fireEvent.press(getByTestId("holdings-more-button"));
    await fireEvent.press(getByTestId("holdings-manage-assets-button"));
    expect(onManageAssets).toHaveBeenCalledTimes(1);

    await fireEvent.press(getByTestId("holdings-more-button"));
    await fireEvent.press(getByTestId("holdings-transactions-button"));
    expect(onReviewAllTrades).toHaveBeenCalledTimes(1);

    await fireEvent.press(getByTestId("holdings-more-button"));
    await fireEvent.press(getByTestId("holdings-mask-toggle"));
    expect(store.getState().preferences.maskWealthValues).toBe(true);
  });

  it("closes the More panel through Android back and its close action", async () => {
    const { getByTestId, queryByTestId, container } = await render(
      <HoldingsScreen store={seedMixedHoldings()} />,
    );

    await fireEvent.press(getByTestId("holdings-more-button"));
    expect(getByTestId("holdings-panel-close")).toBeTruthy();
    await act(() => {
      getByComponentType({ container }, Modal).props.onRequestClose();
    });
    expect(queryByTestId("holdings-panel-close")).toBeNull();

    await fireEvent.press(getByTestId("holdings-more-button"));
    await fireEvent.press(getByTestId("holdings-panel-close"));
    expect(queryByTestId("holdings-panel-close")).toBeNull();
  });

  it("keeps Add PPF in the Add menu", async () => {
    const onAddPpfAccount = jest.fn();
    const { getByTestId } = await render(
      <HoldingsScreen
        onAddPpfAccount={onAddPpfAccount}
        onAddTrade={jest.fn()}
        onQuickSetup={jest.fn()}
        store={createPortfolioStore({ storage: createMemoryJsonStorage() })}
      />,
    );

    await fireEvent.press(getByTestId("holdings-add-button"));
    await fireEvent.press(getByTestId("add-ppf-account"));
    expect(onAddPpfAccount).toHaveBeenCalledTimes(1);
  });

  it("opens SIPs from the Add sheet now that Settings no longer lists them (#880)", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const onOpenSips = jest.fn();
    const screen = await render(<HoldingsScreen onOpenSips={onOpenSips} store={store} />);
    await fireEvent.press(screen.getByTestId("holdings-add-button"));
    expect(screen.getByText("Monthly reminders to confirm each SIP purchase")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("holdings-open-sips"));
    expect(onOpenSips).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("holdings-panel-close")).toBeNull();
  });

  it("opens the existing Futures screen without creating an account", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const before = store.getState().futuresAccounts;
    const onOpenFutures = jest.fn();
    const screen = await render(<HoldingsScreen onOpenFutures={onOpenFutures} store={store} />);
    await fireEvent.press(screen.getByTestId("holdings-add-button"));
    await fireEvent.press(screen.getByTestId("holdings-open-futures"));
    expect(onOpenFutures).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("holdings-panel-close")).toBeNull();
    expect(store.getState().futuresAccounts).toEqual(before);
  });

  it("excludes legacy PPF and cash from allocation without hiding their records", async () => {
    const store = seedMixedHoldings();
    const cash = {
      ...asset,
      id: "cash-asset",
      symbol: "CASH",
      ticker: "CASH",
      name: "Cash holding",
      assetClass: "cash" as const,
    };
    store.getState().addAsset(cash);
    store
      .getState()
      .addOpeningPosition({
        id: "cash-opening",
        assetId: cash.id,
        quantity: 1,
        averageCostPrice: 10000,
        currentPrice: 10000,
        date: null,
      });
    const screen = await render(
      <HoldingsScreen store={store} onReviewOpeningPosition={jest.fn()} />,
    );
    expect(screen.getByTestId("holding-row-cash-asset")).toBeTruthy();
    expect(
      within(screen.getByTestId(`holding-row-${asset.id}`)).getByText(
        "23.8%",
      ),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId("holding-row-cash-asset")).queryByText(
        /Allocation/,
      ),
    ).toBeNull();
    await fireEvent.press(screen.getByTestId(`holding-row-${asset.id}`));
    expect(screen.getAllByText("23.8%").length).toBeGreaterThan(0);
    expect(screen.getByText("First recorded purchase")).toBeTruthy();
    expect(screen.getByText("20 Apr 2026")).toBeTruthy();
    expect(screen.getByTestId(`holding-quote-context-${asset.id}`)).toHaveTextContent(
      /Stale · Yahoo Finance · as of/,
    );
    await fireEvent.press(screen.getByTestId("holding-detail-back"));
    await fireEvent.press(screen.getByTestId("holdings-ppf-tab"));
    expect(
      within(screen.getByTestId(`holding-row-${debtAsset.id}`)).queryByText(
        /Allocation/,
      ),
    ).toBeNull();
    await fireEvent.press(screen.getByTestId(`holding-row-${debtAsset.id}`));
    expect(screen.getByText("Unavailable")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("holding-view-records"));
    expect(
      screen.getByTestId("review-opening-position-opening-ppf"),
    ).toBeTruthy();
  });

  it("keeps pending status readable while masking wealth", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addAsset(asset);
    store.getState().addTrade(buyTrade);
    store.getState().updatePreferences({ maskWealthValues: true });
    const { getAllByLabelText, getByText, getAllByText, getByTestId } = await render(
      <HoldingsScreen store={store} />,
    );
    expect(getByText("Valuation pending")).toBeTruthy();
    // With no price, the row keeps the invested basis (masked) in place of P&L.
    const invested = within(getByTestId(`holding-invested-${asset.id}`));
    expect(invested.getByText("Invested")).toBeTruthy();
    expect(invested.getByText(MASKED_INR_VALUE)).toBeTruthy();
    expect(within(getByTestId(`holding-row-${asset.id}`)).queryByTestId(`holding-pnl-${asset.id}`)).toBeNull();
    expect(within(getByTestId(`holding-row-${asset.id}`)).queryByTestId(
      `holding-weight-track-${asset.id}`,
      { includeHiddenElements: true },
    )).toBeNull();
    expect(getAllByText(MASKED_INR_VALUE).length).toBeGreaterThan(0);
    expect(
      getAllByLabelText(MASKED_VALUE_ACCESSIBILITY_LABEL).length,
    ).toBeGreaterThan(0);
    await fireEvent.press(getByTestId(`holding-row-${asset.id}`));
    // Unrealised P&L, current price, holdings share and XIRR (#877, #875).
    const expanded = within(getByTestId(`holding-expanded-${asset.id}`));
    expect(expanded.getAllByText("Unavailable")).toHaveLength(4);
    expect(within(getByTestId("holding-detail-pnl")).getByText("Unavailable")).toBeTruthy();
    expect(within(getByTestId("holding-detail-pair")).getByText("Invested in remaining units")).toBeTruthy();
    expect(expanded.queryByTestId("holding-detail-pnl-percent")).toBeNull();
    expect(getByTestId("holding-xirr-unavailable")).toBeTruthy();
  });

  it("keeps per-unit prices and percentages visible in masked expanded holdings", async () => {
    const store = seedMixedHoldings();
    store.getState().updatePreferences({ maskWealthValues: true });
    const { getByTestId } = await render(<HoldingsScreen store={store} />);
    await fireEvent.press(getByTestId(`holding-row-${asset.id}`));
    const details = within(getByTestId(`holding-expanded-${asset.id}`));
    expect(details.getByText("₹100.00")).toBeTruthy();
    expect(details.getByText("₹125.00")).toBeTruthy();
    expect(details.getAllByText(MASKED_INR_VALUE).length).toBeGreaterThan(0);
  });

  it("shows masked P&L in a neutral colour, without a sign (#656)", async () => {
    const store = seedMixedHoldings();
    store.getState().updatePreferences({ maskWealthValues: true });
    const { getByTestId } = await render(<HoldingsScreen store={store} />);

    const rowPnl = within(getByTestId(`holding-pnl-${asset.id}`)).getByText(MASKED_INR_VALUE);
    expect(rowPnl).toHaveStyle({ color: colors.text.primary });
    expect(rowPnl.props.accessibilityLabel).toBe(MASKED_VALUE_ACCESSIBILITY_LABEL);
    await fireEvent.press(getByTestId(`holding-row-${asset.id}`));
    expect(within(getByTestId("holding-detail-pnl")).getByText(MASKED_INR_VALUE))
      .toHaveStyle({ color: colors.text.primary });
  });

  it("shows pending valuation actions without presenting zero as current value", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const onReviewOpeningPosition = jest.fn();
    store.getState().addAsset(asset);
    store.getState().addOpeningPosition({
      assetId: asset.id,
      averageCostPrice: 100,
      date: "2026-04-20",
      id: "opening-pending",
      quantity: 2,
    });
    const { getByTestId, getByText } = await render(
      <HoldingsScreen
        onReviewOpeningPosition={onReviewOpeningPosition}
        store={store}
      />,
    );

    expect(getByTestId("holdings-pending-valuations")).toBeTruthy();
    expect(getByText("1 valuation pending")).toBeTruthy();
    expect(getByText("Valuation pending")).toBeTruthy();
    expect(
      within(getByTestId(`holding-row-${asset.id}`)).getByText("Invested"),
    ).toBeTruthy();
    expect(
      within(getByTestId(`holding-row-${asset.id}`)).getByText("₹200"),
    ).toBeTruthy();

    await fireEvent.press(getByTestId(`holding-row-${asset.id}`));
    await fireEvent.press(getByTestId(`holding-enter-manual-price-${asset.id}`));

    expect(onReviewOpeningPosition).toHaveBeenCalledWith("opening-pending");
  });

  it("withholds incomplete allocation in insights and the high-allocation filter", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addAsset(asset);
    store.getState().addOpeningPosition({
      assetId: asset.id,
      averageCostPrice: 100,
      date: null,
      id: "opening-pending",
      quantity: 2,
    });
    const { getByTestId, getByText, queryByText } = await render(
      <HoldingsScreen store={store} />,
    );
    await fireEvent.press(getByTestId("holdings-filter-toggle"));
    expect(
      getByTestId("holdings-filter-high-allocation").props.accessibilityState
        .disabled,
    ).toBe(true);
    await fireEvent.press(getByTestId("holdings-insights-button"));
    expect(getByText("Awaiting valuation")).toBeTruthy();
    expect(getByText("Asset mix unavailable")).toBeTruthy();
    expect(
      getByText("Unavailable while a market holding needs a price."),
    ).toBeTruthy();
    expect(queryByText(/0.00%/)).toBeNull();
  });

  it.each([true, false])("honors reduced motion (%s) for panels", async (reduced) => {
    jest.mocked(useReducedMotion).mockReturnValue(reduced);
    jest.mocked(withTiming).mockClear();
    const screen = await render(<HoldingsScreen store={seedMixedHoldings()} />);
    await fireEvent.press(screen.getByTestId("holdings-more-button"));
    // The sheet slides itself (#784): the modal never animates, and with
    // reduced motion the sheet is placed without a slide.
    expect(getByComponentType(screen, Modal).props.animationType).toBe("none");
    expect(jest.mocked(withTiming).mock.calls.length > 0).toBe(!reduced);
    jest.mocked(useReducedMotion).mockReturnValue(false);
  });

  it("shows an empty state with an Add Holding action", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const onAddTrade = jest.fn();

    const { getByTestId, getByText } = await render(
      <HoldingsScreen store={store} onAddTrade={onAddTrade} />,
    );

    expect(getByTestId("holdings-screen")).toBeTruthy();
    expect(getByTestId("add-trade-button")).toBeTruthy();
    expect(getByText("No holdings yet")).toBeTruthy();
    expect(
      getByText(
        "Holdings are created automatically from your portfolio entries.",
      ),
    ).toBeTruthy();

    await fireEvent.press(getByText("Add Holding"));

    expect(onAddTrade).toHaveBeenCalledTimes(1);
  });

  it("shows the locked review hierarchy and compact holding information", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addAsset(asset);
    store.getState().addTrade(buyTrade);
    store.getState().upsertQuote({
      asOf: "2026-04-20T10:00:00.000Z",
      assetId: asset.id,
      currency: "INR",
      price: 125,
      source: "yahoo",
    });

    const { getAllByText, getByTestId, getByText, queryByTestId, queryByText } = await render(
      <HoldingsScreen store={store} />,
    );

    expect(getByTestId("holdings-insights-button")).toBeTruthy();
    expect(queryByText("Dominant position")).toBeNull();
    expect(queryByText("Best return")).toBeNull();
    expect(queryByText("Top 3")).toBeNull();
    expect(queryByTestId("holdings-filter-winners")).toBeNull();
    // One type only: no type menu on the toolbar.
    expect(queryByTestId("holdings-type-toggle")).toBeNull();
    await fireEvent.press(getByTestId("holdings-filter-toggle"));
    expect(getByTestId("holdings-filter-winners").props.accessibilityLabel).toBe("Winners, 1");
    expect(getByTestId("holdings-filter-losers").props.accessibilityLabel).toBe("Losers, 0");
    expect(getByTestId("holdings-filter-high-allocation").props.accessibilityLabel).toBe("High allocation, 1");
    // Nothing to clear until a result or order is chosen.
    expect(queryByTestId("holdings-panel-clear")).toBeNull();
    await fireEvent.press(getByTestId("holdings-panel-close"));
    expect(getAllByText("Reliance Industries").length).toBeGreaterThan(0);
    expect(getByText("RELIANCE · Stock")).toBeTruthy();
    expect(getByText("₹250")).toBeTruthy();
    expect(getByText("+25.00%")).toBeTruthy();
    const row = within(getByTestId(`holding-row-${asset.id}`));
    // Two-line row (#873): no repeated labels, and invested moves to detail.
    expect(row.queryByText("Invested")).toBeNull();
    expect(row.queryByText("₹200")).toBeNull();
    expect(row.queryByText("Holding P&L")).toBeNull();
    expect(row.queryByText("Holding P&L %")).toBeNull();
    expect(row.queryByText("Weight")).toBeNull();
    const amount = within(getByTestId(`holding-pnl-${asset.id}`));
    const percentage = within(getByTestId(`holding-pnl-percent-${asset.id}`));
    expect(amount.getByText("+₹50")).toBeTruthy();
    expect(amount.queryByText("+25.00%")).toBeNull();
    expect(percentage.getByText("+25.00%")).toBeTruthy();
    expect(percentage.queryByText("+₹50")).toBeNull();
    expect(row.getByText("+₹50")).toBeTruthy();
    expect(row.getByText("+₹50")).toHaveStyle({
      color: colors.profit,
      fontVariant: ["tabular-nums"],
    });
    expect(within(getByTestId(`holding-weight-${asset.id}`)).getByText("100.0%")).toBeTruthy();
    expect(getByTestId(`holding-weight-track-${asset.id}`, { includeHiddenElements: true })
      .props.children.props.style).toEqual(expect.arrayContaining([{ width: "100%" }]));
    expect(queryByText("Live price")).toBeNull();
    expect(queryByText("Manual price")).toBeNull();
    expect(queryByText(/fallback/i)).toBeNull();
    expect(queryByText("Quantity")).toBeNull();
    expect(queryByText(/LTCG/i)).toBeNull();

    await fireEvent.press(getByTestId("holdings-insights-button"));
    expect(getByText("Dominant position")).toBeTruthy();
    expect(getByText("Asset mix")).toBeTruthy();
  });

  it("keeps fund identity useful, formats tiny weights, and exposes a complete spoken summary", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const fund: Asset = {
      assetClass: "stock",
      currency: "INR",
      id: "asset-index-fund",
      instrumentType: "mutualFund",
      name: "ICICI Prudential Nifty IT Index Fund - Direct Plan - Growth",
      symbol: "INF109KC13E2",
      ticker: "INF109KC13E2",
    };
    const largeHolding: Asset = {
      ...asset,
      id: "asset-large",
      name: "Large holding",
      symbol: "LARGE",
      ticker: "LARGE.NS",
    };
    store.getState().addAsset(fund);
    store.getState().addAsset(largeHolding);
    store.getState().addOpeningPosition({
      assetId: fund.id,
      averageCostPrice: 1,
      currentPrice: 1,
      date: "2026-04-20",
      id: "opening-fund",
      quantity: 1,
    });
    store.getState().addOpeningPosition({
      assetId: largeHolding.id,
      averageCostPrice: 10_000,
      currentPrice: 10_000,
      date: "2026-04-20",
      id: "opening-large",
      quantity: 1,
    });

    const screen = await render(<HoldingsScreen store={store} />);
    const fundRow = screen.getByTestId(`holding-row-${fund.id}`);
    const spokenSummary = fundRow.props.accessibilityLabel as string;

    expect(fundRow).toHaveTextContent(/Mutual Fund · Equity.*Manual/u);
    expect(within(fundRow).queryByText(/INF109KC13E2/u)).toBeNull();
    expect(
      within(screen.getByTestId(`holding-weight-${fund.id}`)).getByText(
        "<0.1%",
      ),
    ).toBeTruthy();
    expect(spokenSummary).toContain("Current value ₹1.00");
    expect(spokenSummary).toContain("Invested ₹1.00");
    expect(spokenSummary).toContain("Unrealised P and L ₹0.00, 0.00%");
    expect(spokenSummary).toContain("Weight <0.1%");
    const track = screen.getByTestId(`holding-weight-track-${fund.id}`, {
      includeHiddenElements: true,
    });
    const width = track.props.children.props.style[1].width as string;
    expect(parseFloat(width)).toBeGreaterThan(0);
    expect(parseFloat(width)).toBeLessThan(0.1);
  });

  it("keeps spoken wealth amounts private while preserving signed return context", async () => {
    const store = seedMixedHoldings();
    store.getState().updatePreferences({ maskWealthValues: true });
    const screen = await render(<HoldingsScreen store={store} />);
    const row = screen.getByTestId(`holding-row-${asset.id}`);
    const spokenSummary = row.props.accessibilityLabel as string;

    expect(spokenSummary).toContain("Current value hidden");
    expect(spokenSummary).toContain("Invested value hidden");
    expect(spokenSummary).toContain("Unrealised P and L hidden, +25.00%");
    expect(spokenSummary).not.toContain("₹250.00");
    expect(spokenSummary).not.toContain("₹200.00");
  });

  it("keeps scannable holdings and exposure while hiding review prompts in Minimal mode", async () => {
    const store = seedMixedHoldings();
    store.getState().updatePreferences({ displayMode: "minimal" });

    const { getAllByText, getByTestId, getByText, queryByTestId, queryByText } = await render(
      <HoldingsScreen store={store} />,
    );

    expect(queryByTestId("holdings-insights-button")).toBeNull();
    expect(getAllByText("Reliance Industries").length).toBeGreaterThan(0);
    expect(queryByTestId(`holding-invested-${asset.id}`)).toBeNull();
    expect(queryByTestId(`holding-pnl-${asset.id}`)).toBeNull();
    expect(getByTestId(`holding-row-${asset.id}`).props.accessibilityLabel).not.toContain("Invested");
    expect(getByTestId(`holding-weight-${asset.id}`)).toBeTruthy();
    expect(queryByText("+25.00%")).toBeNull();
    expect(queryByTestId("holdings-list-footnote")).toBeNull();
    await fireEvent.press(getByTestId(`holding-row-${asset.id}`));
    expect(getByText("+25.00%")).toHaveStyle({ color: colors.profit });
    expect(getByText("Invested in remaining units")).toBeTruthy();
    expect(within(getByTestId(`holding-expanded-${asset.id}`)).getAllByText("₹200.00").length).toBeGreaterThan(0);
    expect(queryByText("Dominant position")).toBeNull();
    expect(queryByText("Best return")).toBeNull();
  });

  it.each(["standard", "minimal"] as const)("keeps %s rows compact without removing their weight or detail access", async (displayMode) => {
    const store = seedMixedHoldings();
    store.getState().updatePreferences({ displayMode });
    const view = await render(<HoldingsScreen store={store} />);
    const row = view.getByTestId(`holding-row-${asset.id}`);
    expect(Boolean(view.queryByTestId("holdings-list-footnote"))).toBe(displayMode === "standard");
    expect(row).toHaveStyle({ paddingVertical: 12, gap: 8 });
    expect(view.getByTestId(`holding-weight-track-${asset.id}`, { includeHiddenElements: true })).toHaveStyle({ height: 3 });
    expect(view.getByTestId(`holding-weight-${asset.id}`)).toBeTruthy();
    await fireEvent.press(row);
    expect(view.getByText("Invested in remaining units")).toBeTruthy();
    expect(view.getByTestId(`holding-quantity-${asset.id}`)).toBeTruthy();
  });

  it("opens separate details and preserves search and filter on both back actions", async () => {
    const screen = await render(<HoldingsScreen store={seedMixedHoldings()} />);
    await fireEvent.changeText(
      screen.getByTestId("holdings-search-input"),
      "Reliance",
    );
    await fireEvent.press(screen.getByTestId("holdings-filter-toggle"));
    await fireEvent.press(screen.getByTestId("holdings-filter-winners"));
    await fireEvent.press(screen.getByTestId("holdings-panel-close"));
    const list = screen.getByTestId("holdings-list");
    await fireEvent.press(screen.getByTestId(`holding-row-${asset.id}`));
    expect(screen.getByTestId("holding-detail-modal")).toBeTruthy();
    expect(within(list).queryByText("Quantity")).toBeNull();
    expect(screen.getByTestId(`holding-quantity-${asset.id}`)).toBeTruthy();
    expect(screen.getByText("Avg cost")).toBeTruthy();
    expect(screen.getByTestId(`holding-quote-context-${asset.id}`)).toHaveTextContent(
      /Stale · Yahoo Finance · as of/,
    );
    await fireEvent.press(screen.getByTestId("holding-detail-back"));
    expect(screen.queryByTestId("holding-detail-modal")).toBeNull();
    expect(screen.getByTestId("holdings-search-input").props.value).toBe(
      "Reliance",
    );
    expect(screen.getByTestId("holdings-filter-label")).toHaveTextContent("Filter · Winners");
    await fireEvent.press(screen.getByTestId(`holding-row-${asset.id}`));
    await act(() => {
      screen.getByTestId("holding-detail-modal").props.onRequestClose();
    });
    expect(screen.queryByTestId("holding-detail-modal")).toBeNull();
    expect(screen.getByTestId("holdings-search-input").props.value).toBe(
      "Reliance",
    );
  });

  it.each(["standard", "minimal"] as const)("keeps labelled values, position and history in %s details without changing records", async (displayMode) => {
    const store = seedMixedHoldings();
    store.getState().updatePreferences({ displayMode });
    const records = store.getState().trades;
    const view = await render(<HoldingsScreen store={store} />);
    await fireEvent.press(view.getByTestId(`holding-row-${asset.id}`));
    const valuation = within(view.getByTestId("holding-detail-valuation"));
    expect(valuation.getByText("Current value")).toBeTruthy();
    expect(valuation.getByText("Invested in remaining units")).toBeTruthy();
    expect(valuation.getByTestId("holding-detail-pnl")).toBeTruthy();
    expect(valuation.getByTestId("holding-detail-pnl-percent")).toBeTruthy();
    expect(within(view.getByTestId("holding-detail-position")).getByRole("header", { name: "Your position" })).toBeTruthy();
    expect(within(view.getByTestId("asset-history-panel")).getByRole("header", { name: "History" })).toBeTruthy();
    expect(store.getState().trades).toBe(records);
  });

  it("exposes a Sell / redeem action from expanded holding details", async () => {
    const store = seedMixedHoldings();
    const onSellRedeem = jest.fn();
    const screen = await render(
      <HoldingsScreen store={store} onSellRedeem={onSellRedeem} />,
    );

    await fireEvent.press(screen.getByTestId(`holding-row-${asset.id}`));
    const detailChildren = screen
      .getByTestId(`holding-expanded-${asset.id}`)
      .children.filter((child: unknown) => typeof child !== "string") as Array<{
        props: { children?: unknown; testID?: string };
      }>;
    const actionsIndex = detailChildren.findIndex(
      (child) => child.props.testID === "holding-primary-actions",
    );
    const positionIndex = detailChildren.findIndex(
      (child) => child.props.testID === "holding-detail-position",
    );
    const valuationIndex = detailChildren.findIndex(
      (child) => child.props.testID === "holding-detail-valuation",
    );
    const historyIndex = detailChildren.findIndex(
      (child) => child.props.testID === "asset-history-panel",
    );
    expect(actionsIndex).toBeGreaterThan(-1);
    expect(positionIndex).toBeGreaterThan(-1);
    // Answer, then evidence (history before position), then actions (#877).
    expect(valuationIndex).toBe(1);
    expect(historyIndex).toBeGreaterThan(valuationIndex);
    expect(historyIndex).toBeLessThan(positionIndex);
    expect(positionIndex).toBeLessThan(actionsIndex);
    expect(within(detailChildren[actionsIndex] as never).getByRole("header", { name: "Actions" })).toBeTruthy();
    await fireEvent.press(screen.getByTestId(`holding-sell-redeem-${asset.id}`));

    expect(onSellRedeem).toHaveBeenCalledWith(asset.id);
    expect(screen.getByTestId("holding-detail-modal").props.visible).toBe(true);
    expect(store.getState().trades).toHaveLength(1);
  });

  it("retains the selected holding when returning from purchase", async () => {
    const store = seedMixedHoldings();
    const onRecordPurchase = jest.fn();
    const ui = (isActive: boolean) => <SafeAreaProvider initialMetrics={testSafeAreaMetrics}>
      <HoldingsScreen store={store} onRecordPurchase={onRecordPurchase} isActive={isActive} />
    </SafeAreaProvider>;
    const screen = await renderNative(ui(true));
    await fireEvent.press(screen.getByTestId(`holding-row-${asset.id}`));
    await fireEvent.press(screen.getByTestId(`holding-record-purchase-${asset.id}`));
    expect(onRecordPurchase).toHaveBeenCalledWith(asset.id);
    await screen.rerender(ui(false));
    expect(screen.queryByTestId("holding-detail-modal")).toBeNull();
    await screen.rerender(ui(true));
    expect(screen.getByTestId(`holding-expanded-${asset.id}`)).toBeTruthy();
  });

  it("hides child-route details while inactive and restores their scroll context", async () => {
    const store = seedMixedHoldings();
    const onSellRedeem = jest.fn();
    const scrollTo = jest
      .spyOn(ScrollView.prototype, "scrollTo")
      .mockImplementation(() => undefined);
    const ui = (isActive: boolean) => (
      <SafeAreaProvider initialMetrics={testSafeAreaMetrics}>
        <HoldingsScreen
          isActive={isActive}
          onReviewTrades={jest.fn()}
          onSellRedeem={onSellRedeem}
          store={store}
        />
      </SafeAreaProvider>
    );
    const screen = await renderNative(ui(true));

    await fireEvent.changeText(screen.getByTestId("holdings-search-input"), "Reliance");
    await fireEvent.press(screen.getByTestId("holdings-filter-toggle"));
    await fireEvent.press(screen.getByTestId("holdings-filter-winners"));
    await fireEvent.press(screen.getByTestId("holdings-panel-close"));
    await fireEvent.press(screen.getByTestId(`holding-row-${asset.id}`));
    await fireEvent.press(screen.getByTestId("holding-view-records"));
    expect(screen.getByTestId(`review-transactions-${asset.id}`)).toBeTruthy();
    await fireEvent.scroll(screen.getByTestId("holding-detail-scroll"), {
      nativeEvent: { contentOffset: { y: 240 } },
    });
    await fireEvent.press(screen.getByTestId(`holding-sell-redeem-${asset.id}`));

    await screen.rerender(ui(false));
    expect(screen.queryByTestId("holding-detail-modal")).toBeNull();

    await screen.rerender(ui(true));
    await act(() => {
      screen.getByTestId("holding-detail-modal").props.onShow();
    });

    expect(scrollTo).toHaveBeenLastCalledWith({ animated: false, y: 240 });
    expect(screen.getByTestId(`review-transactions-${asset.id}`)).toBeTruthy();
    expect(screen.getByTestId("holdings-search-input").props.value).toBe(
      "Reliance",
    );
    expect(screen.getByTestId("holdings-filter-label")).toHaveTextContent("Filter · Winners");
    scrollTo.mockRestore();
  });

  it("returns to the preserved list when a mutation removes the selected holding", async () => {
    const store = seedMixedHoldings();
    const screen = await render(<HoldingsScreen store={store} />);

    await fireEvent.changeText(screen.getByTestId("holdings-search-input"), "Reliance");
    await fireEvent.press(screen.getByTestId(`holding-row-${asset.id}`));
    await act(() => {
      store.getState().addTrade({
        assetId: asset.id,
        date: "2026-04-21",
        id: "trade-full-sale",
        pricePerUnit: 110,
        quantity: 2,
        totalValue: 220,
        type: "sell",
      });
    });

    expect(screen.queryByTestId("holding-detail-modal")).toBeNull();
    expect(screen.getByTestId("holdings-search-input").props.value).toBe(
      "Reliance",
    );
    expect(screen.getByText("No holdings match")).toBeTruthy();
  });

  it("opens a scalable transaction history from an expanded holding", async () => {
    const store = seedMixedHoldings();
    const onReviewTrades = jest.fn();
    const { getByTestId } = await render(
      <HoldingsScreen store={store} onReviewTrades={onReviewTrades} />,
    );

    await fireEvent.press(getByTestId(`holding-row-${asset.id}`));
    await fireEvent.press(getByTestId("holding-view-records"));
    await fireEvent.press(getByTestId(`review-transactions-${asset.id}`));

    expect(onReviewTrades).toHaveBeenCalledWith(asset.id);
    expect(getByTestId("holding-detail-modal")).toBeTruthy();
  });

  it("keeps all transaction history reachable after a holding is fully sold", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const onReviewAllTrades = jest.fn();
    const onManageAssets = jest.fn();
    store.getState().addAsset(asset);
    store.getState().addTrade(buyTrade);
    store.getState().addTrade({
      ...buyTrade,
      id: "trade-sale",
      totalValue: 220,
      type: "sell",
    });
    const { getByTestId, getByText } = await render(
      <HoldingsScreen
        onManageAssets={onManageAssets}
        onReviewAllTrades={onReviewAllTrades}
        store={store}
      />,
    );

    expect(getByText("No holdings yet")).toBeTruthy();
    await fireEvent.press(getByTestId("holdings-more-button"));
    await fireEvent.press(getByTestId("holdings-transactions-button"));
    expect(onReviewAllTrades).toHaveBeenCalledTimes(1);
    await fireEvent.press(getByTestId("holdings-more-button"));
    await fireEvent.press(getByTestId("holdings-manage-assets-button"));
    expect(onManageAssets).toHaveBeenCalledTimes(1);
  });

  it("exposes each opening record for correction without treating trades as openings", async () => {
    const store = seedMixedHoldings();
    const onReviewOpeningPosition = jest.fn();
    const { getByTestId, queryByTestId } = await render(
      <HoldingsScreen
        onReviewOpeningPosition={onReviewOpeningPosition}
        store={store}
      />,
    );

    await fireEvent.press(getByTestId(`holding-row-${asset.id}`));
    expect(queryByTestId("review-opening-position-opening-ppf")).toBeNull();
    expect(queryByTestId("review-opening-position-opening-bitcoin")).toBeNull();

    await fireEvent.press(getByTestId("holding-detail-back"));
    await fireEvent.press(getByTestId("holdings-ppf-tab"));
    await fireEvent.press(getByTestId(`holding-row-${debtAsset.id}`));
    await fireEvent.press(getByTestId("holding-view-records"));
    await fireEvent.press(getByTestId("review-opening-position-opening-ppf"));

    expect(onReviewOpeningPosition).toHaveBeenCalledWith("opening-ppf");
  });

  it("shows one calm completion message after correction", async () => {
    const store = seedMixedHoldings();
    const { getByTestId, getByText } = await render(
      <HoldingsScreen
        statusMessage="Portfolio history updated."
        store={store}
      />,
    );

    expect(getByTestId("holdings-status-message")).toBeTruthy();
    expect(getByText("Portfolio history updated.")).toBeTruthy();
  });

  it("shows correction completion feedback inside restored holding details", async () => {
    const store = seedMixedHoldings();
    const screen = await render(
      <HoldingsScreen
        statusMessage="Portfolio history updated."
        store={store}
      />,
    );

    await fireEvent.press(screen.getByTestId(`holding-row-${asset.id}`));

    expect(screen.getByTestId("holding-detail-status-message")).toBeTruthy();
    expect(screen.getAllByText("Portfolio history updated.")).toHaveLength(2);
  });

  it("wires header Add Holding and value masking actions", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addAsset(asset);
    store.getState().addTrade(buyTrade);
    const onAddTrade = jest.fn();

    const { getByTestId } = await render(
      <HoldingsScreen store={store} onAddTrade={onAddTrade} />,
    );

    await fireEvent.press(getByTestId("holdings-add-button"));
    await fireEvent.press(getByTestId("add-one-holding-option"));
    expect(onAddTrade).toHaveBeenCalledTimes(1);

    await fireEvent.press(getByTestId("holdings-more-button"));
    await fireEvent.press(getByTestId("holdings-mask-toggle"));
    expect(store.getState().preferences.maskWealthValues).toBe(true);
  });

  it("lets the user choose one or multiple holdings from the header action", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const onAddTrade = jest.fn();
    const onQuickSetup = jest.fn();
    const onImportHoldings = jest.fn();
    const onImportTransactions = jest.fn();
    const { getByTestId, getByText } = await render(
      <HoldingsScreen
        onAddTrade={onAddTrade}
        onImportHoldings={onImportHoldings}
        onImportTransactions={onImportTransactions}
        onQuickSetup={onQuickSetup}
        quickSetupSavedCount={2}
        store={store}
      />,
    );

    await fireEvent.press(getByTestId("holdings-add-button"));
    expect(getByText("Continue setup (2 saved)")).toBeTruthy();
    await fireEvent.press(getByTestId("add-one-holding-option"));
    expect(onAddTrade).toHaveBeenCalledTimes(1);

    await fireEvent.press(getByTestId("holdings-add-button"));
    await fireEvent.press(getByTestId("add-multiple-holdings-option"));
    expect(onQuickSetup).toHaveBeenCalledTimes(1);

    await fireEvent.press(getByTestId("holdings-add-button"));
    await fireEvent.press(getByTestId("import-holdings-csv-option"));
    expect(onImportHoldings).toHaveBeenCalledTimes(1);

    await fireEvent.press(getByTestId("holdings-add-button"));
    await fireEvent.press(getByTestId("import-transactions-csv-option"));
    expect(onImportTransactions).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["with recorded Cash", true, ["record-purchase-option", "add-one-holding-option"]],
    ["without Cash", false, ["add-one-holding-option", "record-purchase-option"]],
  ] as const)("leads the Add sheet with one primary action %s and keeps every destination", async (_, withCash, lead) => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    if (withCash) {
      store.getState().addCashEntry({ id: "deposit", date: "2026-08-01", amount: 1000,
        label: "Deposit", purpose: "capitalContribution", type: "addition" });
    }
    const handlers = {
      onAddEpfAccount: jest.fn(), onAddPpfAccount: jest.fn(), onAddTrade: jest.fn(),
      onImportHoldings: jest.fn(), onImportTransactions: jest.fn(), onOpenFutures: jest.fn(),
      onOpenSips: jest.fn(), onQuickSetup: jest.fn(), onRecordPurchase: jest.fn(),
    };
    const screen = await render(<HoldingsScreen store={store} {...handlers} />);
    await fireEvent.press(screen.getByTestId("holdings-add-button"));

    const options = [
      ...lead,
      "add-multiple-holdings-option",
      "holdings-open-sips",
      "add-ppf-account",
      "add-epf-account-option",
      "holdings-open-futures",
      "import-holdings-csv-option",
      "import-transactions-csv-option",
    ];
    const order = testIdOrder(screen.toJSON()).filter((id) => options.includes(id));
    expect(order).toEqual(options);
    // The primary action is a filled button; every other option is a quiet row with a description.
    expect(screen.getByTestId(lead[0]).props.accessibilityLabel).not.toMatch(/, /u);
    expect(screen.getByTestId(lead[1]).props.accessibilityLabel).toMatch(/, /u);
    expect(screen.getByText("Add an account")).toBeTruthy();
    expect(screen.getByText("Import")).toBeTruthy();

    for (const id of options) {
      await fireEvent.press(screen.getByTestId("holdings-add-button"));
      await fireEvent.press(screen.getByTestId(id));
    }
    for (const handler of Object.values(handlers)) expect(handler).toHaveBeenCalledTimes(1);
  });

  it("opens the Add menu from a requested route signal and acknowledges it", async () => {
    const onAddMenuOpened = jest.fn();
    const { getByText } = await render(
      <HoldingsScreen
        onAddMenuOpened={onAddMenuOpened}
        openAddMenu
        store={createPortfolioStore({ storage: createMemoryJsonStorage() })}
      />,
    );

    expect(getByText("Add holdings")).toBeTruthy();
    expect(onAddMenuOpened).toHaveBeenCalledTimes(1);
  });

  it("opens the same Add modal with import choices from an empty portfolio setup action", async () => {
    const onQuickSetup = jest.fn();
    const onImportHoldings = jest.fn();
    const onImportTransactions = jest.fn();
    const { getByTestId, getByText } = await render(
      <HoldingsScreen
        onImportHoldings={onImportHoldings}
        onImportTransactions={onImportTransactions}
        onQuickSetup={onQuickSetup}
        store={createPortfolioStore({ storage: createMemoryJsonStorage() })}
      />,
    );

    await fireEvent.press(getByTestId("quick-setup-button"));
    expect(getByText("Add holdings")).toBeTruthy();
    expect(getByTestId("import-holdings-csv-option")).toBeTruthy();
    expect(getByTestId("import-transactions-csv-option")).toBeTruthy();
    expect(onQuickSetup).not.toHaveBeenCalled();
  });

  it("keeps active setup visible above a populated holdings list", async () => {
    const store = seedMixedHoldings();
    const onQuickSetup = jest.fn();
    const { getByTestId, getByText } = await render(
      <HoldingsScreen
        onQuickSetup={onQuickSetup}
        quickSetupSavedCount={2}
        store={store}
      />,
    );

    expect(getByText("Resume setup")).toBeTruthy();
    expect(getByText("2 saved locally.")).toBeTruthy();
    await fireEvent.press(getByTestId("holdings-continue-setup-button"));
    expect(onQuickSetup).toHaveBeenCalledTimes(1);
  });

  it("filters visible holdings by winners, losers, high allocation, and search", async () => {
    const store = seedMixedHoldings();

    const { getByTestId, queryByTestId } = await render(
      <HoldingsScreen store={store} />,
    );
    const getList = () => within(getByTestId("holdings-list"));

    expect(getList().getByText("Reliance Industries")).toBeTruthy();
    expect(getList().getByText("Bitcoin")).toBeTruthy();
    expect(getList().queryByText("Public Provident Fund")).toBeNull();
    expect(queryByTestId("holdings-filter-losers")).toBeNull();

    await fireEvent.press(getByTestId("holdings-filter-toggle"));
    await fireEvent.press(getByTestId("holdings-filter-losers"));
    expect(getByTestId("holdings-filter-losers").props.accessibilityState.checked).toBe(true);
    expect(getByTestId("holdings-filter-label")).toHaveTextContent("Filter · Losers");
    expect(getList().queryByText("Reliance Industries")).toBeNull();
    expect(getList().queryByText("Public Provident Fund")).toBeNull();
    expect(getList().getByText("Bitcoin")).toBeTruthy();

    await fireEvent.press(getByTestId("holdings-filter-winners"));
    expect(getList().getByText("Reliance Industries")).toBeTruthy();
    expect(getList().queryByText("Bitcoin")).toBeNull();
    expect(getList().queryByText("Public Provident Fund")).toBeNull();

    await fireEvent.press(getByTestId("holdings-filter-high-allocation"));
    expect(getList().getByText("Reliance Industries")).toBeTruthy();
    expect(getList().getByText("23.8%")).toBeTruthy();
    expect(getList().getByText("Bitcoin")).toBeTruthy();
    expect(getList().queryByText("Public Provident Fund")).toBeNull();

    // A second tap on the chosen result goes back to every result.
    await fireEvent.press(getByTestId("holdings-filter-high-allocation"));
    expect(getByTestId("holdings-filter-high-allocation").props.accessibilityState.checked).toBe(false);
    expect(getByTestId("holdings-filter-label")).toHaveTextContent(/^Filter$/u);
    await fireEvent.press(getByTestId("holdings-panel-close"));
    await fireEvent.changeText(getByTestId("holdings-search-input"), "reliance");

    expect(getList().getByText("Reliance Industries")).toBeTruthy();
    expect(getList().queryByText("Public Provident Fund")).toBeNull();
  });

  it("shows one type from the toolbar menu and sorts the list from the Filter sheet (#860)", async () => {
    const { getByTestId, queryByTestId } = await render(<HoldingsScreen store={seedMixedHoldings()} />);
    const rowOrder = () => within(getByTestId("holdings-list"))
      .getAllByTestId(/^holding-row-/u)
      .map((row) => row.props.testID);

    expect(getByTestId("holdings-type-label")).toHaveTextContent("All");
    await fireEvent.press(getByTestId("holdings-type-toggle"));
    // Only the types the list holds.
    expect(getByTestId("holdings-type-stocks")).toBeTruthy();
    expect(queryByTestId("holdings-type-etfs")).toBeNull();
    await fireEvent.press(getByTestId("holdings-type-crypto"));
    expect(queryByTestId("holdings-type-menu")).toBeNull();
    expect(rowOrder()).toEqual([`holding-row-${cryptoAsset.id}`]);
    expect(getByTestId("holdings-type-label")).toHaveTextContent("Crypto");

    // Result counts follow the chosen type.
    await fireEvent.press(getByTestId("holdings-filter-toggle"));
    expect(getByTestId("holdings-filter-winners").props.accessibilityLabel).toBe("Winners, 0");
    expect(getByTestId("holdings-filter-losers").props.accessibilityLabel).toBe("Losers, 1");
    await fireEvent.press(getByTestId("holdings-panel-close"));

    await fireEvent.press(getByTestId("holdings-type-toggle"));
    await fireEvent.press(getByTestId("holdings-type-all"));
    await fireEvent.press(getByTestId("holdings-filter-toggle"));
    await fireEvent.press(getByTestId("holdings-sort-name"));
    expect(rowOrder()).toEqual([`holding-row-${cryptoAsset.id}`, `holding-row-${asset.id}`]);
    expect(getByTestId("holdings-allocation-scope")).toHaveTextContent(/^Name order/u);

    await fireEvent.press(getByTestId("holdings-sort-pnl-pct"));
    // Reliance is up 25%, Bitcoin down 20%.
    expect(rowOrder()).toEqual([`holding-row-${asset.id}`, `holding-row-${cryptoAsset.id}`]);
    expect(getByTestId("holdings-sort-pnl-pct").props.accessibilityState.checked).toBe(true);
    expect(getByTestId("holdings-allocation-scope")).toHaveTextContent(/^P&L % order/u);

    await fireEvent.press(getByTestId("holdings-filter-losers"));
    await fireEvent.press(getByTestId("holdings-panel-clear"));
    expect(getByTestId("holdings-filter-label")).toHaveTextContent(/^Filter$/u);
    expect(getByTestId("holdings-allocation-scope")).toHaveTextContent(/^Value order/u);
    expect(queryByTestId("holdings-panel-clear")).toBeNull();
  });

  it("holds a price's place while quotes load, then says when it is still missing (#783)", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addAsset(asset);
    store.getState().addTrade(buyTrade);
    let finish: (result: QuoteRefreshResult) => void = () => undefined;
    const refreshQuotes = jest
      .fn<Promise<QuoteRefreshResult>, [RefreshQuotesInput]>()
      .mockReturnValue(new Promise((resolve) => { finish = resolve; }));

    const view = await render(
      <HoldingsScreen now={new Date("2026-04-21T10:05:00.000Z")} refreshQuotes={refreshQuotes} store={store} />,
    );
    const scrollView = getByComponentType(view, ScrollView);
    let refreshing: Promise<void> = Promise.resolve();
    await act(async () => {
      refreshing = scrollView.props.refreshControl.props.onRefresh();
    });

    const row = () => within(view.getByTestId(`holding-row-${asset.id}`));
    expect(row().getAllByTestId("skeleton-bar").length).toBeGreaterThan(0);
    expect(row().queryByText("Valuation pending")).toBeNull();

    await act(async () => {
      finish({ failed: [{ assetId: asset.id, error: "Provider unavailable." }], quoteCache: {}, timedOut: [], updated: [] });
      await refreshing;
    });
    expect(row().getByText("Valuation pending")).toBeTruthy();
    expect(row().queryAllByTestId("skeleton-bar")).toHaveLength(0);
  });

  it("refreshes holdings quotes from the screen action", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addAsset(asset);
    store.getState().addTrade(buyTrade);
    store.getState().upsertQuote({
      asOf: "2026-04-20T10:00:00.000Z",
      assetId: asset.id,
      currency: "INR",
      price: 100,
      source: "manual",
    });
    const refreshQuotes = jest
      .fn<Promise<QuoteRefreshResult>, [RefreshQuotesInput]>()
      .mockResolvedValue({
        failed: [],
        quoteCache: {
          [asset.id]: {
            asOf: "2026-04-21T10:00:00.000Z",
            assetId: asset.id,
            currency: "INR",
            price: 150,
            source: "yahoo",
          },
        },
        timedOut: [],
        updated: [asset.id],
      });

    const { getAllByText, container } = await render(
      <HoldingsScreen
        now={new Date("2026-04-21T10:05:00.000Z")}
        store={store}
        refreshQuotes={refreshQuotes}
      />,
    );

    const scrollView = getByComponentType({ container }, ScrollView);
    await act(async () => {
      await scrollView.props.refreshControl.props.onRefresh();
    });

    await waitFor(() => {
      expect(getAllByText("₹300").length).toBeGreaterThan(0);
    });
  });

  it("keeps complete stale and manual price coverage calm", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const secondAsset: Asset = {
      ...asset,
      id: "asset-nifty-etf",
      name: "Nifty 50 ETF",
      symbol: "NIFTYBEES",
      ticker: "NIFTYBEES.NS",
    };
    store.getState().addAsset(asset);
    store.getState().addAsset(secondAsset);
    store.getState().addTrade(buyTrade);
    store.getState().addTrade({
      ...buyTrade,
      assetId: secondAsset.id,
      id: "trade-nifty-etf",
    });
    store.getState().upsertQuote({
      asOf: "2026-04-20T10:00:00.000Z",
      assetId: asset.id,
      currency: "INR",
      price: 125,
      source: "yahoo",
    });
    store.getState().upsertQuote({
      asOf: "2026-04-21T10:00:00.000Z",
      assetId: secondAsset.id,
      currency: "INR",
      price: 110,
      source: "manual",
    });

    const { getByTestId, getByText, queryByText } = await render(
      <HoldingsScreen
        now={new Date("2026-04-21T10:05:00.000Z")}
        store={store}
      />,
    );

    expect(queryByText("Using saved prices")).toBeNull();
    await fireEvent.press(getByTestId("holdings-more-button"));
    await fireEvent.press(getByTestId("holdings-valuation-details-button"));
    expect(
      getByText("Current 0 · Stale 1 · Manual 1 · Missing 0"),
    ).toBeTruthy();
    expect(queryByText("Price coverage needs attention")).toBeNull();
  });

  it("shows aggregate freshness and partial refresh outcomes", async () => {
    const store = seedMixedHoldings();
    const refreshQuotes = jest
      .fn<Promise<QuoteRefreshResult>, [RefreshQuotesInput]>()
      .mockResolvedValue({
        failed: [{ assetId: asset.id, error: "Provider unavailable." }],
        quoteCache: {},
        timedOut: [
          {
            assetId: cryptoAsset.id,
            error: "Quote provider did not respond within 10 seconds.",
          },
        ],
        updated: [],
      });
    const { getByTestId, getByText, container } = await render(
      <HoldingsScreen
        now={new Date("2026-04-20T10:10:00.000Z")}
        refreshQuotes={refreshQuotes}
        store={store}
      />,
    );

    await fireEvent.press(getByTestId("holdings-more-button"));
    await fireEvent.press(getByTestId("holdings-valuation-details-button"));
    expect(
      getByText("Current 1 · Stale 0 · Manual 0 · Missing 2"),
    ).toBeTruthy();
    await fireEvent.press(getByTestId("holdings-panel-close"));

    await act(async () => {
      await getByComponentType({ container }, ScrollView).props.refreshControl.props.onRefresh();
    });

    await waitFor(() => {
      expect(getByText("Refresh partially completed")).toBeTruthy();
    });
    await fireEvent.press(getByTestId("holdings-more-button"));
    await fireEvent.press(getByTestId("holdings-valuation-details-button"));
    expect(
      getByText(
        "Current 1 · Stale 0 · Manual 0 · Missing 2. 1 failed · 1 timed out. Existing prices remain available.",
      ),
    ).toBeTruthy();
  });

  it("does not promise cached prices when all quote attempts fail", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addAsset(asset);
    store.getState().addTrade(buyTrade);
    const refreshQuotes = jest
      .fn<Promise<QuoteRefreshResult>, [RefreshQuotesInput]>()
      .mockResolvedValue({
        failed: [{ assetId: asset.id, error: "Provider unavailable." }],
        quoteCache: {},
        timedOut: [],
        updated: [],
      });
    const { getByTestId, getByText, container } = await render(
      <HoldingsScreen
        now={new Date("2026-04-20T10:10:00.000Z")}
        refreshQuotes={refreshQuotes}
        store={store}
      />,
    );

    await act(async () => {
      await getByComponentType({ container }, ScrollView).props.refreshControl.props.onRefresh();
    });

    await fireEvent.press(getByTestId("holdings-more-button"));
    await fireEvent.press(getByTestId("holdings-valuation-details-button"));
    await waitFor(() => {
      expect(getByText("Quote refresh failed")).toBeTruthy();
    });
    expect(
      getByText(
        "Current 0 · Stale 0 · Manual 0 · Missing 1. 1 failed. No usable prices are available.",
      ),
    ).toBeTruthy();
  });

  it("masks wealth values without hiding quantities or percentages", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().updatePreferences({ maskWealthValues: true });
    store.getState().addAsset(asset);
    store.getState().addTrade(buyTrade);
    store.getState().upsertQuote({
      asOf: "2026-04-20T10:00:00.000Z",
      assetId: asset.id,
      currency: "INR",
      price: 125,
      source: "yahoo",
    });

    const { getAllByText, getByTestId, getByText, queryByText } = await render(
      <HoldingsScreen store={store} />,
    );

    expect(getAllByText(MASKED_INR_VALUE).length).toBeGreaterThan(0);
    expect(getByText("+25.00%")).toBeTruthy();
    expect(queryByText("₹250")).toBeNull();

    await fireEvent.press(getByTestId(`holding-row-${asset.id}`));
    expect(getByText("2")).toBeTruthy();
  });

  it("shows dedicated PPF accounts and opens their account detail", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const account: PpfAccount = {
      balanceAsOf: "2026-07-31",
      confirmedBalance: 100_000,
      createdAt: "2026-08-01T10:00:00.000Z",
      id: "ppf-1",
      nickname: "Primary PPF",
      opening: { financialYearStart: 2020, kind: "financialYear" },
      provider: "India Post",
      status: "active",
    };
    store.getState().addPpfAccount(account);
    const onReviewPpfAccount = jest.fn();
    const { getByTestId, getByText, queryByText } = await render(
      <HoldingsScreen
        now={new Date("2026-08-15T10:00:00.000Z")}
        onReviewPpfAccount={onReviewPpfAccount}
        store={store}
      />,
    );

    expect(getByText("Primary PPF")).toBeTruthy();
    expect(getByText("₹1L")).toBeTruthy();
    expect(queryByText("No market holdings yet")).toBeNull();
    await fireEvent.press(getByTestId(`ppf-account-${account.id}`));
    expect(onReviewPpfAccount).toHaveBeenCalledWith(account.id);
  });

  it("switches the P&L column to today and remembers it (#901)", async () => {
    const fund: Asset = {
      assetClass: "etf", currency: "INR", id: "asset-fund", instrumentType: "mutualFund", name: "Synthetic Flexi Cap Fund",
      symbol: "SYNFLEXI", ticker: "SYNFLEXI",
    };
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addAsset(asset);
    store.getState().addAsset(fund);
    store.getState().addTrade(buyTrade);
    store.getState().addTrade({ ...buyTrade, assetId: fund.id, id: "trade-fund" });
    store.getState().upsertQuote({
      asOf: "2026-04-20T10:00:00.000Z", assetId: asset.id, currency: "INR", dayChangePct: 10, price: 125, source: "yahoo",
    });
    // The last NAV is from the trading day before, so today's isn't out yet.
    store.getState().upsertQuote({ asOf: "2026-04-17", assetId: fund.id, currency: "INR", price: 110, source: "amfi" });
    const screen = await render(<HoldingsScreen now={new Date("2026-04-20T10:10:00.000Z")} store={store} />);

    expect(within(screen.getByTestId(`holding-pnl-percent-${asset.id}`)).getByText("+25.00%")).toBeTruthy();
    expect(screen.getByTestId("holdings-list-footnote")).toHaveTextContent(/since investment/u);
    await fireEvent.press(screen.getByTestId("holdings-change-today"));

    expect(store.getState().preferences.holdingsChangeBasis).toBe("today");
    // ₹250 now, up 10% on the day: ₹22.73 today, against ₹50 since purchase.
    expect(within(screen.getByTestId(`holding-pnl-${asset.id}`)).getByText("+₹23")).toBeTruthy();
    expect(within(screen.getByTestId(`holding-pnl-percent-${asset.id}`)).getByText("+10.00%")).toBeTruthy();
    expect(screen.getByTestId(`holding-today-note-${fund.id}`)).toHaveTextContent("NAV after 9 pm");
    expect(screen.getByTestId(`holding-row-${fund.id}`).props.accessibilityLabel).toContain("Today's change: NAV after 9 pm");
    expect(screen.getByTestId("holdings-list-footnote")).toHaveTextContent(/Change on today's prices/u);
  });
});

describe("Holding details price label (#938)", () => {
  it("reads Fresh for a close fetched just now, as the Dashboard counts it", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addAsset(asset);
    store.getState().addTrade(buyTrade);
    // The 15:30 close, fetched at 22:30 India time.
    store.getState().upsertQuote({
      asOf: "2026-05-20T10:00:00.000Z",
      assetId: asset.id,
      currency: "INR",
      fetchedAt: "2026-05-20T17:00:00.000Z",
      price: 125,
      source: "yahoo",
    });
    const screen = await render(<HoldingsScreen now={new Date("2026-05-20T17:05:00.000Z")} store={store} />);
    await fireEvent.press(screen.getByTestId(`holding-row-${asset.id}`));
    expect(screen.getByTestId(`holding-quote-context-${asset.id}`)).toHaveTextContent(/^Fresh · Yahoo Finance · as of 20 May 2026/);
  });
});
