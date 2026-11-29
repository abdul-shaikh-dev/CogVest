import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import { Dimensions } from "react-native";

import { MASKED_INR_VALUE } from "@/src/components/common";
import { ProgressScreen, ReviewSnapshotScreen } from "@/src/features/progress";
import { useReducedMotionPreference } from "@/src/hooks";
import { createMemoryJsonStorage } from "@/src/services/storage";
import { createPortfolioStore } from "@/src/store";
import { createEpfReportingFixture, epfReportingDate } from "@/src/testing/epfReportingFixture";
import * as visualQaSeed from "@/src/testing/visualQaSeed";
import { monthEndCheckStallMs } from "../useProgress";
import { colors, interaction } from "@/src/theme";
import type { Asset, CashEntry, MonthlySnapshot, OpeningPosition } from "@/src/types";

jest.mock("@/src/hooks", () => ({
  ...jest.requireActual("@/src/hooks"),
  useReducedMotionPreference: jest.fn(() => false),
}));

jest.mock("react-native-safe-area-context", () => {
  const { View } = require("react-native");

  return {
    SafeAreaView: View,
    useSafeAreaInsets: jest.fn(() => ({ bottom: 0, left: 0, right: 0, top: 0 })),
  };
});

// The Victory renderer is covered by its own test; here the drawing model and
// handlers the screen hands it are what matter.
jest.mock("../ProgressTrendPlot", () => {
  const React = require("react");
  const { View } = require("react-native");

  return {
    ProgressTrendPlot: (props: Record<string, unknown>) =>
      React.createElement(View, { ...props, testID: "progress-trend-plot" }),
  };
});

const aprilSnapshot: MonthlySnapshot = {
  cashValue: 120000,
  cryptoValue: 40000,
  debtValue: 300000,
  equityValue: 800000,
  id: "snapshot-2026-04",
  investedValue: 1000000,
  month: "2026-04",
  monthlyInvestment: 50000,
  portfolioValue: 1260000,
};

test("explicitly scopes stored history when EPF is included on Dashboard", async () => {
  const qa = jest.spyOn(visualQaSeed, "isVisualQaSessionActive").mockReturnValue(true);
  const store = createEpfReportingFixture();
  const view = await render(<ProgressScreen store={store} now={epfReportingDate}
    historicalPriceFetcher={async () => ({ ok: false, error: "No synthetic provider" })} />);
  expect(view.getByTestId("progress-epf-scope")).toBeTruthy();
  expect(view.getByText("EPF is not in monthly history")).toBeTruthy();
  expect(view.getByText("EPF at end of September 2026")).toBeTruthy();
  expect(view.getByTestId("progress-epf-month-value").props.accessibilityLabel).toBe("₹1,40,000.00");
  expect(view.getByTestId("progress-epf-month-status")).toHaveTextContent("Last recorded balance; later activity is unconfirmed.");
  await act(() => store.getState().updatePreferences({ maskWealthValues: true }));
  expect(view.getByTestId("progress-epf-month-value").props.accessibilityLabel).toBe("Amount hidden");
  await view.unmount();
  qa.mockRestore();
});

const maySnapshot: MonthlySnapshot = {
  cashValue: 140000,
  cryptoValue: 45000,
  debtValue: 320000,
  equityValue: 880000,
  id: "snapshot-2026-05",
  investedValue: 1060000,
  month: "2026-05",
  monthlyInvestment: 60000,
  notes: "May close",
  performanceBasis: {
    netExternalFlow: 60000,
    status: "complete",
    warnings: [],
    weightedExternalFlow: 60000,
  },
  portfolioValue: 1385000,
};

const marchSnapshot: MonthlySnapshot = {
  cashValue: 150000,
  cryptoValue: 110000,
  debtValue: 305000,
  equityValue: 910000,
  id: "snapshot-2026-03",
  investedValue: 1295000,
  month: "2026-03",
  monthlyInvestment: 50000,
  portfolioValue: 1475000,
};

const stockAsset: Asset = {
  assetClass: "stock",
  currency: "INR",
  id: "asset-hdfc",
  name: "HDFC Bank",
  symbol: "HDFCBANK",
  ticker: "HDFCBANK.NS",
};

it.each(["standard", "minimal"] as const)("labels PPF-excluded history and masks its values in %s without presenting it as full snapshots", async (displayMode) => {
  const store = createPortfolioStore({ storage: createMemoryJsonStorage(), now: () => new Date("2026-09-11T12:00:00Z") });
  store.getState().updatePreferences({ displayMode });
  const onOpenHoldings = jest.fn();
  store.getState().addAsset(stockAsset);
  store.getState().addOpeningPosition({
    assetId: stockAsset.id, averageCostPrice: 2500, currentPrice: 2600,
    date: "2024-09-11", id: "repro-stock", quantity: 10,
  });
  store.getState().addPpfAccount({
    id: "repro-ppf", nickname: "Test PPF", provider: "HDFC", status: "active",
    opening: { kind: "financialYear", financialYearStart: 2020 },
    balanceAsOf: "2026-09-10", confirmedBalance: 720000,
    createdAt: "2026-09-10T00:00:00Z",
  });
  const screen = await render(
    <ProgressScreen
      historicalPriceFetcher={jest.fn().mockResolvedValue({ ok: false })}
      now={new Date("2026-09-11T12:00:00Z")}
      onOpenHoldings={onOpenHoldings}
      store={store}
    />,
  );
  expect(await screen.findByText("Market and cash history available")).toBeTruthy();
  expect(screen.getByTestId("ppf-excluded-chart-notice")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("Snapshot status details"));
  expect(screen.getByText(/Market and cash history is available through August 2026/u)).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("Open Holdings"));
  expect(onOpenHoldings).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Tracked Growth")).toBeTruthy();
  expect(screen.getByText(/Some months use estimated prices/)).toBeTruthy();
  expect(screen.getByTestId("portfolio-chart-context")).toHaveTextContent(/Aug 2026/u);
  const panel = within(screen.getByTestId("portfolio-trend-selected-panel"));
  expect(panel.getByText("Market + cash")).toBeTruthy();
  expect(panel.getByText("₹26K")).toBeTruthy();
  expect(panel.queryByText("Invested")).toBeNull();
  expect(panel.queryByText(/ahead of invested/)).toBeNull();
  expect(store.getState().monthlySnapshots).toEqual([]);
  await fireEvent.press(screen.getByTestId("progress-mask-toggle"));
  expect(panel.queryByText("₹26K")).toBeNull();
});

it("explains PPF exclusion even with only one reconstructed month", async () => {
  const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
  store.getState().addAsset(stockAsset);
  store.getState().addOpeningPosition({
    assetId: stockAsset.id, averageCostPrice: 2500, currentPrice: 2600,
    date: "2026-08-11", id: "one-month-stock", quantity: 10,
  });
  store.getState().addPpfAccount({
    id: "ppf", nickname: "Test PPF", provider: "HDFC", status: "active",
    opening: { kind: "financialYear", financialYearStart: 2020 },
    balanceAsOf: "2026-09-10", confirmedBalance: 720000,
    createdAt: "2026-09-10T00:00:00Z",
  });
  const screen = await render(<ProgressScreen store={store} now={new Date("2026-09-11T12:00:00Z")} />);
  expect(await screen.findByText("Market and cash history available")).toBeTruthy();
  expect(screen.getByText(/PPF is excluded: earlier balances are unknown/)).toBeTruthy();
  expect(screen.queryByText("Record at least 2 monthly snapshots to compare portfolio and asset trends.")).toBeNull();
});

function seedHoldingAndCash(store: ReturnType<typeof createPortfolioStore>) {
  const openingPosition: OpeningPosition = {
    assetId: stockAsset.id,
    averageCostPrice: 1450,
    currentPrice: 1678.25,
    date: "2026-07-15T00:00:00.000Z",
    id: "opening-hdfc",
    quantity: 10,
  };
  const cashEntry: CashEntry = {
    amount: 70000,
    date: "2026-07-01T00:00:00.000Z",
    id: "cash-salary",
    label: "Salary added",
    purpose: "capitalContribution",
    type: "addition",
  };

  store.getState().addAsset(stockAsset);
  store.getState().addOpeningPosition(openingPosition);
  store.getState().addCashEntry(cashEntry);
}

function seedCurrentMonthMetrics(
  store: ReturnType<typeof createPortfolioStore>,
  { includeIncome = true }: { includeIncome?: boolean } = {},
) {
  store.getState().addAsset(stockAsset);
  if (includeIncome) {
    store.getState().addCashEntry({
      amount: 50000,
      date: "2026-07-01T00:00:00.000Z",
      id: "cash-income",
      label: "Salary",
      purpose: "capitalContribution",
      type: "addition",
    });
  }
  store.getState().addCashEntry({
    amount: 25000,
    date: "2026-07-02T00:00:00.000Z",
    id: "cash-contribution",
    label: "Capital contribution",
    purpose: "capitalContribution",
    type: "addition",
  });
  if (!includeIncome) {
    store.getState().addCashEntry({
      amount: 5000,
      date: "2026-07-03T00:00:00.000Z",
      id: "cash-legacy",
      label: "Legacy addition",
      purpose: "legacyUncategorized",
      type: "addition",
    });
  }
  store.getState().recordFundedBuy({
    cashLabel: "HDFC Bank purchase",
    trade: {
      assetId: stockAsset.id,
      date: "2026-07-05T00:00:00.000Z",
      id: "trade-buy",
      pricePerUnit: 1000,
      quantity: 10,
      totalValue: 10000,
      type: "buy",
    },
  });
}

function chartSnapshot(
  month: string,
  {
    cryptoValue,
    debtValue,
    equityValue,
    investedValue,
    portfolioValue,
  }: Pick<MonthlySnapshot, "cryptoValue" | "debtValue" | "equityValue" | "investedValue" | "portfolioValue">,
): MonthlySnapshot {
  return {
    ...aprilSnapshot,
    cashValue: portfolioValue - cryptoValue - debtValue - equityValue,
    cryptoValue,
    debtValue,
    equityValue,
    id: `snapshot-${month}`,
    investedValue,
    month,
    portfolioValue,
  };
}

describe("ProgressScreen", () => {
  beforeEach(() => {
    jest.mocked(useReducedMotionPreference).mockReturnValue(false);
  });

  it("offers one setup action before portfolio history exists", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const onSetUpPortfolio = jest.fn();

    const screen = await render(
      <ProgressScreen onSetUpPortfolio={onSetUpPortfolio} store={store} />,
    );

    expect(screen.getByText("No portfolio history yet")).toBeTruthy();
    expect(screen.queryByTestId("month-end-snapshot-status-card")).toBeNull();
    await fireEvent.press(screen.getByTestId("progress-empty-setup"));
    expect(onSetUpPortfolio).toHaveBeenCalledTimes(1);
  });

  describe("with EPF but no monthly history", () => {
    const now = new Date("2026-07-10T10:00:00Z");
    const putEpfAccount = async (store: ReturnType<typeof createPortfolioStore>, id: string) => await act(() => {
      store.getState().applyEpfCommand({ commandId: `put-${id}`, reason: "Statement", change: { type: "accountPut", account: {
        id, nickname: id, provider: "epfo", status: "active", currency: "INR", historyCompleteThrough: null,
        checkpoint: { date: "2026-06-30", balance: { total: 140000, components: null }, capital: null,
          source: "epfoStatement", recordedAt: "2026-06-30T10:00:00Z" },
      } } }, store.getState().getBackupRevision());
    });
    const renderProgress = async (store: ReturnType<typeof createPortfolioStore>) => {
      const handlers = { onAddHolding: jest.fn(), onOpenEpf: jest.fn(), onSetUpPortfolio: jest.fn() };
      return { handlers, view: await render(<ProgressScreen {...handlers} now={now} store={store} />) };
    };

    it("explains EPF-only history and opens the single EPF account", async () => {
      const store = createPortfolioStore({ storage: createMemoryJsonStorage(), now: () => now });
      await putEpfAccount(store, "epf-main");
      const { handlers, view } = await renderProgress(store);

      expect(view.getByText("Monthly history starts with market or cash activity")).toBeTruthy();
      expect(view.getByText("Add holdings or Cash activity to start month-end history.")).toBeTruthy();
      expect(view.getByTestId("progress-epf-scope")).toBeTruthy();
      expect(view.queryByText("No portfolio history yet")).toBeNull();
      expect(view.queryByTestId("progress-empty-setup")).toBeNull();
      await fireEvent.press(view.getByText("Open EPF account"));
      expect(handlers.onOpenEpf).toHaveBeenCalledWith("epf-main");
      await fireEvent.press(view.getByTestId("progress-empty-add-holding"));
      expect(handlers.onAddHolding).toHaveBeenCalledTimes(1);
      expect(handlers.onSetUpPortfolio).not.toHaveBeenCalled();
    });

    it("opens the EPF accounts list when there are several", async () => {
      const store = createPortfolioStore({ storage: createMemoryJsonStorage(), now: () => now });
      await putEpfAccount(store, "epf-current");
      await putEpfAccount(store, "epf-previous");
      const { handlers, view } = await renderProgress(store);

      await fireEvent.press(view.getByText("Open EPF accounts"));
      expect(handlers.onOpenEpf).toHaveBeenCalledWith(undefined);
    });

    it("keeps the setup state once Cash exists alongside EPF", async () => {
      const store = createPortfolioStore({ storage: createMemoryJsonStorage(), now: () => now });
      await putEpfAccount(store, "epf-main");
      store.getState().addCashEntry({
        amount: 5000, date: "2026-07-01T00:00:00.000Z", id: "cash-epf", label: "Salary",
        purpose: "capitalContribution", type: "addition",
      });
      const { view } = await renderProgress(store);

      expect(view.queryByTestId("progress-empty-open-epf")).toBeNull();
    });

    it("keeps the setup state once PPF exists alongside EPF", async () => {
      const store = createPortfolioStore({ storage: createMemoryJsonStorage(), now: () => now });
      await putEpfAccount(store, "epf-main");
      store.getState().addPpfAccount({
        id: "ppf", nickname: "Test PPF", provider: "HDFC", status: "active",
        opening: { kind: "financialYear", financialYearStart: 2020 },
        balanceAsOf: "2026-07-01", confirmedBalance: 720000, createdAt: "2026-07-01T00:00:00Z",
      });
      const { view } = await renderProgress(store);

      expect(view.queryByTestId("progress-empty-open-epf")).toBeNull();
    });
  });

  it("keeps pending valuation readable while masking no-snapshot portfolio values", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().updatePreferences({ maskWealthValues: true });
    store.getState().addAsset(stockAsset);
    store.getState().addOpeningPosition({
      assetId: stockAsset.id,
      averageCostPrice: 100,
      date: "2026-07-15",
      id: "opening-pending",
      quantity: 2,
    });

    const { getByText } = await render(
      <ProgressScreen
        now={new Date("2026-07-20T00:00:00.000Z")}
        store={store}
      />,
    );

    expect(getByText("Valuation pending")).toBeTruthy();
  });

  it("shows investing activity without household rates before snapshots exist", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    seedCurrentMonthMetrics(store);

    const { getByText, queryByText } = await render(
      <ProgressScreen
        now={new Date("2026-07-20T00:00:00.000Z")}
        store={store}
      />,
    );

    expect(() => getByText("Investment rate")).toThrow();
    expect(queryByText("Typed income: ₹50,000.00")).toBeNull();
    expect(getByText("Monthly investment: ₹10,000.00")).toBeTruthy();
    expect(queryByText("Savings")).toBeNull();
  });

  it("does not ask for household income when showing investing activity", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    seedCurrentMonthMetrics(store, { includeIncome: false });

    const { getByText } = await render(
      <ProgressScreen
        now={new Date("2026-07-20T00:00:00.000Z")}
        store={store}
      />,
    );

    expect(() => getByText("Investment rate")).toThrow();
    expect(getByText("Monthly investment: ₹10,000.00")).toBeTruthy();
  });

  it("shows balances without allocation percentages for a negative net portfolio", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addAsset(stockAsset);
    store.getState().addOpeningPosition({
      assetId: stockAsset.id,
      averageCostPrice: 1450,
      currentPrice: 1678.25,
      date: "2026-07-15T00:00:00.000Z",
      id: "opening-negative-net",
      quantity: 10,
    });
    // Negative Cash now only comes from records saved before #715.
    store.setState((state) => ({ cashEntries: [...state.cashEntries, {
      amount: 20000,
      date: "2026-07-16T00:00:00.000Z",
      id: "cash-negative-net",
      label: "Temporary overdraft",
      purpose: "withdrawal",
      type: "withdrawal",
    }] }));

    const { getByText } = await render(
      <ProgressScreen
        now={new Date("2026-07-20T00:00:00.000Z")}
        store={store}
      />,
    );

    expect(getByText("Asset class balances")).toBeTruthy();
    expect(
      getByText(
        "Allocation percentages are unavailable while net portfolio value is zero or negative.",
      ),
    ).toBeTruthy();
    expect(getByText("₹16,782.50")).toBeTruthy();
    expect(getByText("-₹20,000.00")).toBeTruthy();
  });

  it("shows compact snapshot automation status instead of the manual form", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    seedHoldingAndCash(store);

    const { findByText, getByLabelText, queryByTestId } = await render(
      <ProgressScreen
        historicalPriceFetcher={jest.fn().mockResolvedValue({ ok: false })}
        now={new Date("2026-08-02T10:00:00.000Z")}
        store={store}
      />,
    );

    expect(await findByText("Some months use estimates")).toBeTruthy();
    expect(getByLabelText("Snapshot status details")).toBeTruthy();
    expect(queryByTestId("month-end-snapshot-status-card")).toBeTruthy();
    expect(queryByTestId("snapshot-portfolio-input")).toBeNull();
  });

  it("shows live backfill progress without offering review during generation", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const releases: Array<() => void> = [];
    seedHoldingAndCash(store);
    store.setState({
      openingPositions: store.getState().openingPositions.map((position) => ({
        ...position,
        date: "2026-01-15T00:00:00.000Z",
      })),
    });
    const historicalPriceFetcher = jest.fn().mockImplementation(
      ({ asset, targetMonth }: { asset: Asset; targetMonth: string }) =>
        new Promise((resolve) => {
          releases.push(() => resolve({
            ok: true as const,
            quote: {
              assetId: asset.id,
              asOfMonth: targetMonth,
              basis: "historical-close" as const,
              currency: "INR" as const,
              fetchedAt: "2026-03-10T10:00:00.000Z",
              price: 1500,
              source: "yahoo" as const,
            },
          }));
        }),
    );
    const screen = await render(
      <ProgressScreen
        historicalPriceFetcher={historicalPriceFetcher}
        now={new Date("2026-03-10T10:00:00.000Z")}
        store={store}
      />,
    );

    expect(await screen.findByText("Building monthly history")).toBeTruthy();
    expect(await screen.findByText(/0 of 2 months checked/u)).toBeTruthy();
    expect(screen.getByTestId("progress-trends-building")).toBeTruthy();
    expect(screen.getByTestId("progress-trends-skeleton", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText("Portfolio Growth")).toBeNull();
    await fireEvent.press(screen.getByLabelText("Snapshot status details"));
    expect(screen.queryByLabelText("Review month-end snapshot")).toBeNull();
    await fireEvent.press(screen.getByText("Close snapshot status"));

    await act(async () => {
      releases[0]?.();
      await Promise.resolve();
    });
    await waitFor(() => expect(releases).toHaveLength(2));
    await act(async () => {
      releases[1]?.();
      await Promise.resolve();
    });
    expect(await screen.findByText("Monthly history is up to date")).toBeTruthy();
    expect(store.getState().monthlySnapshots).toHaveLength(2);
    expect(screen.queryByTestId("progress-trends-building")).toBeNull();
    expect(screen.getByText("Portfolio Growth")).toBeTruthy();
  });

  it("offers retry instead of review when historical prices are unavailable", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addAsset(stockAsset);
    store.getState().addOpeningPosition({
      assetId: stockAsset.id,
      averageCostPrice: 1450,
      date: "2026-07-15T00:00:00.000Z",
      id: "opening-missing-history-price",
      quantity: 10,
    });
    const historicalPriceFetcher = jest.fn().mockResolvedValue({
      error: "Historical price is temporarily unavailable.",
      ok: false,
    });
    const screen = await render(
      <ProgressScreen
        historicalPriceFetcher={historicalPriceFetcher}
        now={new Date("2026-08-02T10:00:00.000Z")}
        store={store}
      />,
    );

    expect(await screen.findByText("Historical prices are unavailable")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Snapshot status details"));
    expect(screen.getByText(/1 month is waiting for a historical price/u)).toBeTruthy();
    expect(screen.getByText(/HDFC Bank could not be priced for 2026-07/u)).toBeTruthy();
    expect(screen.queryByLabelText(/Review.*month-end/u)).toBeNull();
    await fireEvent.press(screen.getByLabelText("Retry monthly history"));
    await waitFor(() => expect(historicalPriceFetcher).toHaveBeenCalledTimes(2));
  });

  describe("a month-end check that cannot finish (#804)", () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    function storeWithMissingMonth() {
      const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
      store.getState().addAsset(stockAsset);
      store.getState().addOpeningPosition({
        assetId: stockAsset.id,
        averageCostPrice: 1450,
        date: "2026-07-15T00:00:00.000Z",
        id: "opening-stalled-check",
        quantity: 10,
      });
      return store;
    }

    it("stops saying Checking when a price request never settles, and offers Try again", async () => {
      jest.useFakeTimers();
      const historicalPriceFetcher = jest.fn(() => new Promise<never>(() => undefined));
      const screen = await render(
        <ProgressScreen
          historicalPriceFetcher={historicalPriceFetcher}
          now={new Date("2026-08-02T10:00:00.000Z")}
          store={storeWithMissingMonth()}
        />,
      );
      await act(async () => {
        await Promise.resolve();
      });
      expect(screen.getByText("Building monthly history")).toBeTruthy();

      await act(async () => {
        jest.advanceTimersByTime(monthEndCheckStallMs);
      });
      expect(screen.getByText("Couldn't finish checking month-end history")).toBeTruthy();
      expect(screen.queryByText("Building monthly history")).toBeNull();
      await fireEvent.press(screen.getByLabelText("Snapshot status details"));
      expect(screen.getByText("Your stored history is shown. Try again to check for missing months.")).toBeTruthy();
      await fireEvent.press(screen.getByLabelText("Retry monthly history"));
      expect(screen.getByText("Building monthly history")).toBeTruthy();
    });

    it("offers Try again when the check fails outright", async () => {
      const store = storeWithMissingMonth();
      const addMonthlySnapshot = store.getState().addMonthlySnapshot;
      store.setState({ addMonthlySnapshot: () => { throw new Error("storage unavailable"); } });
      const screen = await render(
        <ProgressScreen
          historicalPriceFetcher={jest.fn().mockResolvedValue({
            ok: true,
            quote: {
              assetId: stockAsset.id,
              asOfMonth: "2026-07",
              basis: "historical-close",
              currency: "INR",
              fetchedAt: "2026-08-01T10:00:00.000Z",
              price: 1500,
              source: "yahoo",
            },
          })}
          now={new Date("2026-08-02T10:00:00.000Z")}
          store={store}
        />,
      );
      expect(await screen.findByText("Couldn't finish checking month-end history")).toBeTruthy();
      store.setState({ addMonthlySnapshot });
    });

    it("says the stored history is shown when this session never checks", async () => {
      const qa = jest.spyOn(visualQaSeed, "isVisualQaSessionActive").mockReturnValue(true);
      const historicalPriceFetcher = jest.fn();
      const screen = await render(
        <ProgressScreen
          historicalPriceFetcher={historicalPriceFetcher}
          now={new Date("2026-08-02T10:00:00.000Z")}
          store={storeWithMissingMonth()}
        />,
      );
      expect(await screen.findByText("Showing stored monthly history")).toBeTruthy();
      expect(screen.queryByText("Checking monthly history")).toBeNull();
      expect(historicalPriceFetcher).not.toHaveBeenCalled();
      qa.mockRestore();
    });
  });

  it("directs incomplete PPF history to Holdings without listing every month", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const onOpenHoldings = jest.fn();
    store.getState().addPpfAccount({
      balanceAsOf: "2026-09-10",
      confirmedBalance: 720000,
      createdAt: "2026-09-10T00:00:00Z",
      id: "ppf-only",
      nickname: "Primary PPF",
      opening: { kind: "financialYear", financialYearStart: 2025 },
      provider: "HDFC",
      status: "active",
    });
    const screen = await render(
      <ProgressScreen
        now={new Date("2026-09-11T12:00:00Z")}
        onOpenHoldings={onOpenHoldings}
        store={store}
      />,
    );

    expect(await screen.findByText("Earlier PPF balances are missing")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Snapshot status details"));
    expect(screen.getByText(/for 17 months/u)).toBeTruthy();
    expect(screen.queryByText(/^2025-04:/u)).toBeNull();
    await fireEvent.press(screen.getByLabelText("Open Holdings"));
    expect(onOpenHoldings).toHaveBeenCalledTimes(1);
  });

  it("labels provisional snapshot prices as estimates", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot({
      ...maySnapshot,
      generated: {
        confidence: "provisional",
        generatedAt: "2026-06-01T00:00:00.000Z",
        priceBasis: "manual-fallback",
        priceEvidence: [
          {
            assetId: stockAsset.id,
            basis: "manual-fallback",
            price: 1678.25,
          },
        ],
        source: "auto",
        warnings: ["1 holding used manual price fallback."],
      },
    });

    const { findByText, getByLabelText, getByText, queryByText } = await render(
      <ProgressScreen store={store} />,
    );

    expect(queryByText(/Estimated prices remain/u)).toBeNull();
    await fireEvent.press(getByLabelText("Snapshot status details"));
    expect(
      await findByText(
        "Estimated prices remain for May 2026. Review if you have better month-end values.",
      ),
    ).toBeTruthy();
    expect(getByLabelText("Refresh estimated month-end prices")).toBeTruthy();
    expect(getByText("Close snapshot status")).toBeTruthy();
    expect(queryByText(/provisional|historical|fallback/i)).toBeNull();
    await fireEvent.press(getByText("Close snapshot status"));
    expect(queryByText(/Estimated prices remain/u)).toBeNull();
  });

  it("identifies confirmed historical month-end prices", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot({
      ...maySnapshot,
      generated: {
        confidence: "confirmed",
        generatedAt: "2026-06-01T00:00:00.000Z",
        priceBasis: "historical-close",
        priceEvidence: [
          {
            assetId: stockAsset.id,
            basis: "historical-close",
            price: 1678.25,
          },
        ],
        source: "auto",
        warnings: [],
      },
    });

    const { findByText, getByLabelText } = await render(<ProgressScreen store={store} />);

    await fireEvent.press(getByLabelText("Snapshot status details"));
    expect(await findByText("Month-end prices confirmed.")).toBeTruthy();
  });

  it("names older provisional months without claiming all prices are confirmed", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot({
      ...aprilSnapshot,
      generated: {
        confidence: "provisional",
        generatedAt: "2026-05-01T00:00:00.000Z",
        priceBasis: "manual-fallback",
        priceEvidence: [
          {
            assetId: stockAsset.id,
            basis: "manual-fallback",
            price: 1600,
          },
        ],
        source: "auto",
        warnings: [],
      },
    });
    store.getState().addMonthlySnapshot({
      ...maySnapshot,
      generated: {
        confidence: "confirmed",
        generatedAt: "2026-06-01T00:00:00.000Z",
        priceBasis: "historical-close",
        priceEvidence: [
          {
            assetId: stockAsset.id,
            basis: "historical-close",
            price: 1678.25,
          },
        ],
        source: "auto",
        warnings: [],
      },
    });

    const { findByText, getByLabelText, queryByText } = await render(
      <ProgressScreen store={store} />,
    );

    expect(queryByText(/Estimated prices remain/u)).toBeNull();
    await fireEvent.press(getByLabelText("Snapshot status details"));
    expect(
      await findByText(
        "Estimated prices remain for April 2026. Review if you have better month-end values.",
      ),
    ).toBeTruthy();
    expect(queryByText("Month-end prices confirmed.")).toBeNull();
  });

  it("opens the dedicated snapshot review flow", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const onReviewSnapshot = jest.fn();
    seedHoldingAndCash(store);
    store.getState().addMonthlySnapshot({
      ...maySnapshot,
      id: "snapshot-2026-07",
      month: "2026-07",
    });
    const { findByText, getByLabelText, queryByTestId } = await render(
      <ProgressScreen
        now={new Date("2026-08-02T10:00:00.000Z")}
        onReviewSnapshot={onReviewSnapshot}
        store={store}
      />,
    );

    expect(await findByText("Monthly history is up to date")).toBeTruthy();
    await fireEvent.press(getByLabelText("Snapshot status details"));
    await fireEvent.press(getByLabelText("Review month-end snapshot"));

    expect(onReviewSnapshot).toHaveBeenCalledTimes(1);
    expect(queryByTestId("snapshot-portfolio-input")).toBeNull();
  });
  it("prefills the latest generated snapshot for optional correction", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(maySnapshot);

    const { getByTestId, getByText } = await render(
      <ReviewSnapshotScreen
        onCancel={jest.fn()}
        onComplete={jest.fn()}
        store={store}
      />,
    );

    expect(getByText("Review Snapshot")).toBeTruthy();
    expect(getByTestId("snapshot-month-input").props.value).toBe("2026-05");
    expect(getByTestId("snapshot-portfolio-input").props.value).toBe("1385000");
    expect(getByTestId("snapshot-notes-input").props.value).toBe("May close");
  });

  it("requires explicit reveal for masked snapshot correction without changing preferences", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(maySnapshot);
    store.getState().updatePreferences({ maskWealthValues: true });
    const { getByTestId, queryByTestId, unmount } = await render(
      <ReviewSnapshotScreen onCancel={jest.fn()} onComplete={jest.fn()} store={store} />,
    );
    expect(queryByTestId("snapshot-portfolio-input")).toBeNull();
    await fireEvent.press(getByTestId("reveal-snapshot-button"));
    expect(getByTestId("snapshot-portfolio-input").props.value).toBe("1385000");
    expect(store.getState().preferences.maskWealthValues).toBe(true);
    await unmount();
    const reopened = await render(<ReviewSnapshotScreen onCancel={jest.fn()} onComplete={jest.fn()} store={store} />);
    expect(reopened.queryByTestId("snapshot-portfolio-input")).toBeNull();
  });

  it("does not render retired household fields in snapshot review", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(maySnapshot);

    const { getByTestId } = await render(
      <ReviewSnapshotScreen
        onCancel={jest.fn()}
        onComplete={jest.fn()}
        store={store}
      />,
    );

    expect(() => getByTestId("snapshot-salary-input")).toThrow();
    expect(() => getByTestId("snapshot-expense-input")).toThrow();
  });

  it("cancels a review without persisting field changes", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(maySnapshot);
    const onCancel = jest.fn();
    const { getByTestId } = await render(
      <ReviewSnapshotScreen
        onCancel={onCancel}
        onComplete={jest.fn()}
        store={store}
      />,
    );

    await fireEvent.changeText(getByTestId("snapshot-portfolio-input"), "1400000");
    await fireEvent.press(getByTestId("cancel-snapshot-review-button"));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(store.getState().monthlySnapshots[0]?.portfolioValue).toBe(1385000);
  });
  it("saves snapshot changes from the dedicated review screen", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const onComplete = jest.fn();
    const { getByTestId, getByText } = await render(
      <ReviewSnapshotScreen
        onCancel={jest.fn()}
        onComplete={onComplete}
        store={store}
      />,
    );

    await fireEvent.changeText(getByTestId("snapshot-month-input"), "2026-05");
    await fireEvent.changeText(getByTestId("snapshot-portfolio-input"), "1385000");
    await fireEvent.changeText(getByTestId("snapshot-invested-input"), "1060000");
    await fireEvent.changeText(getByTestId("snapshot-equity-input"), "880000");
    await fireEvent.changeText(getByTestId("snapshot-debt-input"), "320000");
    await fireEvent.changeText(getByTestId("snapshot-crypto-input"), "45000");
    await fireEvent.changeText(getByTestId("snapshot-cash-input"), "140000");
    await fireEvent.changeText(getByTestId("snapshot-investment-input"), "60000");
    await fireEvent.press(getByText("Save snapshot changes"));

    expect(store.getState().monthlySnapshots).toHaveLength(1);
    expect(store.getState().monthlySnapshots[0]).toMatchObject({
      cashValue: 140000,
      cryptoValue: 45000,
      debtValue: 320000,
      equityValue: 880000,
      investedValue: 1060000,
      month: "2026-05",
      monthlyInvestment: 60000,
      performanceBasis: {
        reason: "manual-snapshot",
        status: "unavailable",
      },
      portfolioValue: 1385000,
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
  it("renders the monthly answer and monthly history disclosure", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(aprilSnapshot);
    store.getState().addMonthlySnapshot(maySnapshot);

    const { getAllByText, getByTestId, getByText, queryByTestId, queryByText, toJSON } = await render(
      <ProgressScreen store={store} />,
    );

    const monthlyAnswer = getByTestId("progress-monthly-answer");
    expect(within(monthlyAnswer).getByText("Month-end value")).toBeTruthy();
    expect(queryByText("Stored month-end values")).toBeNull();
    const layout = JSON.stringify(toJSON());
    expect(layout.indexOf('"testID":"portfolio-trend-month-navigation"')).toBeGreaterThan(-1);
    expect(layout.indexOf('"testID":"portfolio-trend-month-navigation"')).toBeLessThan(layout.indexOf('"testID":"portfolio-trend-plot-region"'));
    // The comparison shows the investments it compares, so the figures add up (#878).
    const comparison = getByTestId("portfolio-comparison-layout");
    expect(within(comparison).getByText("Investments")).toBeTruthy();
    expect(within(comparison).getByText("Vs invested")).toBeTruthy();
    expect(getByText("Vs invested · excludes Cash")).toBeTruthy();
    expect(within(getByTestId("progress-difference-percent")).getAllByText(/%/u).length).toBeGreaterThan(0);
    expect(within(monthlyAnswer).getByText("₹13.85L")).toBeTruthy();
    expect(within(monthlyAnswer).getByText("+₹65K")).toBeTruthy();
    expect(within(monthlyAnswer).getByText("₹60K")).toBeTruthy();
    expect(within(monthlyAnswer).queryByText("Net contribution")).toBeNull();
    expect(within(monthlyAnswer).getByText("Monthly history")).toBeTruthy();
    expect(queryByText("Snapshot history")).toBeNull();
    expect(queryByTestId("selected-snapshot-summary")).toBeNull();

    await fireEvent.press(getByTestId("open-monthly-history"));
    await fireEvent.press(getByTestId("snapshot-month-2026-05"));

    expect(getAllByText("₹13.85L").length).toBeGreaterThanOrEqual(1);
    expect(getByTestId("selected-snapshot-summary")).toBeTruthy();
    expect(getAllByText("Equity").length).toBeGreaterThan(0);
    expect(getAllByText("₹8.8L").length).toBeGreaterThan(0);
    expect(getAllByText(/\+10\.00%/u).length).toBeGreaterThan(0);
    expect(getByText("Net contribution")).toBeTruthy();
    expect(getByText("May close")).toBeTruthy();
  });

  it.each(["standard", "minimal"] as const)("reflows comparison groups on narrow widths and live font changes in %s", async (displayMode) => {
    const original = Dimensions.get("window");
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().updatePreferences({ displayMode });
    store.getState().addMonthlySnapshot(aprilSnapshot);
    store.getState().addMonthlySnapshot(maySnapshot);
    const snapshots = store.getState().monthlySnapshots;
    try {
      await act(() => Dimensions.set({ window: { ...original, width: 360, fontScale: 1 } }));
      const view = await render(<ProgressScreen store={store} />);
      if (displayMode === "minimal") await fireEvent.press(view.getByTestId("progress-details-toggle"));
      expect(view.getByTestId("portfolio-comparison-layout")).toHaveStyle({ flexDirection: "row" });
      await act(() => Dimensions.set({ window: { ...original, width: 600, fontScale: 1 } }));
      expect(view.getByTestId("portfolio-comparison-layout")).toHaveStyle({ flexDirection: "row" });
      await act(() => Dimensions.set({ window: { ...original, width: 600, fontScale: 1.3 } }));
      expect(view.getByTestId("portfolio-comparison-layout")).toHaveStyle({ flexDirection: "column" });
      await act(() => Dimensions.set({ window: { ...original, width: 600, fontScale: 1 } }));
      expect(view.getByTestId("portfolio-comparison-layout")).toHaveStyle({ flexDirection: "row" });
      expect(within(view.getByTestId("progress-difference-percent")).getAllByText(/%/).length).toBeGreaterThan(0);
      expect(store.getState().monthlySnapshots).toEqual(snapshots);
      await view.unmount();
    } finally {
      await act(() => Dimensions.set({ window: original }));
    }
  });

  it("labels legacy snapshot performance unavailable instead of guessing", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(aprilSnapshot);
    store.getState().addMonthlySnapshot({
      ...maySnapshot,
      performanceBasis: undefined,
    });

    const { getAllByText, getByTestId, getByText } = await render(
      <ProgressScreen store={store} />,
    );

    expect(getAllByText("Unavailable").length).toBeGreaterThan(0);
    expect(getByText("Monthly history")).toBeTruthy();
    await fireEvent.press(getByTestId("open-monthly-history"));
    await fireEvent.press(getByTestId("snapshot-month-2026-05"));
    expect(getByTestId("selected-snapshot-summary")).toBeTruthy();
  });

  it("keeps snapshot detail unmounted until opened and returns to the history overview", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(marchSnapshot);
    store.getState().addMonthlySnapshot(aprilSnapshot);
    store.getState().addMonthlySnapshot(maySnapshot);

    const { getByTestId, queryByTestId } = await render(<ProgressScreen store={store} />);

    expect(queryByTestId("selected-snapshot-summary")).toBeNull();

    await fireEvent.press(getByTestId("open-monthly-history"));
    expect(queryByTestId("selected-snapshot-summary")).toBeNull();

    await fireEvent.press(getByTestId("snapshot-month-2026-04"));

    expect(getByTestId("selected-snapshot-summary")).toBeTruthy();
    expect(getByTestId("history-back")).toBeTruthy();
    await fireEvent.press(getByTestId("history-back"));

    expect(queryByTestId("selected-snapshot-summary")).toBeNull();
    expect(getByTestId("snapshot-month-2026-04")).toBeTruthy();
  });

  it("moves the answer and both charts together when the month changes (#878)", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(marchSnapshot);
    store.getState().addMonthlySnapshot(aprilSnapshot);
    store.getState().addMonthlySnapshot(maySnapshot);

    const { getByTestId } = await render(<ProgressScreen store={store} />);
    const monthlyAnswer = getByTestId("progress-monthly-answer");

    expect(within(monthlyAnswer).getByText("₹13.85L")).toBeTruthy();
    expect(
      getByTestId("portfolio-trend-selected-panel").props.accessibilityLabel,
    ).toContain("May 2026");
    expect(
      getByTestId("asset-trend-selected-panel").props.accessibilityLabel,
    ).toContain("May 2026");

    await fireEvent.press(getByTestId("progress-summary-month"));
    await fireEvent.press(getByTestId("progress-summary-month-2026-04"));

    expect(within(monthlyAnswer).getByText("₹12.6L")).toBeTruthy();
    expect(within(monthlyAnswer).getByText("₹50K")).toBeTruthy();
    expect(
      getByTestId("portfolio-trend-selected-panel").props.accessibilityLabel,
    ).toContain("Apr 2026");
    expect(
      getByTestId("asset-trend-selected-panel").props.accessibilityLabel,
    ).toContain("Apr 2026");

    // A chart stepper moves the answer too.
    await fireEvent.press(getByTestId("asset-trend-previous-month"));
    expect(getByTestId("progress-summary-month")).toHaveTextContent(/March 2026/u);
    expect(
      getByTestId("portfolio-trend-selected-panel").props.accessibilityLabel,
    ).toContain("Mar 2026");
  });

  it("shows an insufficient chart-history state until two snapshots exist", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(maySnapshot);

    const { getByText } = await render(<ProgressScreen store={store} />);

    expect(getByText("Trend history is still building")).toBeTruthy();
    expect(
      getByText("Record at least 2 monthly snapshots to compare portfolio and asset trends."),
    ).toBeTruthy();
  });

  it.each(["standard", "minimal"] as const)(
    "includes visible chart percentages in %s accessible summaries",
    async (displayMode) => {
      const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
      store.getState().updatePreferences({ displayMode });
      store.getState().addMonthlySnapshot(aprilSnapshot);
      store.getState().addMonthlySnapshot(maySnapshot);
      const { getByTestId } = await render(<ProgressScreen store={store} />);
      if (displayMode === "minimal") await fireEvent.press(getByTestId("progress-details-toggle"));
      expect(getByTestId("portfolio-trend-selected-panel").props.accessibilityLabel)
        .toContain("+17.45% versus invested");
      expect(getByTestId("asset-trend-selected-panel").props.accessibilityLabel)
        .toContain("+12.50% versus Apr 2026");
      expect(getByTestId("asset-trend-selected-panel").props.accessibilityLabel)
        .not.toContain("Cash");
    },
  );

  it("announces negative changes and distinguishes zero baselines from the first month", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot({ ...aprilSnapshot, cryptoValue: 0, cashValue: 160000 });
    store.getState().addMonthlySnapshot({
      ...maySnapshot,
      equityValue: 720000,
      cashValue: -185000,
      portfolioValue: 900000,
    });
    const { getByTestId, getByText } = await render(<ProgressScreen store={store} />);
    expect(getByTestId("portfolio-trend-selected-panel").props.accessibilityLabel)
      .toContain("+2.36% versus invested");
    expect(getByTestId("asset-trend-selected-panel").props.accessibilityLabel)
      .toContain("-10.00% versus Apr 2026");
    expect(getByTestId("asset-trend-selected-panel").props.accessibilityLabel)
      .toContain("Change unavailable: Apr 2026 value is zero");
    expect(getByText("—")).toBeTruthy();
    await fireEvent.press(getByTestId("asset-trend-previous-month"));
    expect(getByTestId("asset-trend-selected-panel").props.accessibilityLabel)
      .toContain("No prior stored month in this range; change unavailable");
  });

  it("describes a zero invested baseline and retains percentage context when masked", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(aprilSnapshot);
    store.getState().addMonthlySnapshot({ ...maySnapshot, investedValue: 0 });
    const { getByTestId } = await render(<ProgressScreen store={store} />);
    expect(getByTestId("portfolio-trend-selected-panel").props.accessibilityLabel)
      .toContain("Percentage unavailable: invested value is zero");
    await fireEvent.press(getByTestId("progress-mask-toggle"));
    expect(getByTestId("portfolio-trend-selected-panel").props.accessibilityLabel)
      .toBe("May 2026. Amounts hidden. Percentage unavailable: invested value is zero.");
    expect(getByTestId("asset-trend-selected-panel").props.accessibilityLabel)
      .toContain("May 2026. Asset amounts hidden.");
    expect(getByTestId("asset-trend-selected-panel").props.accessibilityLabel)
      .toContain("versus Apr 2026");
  });

  it("renders portfolio growth and asset momentum charts without cash in asset trends", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(maySnapshot);
    store.getState().addMonthlySnapshot(aprilSnapshot);

    const {
      getAllByTestId,
      getByTestId,
      getByText,
      queryByTestId,
      queryByText,
    } = await render(<ProgressScreen store={store} />);

    expect(getByText("Portfolio Growth")).toBeTruthy();
    expect(
      getByText("Portfolio and invested capital · not investment return"),
    ).toBeTruthy();
    expect(getByText("Value by asset class")).toBeTruthy();
    expect(getByText("Cash excluded · includes money added or withdrawn")).toBeTruthy();
    expect(queryByText("Apr 2026")).toBeNull();
    expect(getByText("+17.45%")).toBeTruthy();
    expect(queryByText("May 2026: Crypto +12.50%")).toBeNull();
    expect(getByTestId("portfolio-trend-selected-panel")).toBeTruthy();
    expect(getByTestId("asset-trend-selected-panel")).toBeTruthy();
    const orderedIds = getByTestId("progress-screen").queryAll((node: { type: unknown; props: { testID?: string } }) =>
      typeof node.type === "string" && Boolean(node.props.testID),
    ).map((node: { props: { testID?: string } }) => node.props.testID);
    expect(orderedIds.indexOf("portfolio-trend-plot-region")).toBeGreaterThan(-1);
    expect(orderedIds.indexOf("portfolio-trend-plot-region")).toBeLessThan(orderedIds.indexOf("portfolio-trend-selected-panel"));
    expect(getByTestId("portfolio-trend-Portfolio")).toBeTruthy();
    expect(getByTestId("portfolio-trend-Invested")).toBeTruthy();
    expect(queryByTestId("asset-latest-summary")).toBeNull();
    // The plot is decorative for screen readers; the month panel carries the figures.
    for (const id of ["portfolio-trend-chart", "asset-trend-chart"]) {
      expect(getByTestId(id, { includeHiddenElements: true }).props.importantForAccessibility)
        .toBe("no-hide-descendants");
    }
    const [portfolioChart, assetChart] = getAllByTestId("progress-trend-plot", {
      includeHiddenElements: true,
    });

    const [portfolioLine, investedLine] = portfolioChart.props.model.lines;
    expect(portfolioLine).toMatchObject({ color: colors.primary, dashed: false, label: "Portfolio" });
    expect(investedLine).toMatchObject({ color: colors.text.primary, dashed: true, label: "Invested" });
    expect(assetChart.props.model.lines.map((line: { label: string }) => line.label))
      .toEqual(["Equity", "Debt", "Crypto"]);

    // Press and hold inspects a month through the same selection as the buttons.
    expect(getByTestId("portfolio-trend-month-navigation")).toHaveTextContent(/May 2026/u);
    await act(async () => portfolioChart.props.onInspect(0));
    expect(getByTestId("portfolio-trend-month-navigation")).toHaveTextContent(/Apr 2026/u);
    expect(getByTestId("asset-trend-month-navigation")).toHaveTextContent(/May 2026/u);
    expect(getByTestId("asset-trend-Equity")).toBeTruthy();
    expect(getByTestId("asset-trend-Debt")).toBeTruthy();
    expect(getByTestId("asset-trend-Crypto")).toBeTruthy();
    expect(queryByTestId("asset-trend-Cash")).toBeNull();
  });

  it("keeps charts and snapshot controls while hiding optional insights in Minimal mode", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(maySnapshot);
    store.getState().addMonthlySnapshot(aprilSnapshot);
    store.getState().updatePreferences({ displayMode: "minimal" });

    const { getByTestId, getByText, queryByTestId, queryByText } = await render(
      <ProgressScreen store={store} />,
    );

    expect(getByText("Portfolio Growth")).toBeTruthy();
    expect(queryByText("Value by asset class")).toBeNull();
    expect(queryByText("+17.45%")).toBeNull();
    expect(queryByText("Market change")).toBeNull();
    expect(queryByTestId("portfolio-trend-Invested")).toBeNull();
    expect(getByTestId("progress-details-toggle")).toHaveProp("accessibilityState", { expanded: false });
    await fireEvent.press(getByTestId("progress-details-toggle"));
    expect(getByTestId("progress-details-toggle")).toHaveProp("accessibilityState", { expanded: true });
    expect(getByText("Value by asset class")).toBeTruthy();
    expect(getByText("+17.45%")).toHaveStyle({ color: colors.profit });
    expect(getByTestId("monthly-history-panel")).toBeTruthy();
    expect(getByTestId("month-end-snapshot-status-card")).toBeTruthy();
    expect(queryByText("May 2026: Crypto +12.50%")).toBeNull();
    expect(queryByTestId("asset-latest-summary")).toBeNull();
    expect(queryByText(/share/u)).toBeNull();
    await fireEvent.press(getByTestId("progress-details-toggle"));
    expect(queryByText("Value by asset class")).toBeNull();
    expect(queryByText("+17.45%")).toBeNull();
  });

  it("keeps Minimal month selection, masks and stored records intact through disclosure and mode changes", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(aprilSnapshot);
    store.getState().addMonthlySnapshot(maySnapshot);
    store.getState().updatePreferences({ displayMode: "minimal", maskWealthValues: true });
    const saved = store.getState().monthlySnapshots;
    const view = await render(<ProgressScreen store={store} />);

    expect(view.queryByTestId("asset-trend-chart")).toBeNull();
    expect(within(view.getByTestId("portfolio-trend-selected-panel")).getByText(MASKED_INR_VALUE)).toBeTruthy();
    expect(view.queryByText("₹13.85L")).toBeNull();
    await fireEvent.press(view.getByTestId("portfolio-trend-previous-month"));
    await fireEvent.press(view.getByTestId("progress-details-toggle"));
    expect(view.getByTestId("portfolio-trend-selected-panel").props.accessibilityLabel).toContain("Apr 2026");
    expect(view.getByTestId("portfolio-trend-selected-panel").props.accessibilityLabel).toContain("Amounts hidden");
    expect(view.getByTestId("asset-trend-chart", { includeHiddenElements: true })).toBeTruthy();
    await fireEvent.press(view.getByTestId("progress-details-toggle"));
    expect(view.queryByTestId("asset-trend-chart", { includeHiddenElements: true })).toBeNull();
    await act(() => store.getState().updatePreferences({ displayMode: "standard" }));
    expect(view.getByTestId("asset-trend-chart", { includeHiddenElements: true })).toBeTruthy();
    expect(view.queryByTestId("progress-details-toggle")).toBeNull();
    expect(store.getState().monthlySnapshots).toEqual(saved);
  });

  it("retains a missing-month warning and navigable history in collapsed Minimal", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(marchSnapshot);
    store.getState().addMonthlySnapshot(maySnapshot);
    store.getState().updatePreferences({ displayMode: "minimal" });
    const view = await render(<ProgressScreen store={store} />);
    expect(view.getByTestId("portfolio-chart-context")).toHaveTextContent(/missing|gap/i);
    expect(view.getByTestId("monthly-history-panel")).toBeTruthy();
    expect(view.queryByText("Value by asset class")).toBeNull();
  });

  it("keeps deterministic visual QA charts visible while automation is skipped", async () => {
    const visualQaSpy = jest
      .spyOn(visualQaSeed, "isVisualQaSessionActive")
      .mockReturnValue(true);
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(maySnapshot);
    store.getState().addMonthlySnapshot(aprilSnapshot);

    const { getByTestId, getByText, queryByTestId } = await render(
      <ProgressScreen store={store} />,
    );

    expect(getByText("Portfolio Growth")).toBeTruthy();
    expect(getByTestId("portfolio-trend-previous-month")).toBeTruthy();
    expect(queryByTestId("progress-trends-building")).toBeNull();
    visualQaSpy.mockRestore();
  });

  it("steps both charts through one month and keeps it when the range still covers it (#878)", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(maySnapshot);
    store.getState().addMonthlySnapshot(aprilSnapshot);
    store.getState().addMonthlySnapshot(marchSnapshot);

    const { getByTestId, queryByTestId, queryByText } = await render(
      <ProgressScreen store={store} />,
    );

    const label = (testID: string) => getByTestId(testID).props.accessibilityLabel;
    const button = (testID: string) => getByTestId(testID);

    expect(button("portfolio-trend-previous-month")).toHaveStyle({
      minHeight: interaction.minimumTouchTarget,
      minWidth: interaction.minimumTouchTarget,
    });
    expect(button("portfolio-trend-next-month")).toHaveStyle({
      minHeight: interaction.minimumTouchTarget,
      minWidth: interaction.minimumTouchTarget,
    });

    expect(label("portfolio-trend-selected-panel")).toContain("May 2026");
    expect(label("asset-trend-selected-panel")).toContain("May 2026");
    expect(button("portfolio-trend-previous-month").props.accessibilityState).toMatchObject({ disabled: false });
    expect(button("portfolio-trend-next-month").props.accessibilityState).toMatchObject({ disabled: true });
    expect(button("asset-trend-next-month").props.accessibilityState).toMatchObject({ disabled: true });

    await fireEvent.press(button("portfolio-trend-previous-month"));
    expect(label("portfolio-trend-selected-panel")).toContain("Apr 2026");
    expect(label("asset-trend-selected-panel")).toContain("Apr 2026");
    expect(getByTestId("progress-summary-month")).toHaveTextContent(/April 2026/u);
    expect(queryByText("May 2026: Crypto +12.50%")).toBeNull();
    expect(queryByTestId("asset-latest-summary")).toBeNull();

    await fireEvent.press(button("asset-trend-previous-month"));
    expect(label("portfolio-trend-selected-panel")).toContain("Mar 2026");
    expect(label("asset-trend-selected-panel")).toContain("Mar 2026");
    expect(button("portfolio-trend-previous-month").props.accessibilityState).toMatchObject({ disabled: true });
    expect(button("asset-trend-next-month").props.accessibilityState).toMatchObject({ disabled: false });

    // 3M still covers March, so the month stays.
    await fireEvent.press(button("portfolio-monthly-chart-range-3M"));
    expect(button("portfolio-monthly-chart-range-3M").props.accessibilityState).toEqual({ selected: true });
    expect(label("portfolio-trend-selected-panel")).toContain("Mar 2026");
    expect(label("asset-trend-selected-panel")).toContain("Mar 2026");
    expect(queryByTestId("asset-monthly-chart-range-3M")).toBeNull();
  });

  it("widens both charts to All when the answer picks a month outside the range (#878)", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    for (let index = 0; index < 9; index++) {
      const month = new Date(Date.UTC(2025, index, 1)).toISOString().slice(0, 7);
      store.getState().addMonthlySnapshot(chartSnapshot(month, {
        cryptoValue: 100000, debtValue: 200000, equityValue: 700000, investedValue: 900000, portfolioValue: 1100000 + index,
      }));
    }
    const { getByTestId } = await render(<ProgressScreen store={store} />);
    expect(getByTestId("portfolio-monthly-chart-range-6M").props.accessibilityState).toEqual({ selected: true });

    await fireEvent.press(getByTestId("progress-summary-month"));
    await fireEvent.press(getByTestId("progress-summary-month-2025-01"));

    expect(getByTestId("portfolio-monthly-chart-range-All").props.accessibilityState).toEqual({ selected: true });
    expect(getByTestId("portfolio-trend-selected-panel").props.accessibilityLabel).toContain("Jan 2025");
    expect(getByTestId("asset-trend-selected-panel").props.accessibilityLabel).toContain("Jan 2025");

    // Narrowing again moves the month to the range's latest month.
    await fireEvent.press(getByTestId("portfolio-monthly-chart-range-3M"));
    expect(getByTestId("progress-summary-month")).toHaveTextContent(/September 2025/u);
    expect(getByTestId("portfolio-trend-selected-panel").props.accessibilityLabel).toMatch(/^Sept? 2025/u);
  });

  it("compares investments without Cash, so the figures add up (#878)", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(aprilSnapshot);
    store.getState().addMonthlySnapshot(maySnapshot);
    const { getByTestId } = await render(<ProgressScreen store={store} />);
    // May: ₹13.85L portfolio - ₹1.4L Cash = ₹12.45L investments; ₹12.45L - ₹10.6L invested = +₹1.85L.
    expect(within(getByTestId("progress-investments-value")).getByText("₹12.45L")).toBeTruthy();
    expect(within(getByTestId("progress-invested-value")).getByText("₹10.6L")).toBeTruthy();
    expect(within(getByTestId("progress-difference-amount")).getByText("+₹1.85L")).toBeTruthy();
    expect(within(getByTestId("portfolio-comparison-layout")).queryByText("₹13.85L")).toBeNull();
    expect(getByTestId("portfolio-trend-selected-panel").props.accessibilityLabel).toContain("Investments excluding Cash ₹12.45L");
  });

  it("shows a routine month-end status as a quiet chip (#878)", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(aprilSnapshot);
    store.getState().addMonthlySnapshot(maySnapshot);
    const { getByTestId } = await render(<ProgressScreen store={store} />);
    expect(getByTestId("month-end-snapshot-status-card")).toHaveStyle({ alignSelf: "flex-start" });
    expect(within(getByTestId("month-end-snapshot-status-card")).queryByText("Details")).toBeNull();
  });

  it("masks chart amounts while keeping percentages visible", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(maySnapshot);
    store.getState().addMonthlySnapshot(aprilSnapshot);
    store.getState().updatePreferences({ maskWealthValues: true });

    const {
      getByTestId,
      getAllByText,
      queryByTestId,
      queryByText,
      getAllByTestId,
    } = await render(<ProgressScreen store={store} />);
    const [portfolioChart, assetChart] = getAllByTestId("progress-trend-plot", {
      includeHiddenElements: true,
    });

    expect(getAllByText(MASKED_INR_VALUE).length).toBeGreaterThanOrEqual(3);
    expect(queryByText("₹20L")).toBeNull();
    expect(queryByText("₹13,85,000.00")).toBeNull();
    expect(
      within(getByTestId("progress-monthly-answer")).getAllByText(MASKED_INR_VALUE).length,
    ).toBeGreaterThanOrEqual(3);
    expect(queryByText("May 2026: Crypto +12.50%")).toBeNull();
    expect(queryByTestId("asset-latest-summary")).toBeNull();
    expect(queryByTestId("selected-snapshot-summary")).toBeNull();
    await fireEvent.press(getByTestId("open-monthly-history"));
    await fireEvent.press(getByTestId("snapshot-month-2026-05"));
    expect(getByTestId("selected-snapshot-summary")).toBeTruthy();
    expect(getAllByText("+17.45%").length).toBeGreaterThan(0);
    expect(queryByText("37.50%")).toBeNull();
    expect(queryByText("Hidden")).toBeNull();
    expect(portfolioChart.props.formatYLabel("2000000")).toBe(MASKED_INR_VALUE);
    expect(assetChart.props.formatYLabel("2000000")).toBe(MASKED_INR_VALUE);
  });

  it.each([
    {
      expectedMax: 5,
      expectedStep: 2.5,
      label: "small values",
      snapshots: [
        chartSnapshot("2026-01", {
          cryptoValue: 0,
          debtValue: 1,
          equityValue: 4,
          investedValue: 2,
          portfolioValue: 4,
        }),
        chartSnapshot("2026-02", {
          cryptoValue: 0.5,
          debtValue: 1.5,
          equityValue: 5,
          investedValue: 2.5,
          portfolioValue: 5,
        }),
      ],
    },
    {
      expectedMax: 10000000,
      expectedStep: 5000000,
      label: "large values",
      snapshots: [
        chartSnapshot("2026-01", {
          cryptoValue: 500000,
          debtValue: 1000000,
          equityValue: 8000000,
          investedValue: 7500000,
          portfolioValue: 8000000,
        }),
        chartSnapshot("2026-02", {
          cryptoValue: 500000,
          debtValue: 1000000,
          equityValue: 9000000,
          investedValue: 8500000,
          portfolioValue: 9000000,
        }),
      ],
    },
    {
      expectedMax: 2,
      expectedStep: 1,
      label: "all-zero history",
      snapshots: [
        chartSnapshot("2026-01", {
          cryptoValue: 0,
          debtValue: 0,
          equityValue: 0,
          investedValue: 0,
          portfolioValue: 0,
        }),
        chartSnapshot("2026-02", {
          cryptoValue: 0,
          debtValue: 0,
          equityValue: 0,
          investedValue: 0,
          portfolioValue: 0,
        }),
      ],
    },
  ])("uses matching native ticks for both charts with $label", async ({
    expectedMax,
    expectedStep,
    snapshots,
  }) => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    snapshots.forEach((snapshot) => store.getState().addMonthlySnapshot(snapshot));

    const { getAllByTestId } = await render(<ProgressScreen store={store} />);
    const [portfolioChart, assetChart] = getAllByTestId("progress-trend-plot", {
      includeHiddenElements: true,
    });

      const hasAssetValue = snapshots.some((snapshot) =>
        [snapshot.equityValue, snapshot.debtValue, snapshot.cryptoValue].some(
          (value) => value !== 0,
        ),
      );
      expect(Boolean(assetChart)).toBe(hasAssetValue);
      if (!hasAssetValue) {
        expect(screen.getByText("No asset-class value in this range.")).toBeTruthy();
      }

    for (const chart of [portfolioChart, assetChart].filter(Boolean)) {
      expect(chart.props.model.maxValue).toBe(expectedMax);
      // Zero-based, two equal sections.
      expect(chart.props.model.yTicks).toEqual([0, expectedStep, 2 * expectedStep]);
      expect(chart.props.formatYLabel(2000000)).toBe("₹20L");
    }
  });

  it("keeps every month and the inspected month when the plot is re-measured", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(
      chartSnapshot("2026-01", {
        cryptoValue: 1,
        debtValue: 2,
        equityValue: 4,
        investedValue: 5,
        portfolioValue: 6,
      }),
    );
    store.getState().addMonthlySnapshot(
      chartSnapshot("2026-02", {
        cryptoValue: 1,
        debtValue: 2,
        equityValue: 5,
        investedValue: 6,
        portfolioValue: 7,
      }),
    );
    store.getState().addMonthlySnapshot(
      chartSnapshot("2026-03", {
        cryptoValue: 1,
        debtValue: 2,
        equityValue: 6,
        investedValue: 7,
        portfolioValue: 8,
      }),
    );

    const { getAllByTestId, getByTestId } = await render(
      <ProgressScreen store={store} />,
    );
    const layoutSurface = async (testID: string, width: number) => {
      await fireEvent(getByTestId(testID, { includeHiddenElements: true }), "layout", {
        nativeEvent: { layout: { width } },
      });
    };
    const plots = () => getAllByTestId("progress-trend-plot", { includeHiddenElements: true });

    await layoutSurface("portfolio-trend-chart", 400);
    await layoutSurface("asset-trend-chart", 400);
    // While a finger inspects, the month shows live but the plot is not redrawn,
    // which would reset the gesture; lifting the finger commits the month.
    await act(async () => plots()[0].props.onInspect(0));
    expect(getByTestId("portfolio-trend-month-navigation")).toHaveTextContent(/Jan 2026/u);
    expect(plots()[0].props.model.lines[0].pointRadii).toEqual([3, 3, 6]);
    await act(async () => plots()[0].props.onInspect(null));
    expect(getByTestId("portfolio-trend-month-navigation")).toHaveTextContent(/Jan 2026/u);
    // The asset chart keeps the very same model while inspecting, so the
    // native press is not reset by a redraw.
    const assetModel = plots()[1].props.model;
    await act(async () => plots()[1].props.onInspect(0));
    expect(getByTestId("asset-trend-month-navigation")).toHaveTextContent(/Jan 2026/u);
    expect(plots()[1].props.model).toBe(assetModel);
    await act(async () => plots()[1].props.onInspect(1));
    expect(plots()[1].props.model).toBe(assetModel);
    await act(async () => plots()[1].props.onInspect(null));
    expect(getByTestId("asset-trend-month-navigation")).toHaveTextContent(/Feb 2026/u);

    for (const width of [40, 400]) {
      await layoutSurface("portfolio-trend-chart", width);
      await layoutSurface("asset-trend-chart", width);
      for (const plot of plots()) expect(plot.props.model.count).toBe(3);
      // The month committed on the asset chart is the screen's month (#878).
      expect(getByTestId("portfolio-trend-month-navigation")).toHaveTextContent(/Feb 2026/u);
      expect(plots()[0].props.model.lines[0].pointRadii).toEqual([3, 6, 3]);
    }
  });

    it("uses endpoint-only labels in narrow enlarged-text charts", async () => {
      const original = Dimensions.get("window");
      const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
      ["2025-12", "2026-01", "2026-02"].forEach(month => {
        store.getState().addMonthlySnapshot(chartSnapshot(month, {
          cryptoValue: 0, debtValue: 10, equityValue: 100, investedValue: 90, portfolioValue: 110,
        }));
      });
      try {
        await act(() => Dimensions.set({ window: { ...original, width: 360, fontScale: 1.3 } }));
        const view = await render(<ProgressScreen store={store} />);
        await fireEvent(view.getByTestId("portfolio-trend-chart", { includeHiddenElements: true }), "layout", {
          nativeEvent: { layout: { width: 280 } },
        });
        const chart = view.getAllByTestId("progress-trend-plot", { includeHiddenElements: true })[0];
        expect(chart.props.model.xLabels.map((label: { text: string }) => label.text)).toEqual([
          "Dec\n2025", "Feb\n2026",
        ]);
        expect(chart.props.model.count).toBe(3);
        await view.unmount();
      } finally {
        await act(() => Dimensions.set({ window: original }));
      }
    });

    it.each([3, 12, 60, 120])("keeps all %i months and readable sparse labels inside the measured plot", async (count) => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    for (let index = 0; index < count; index++) {
      const month = new Date(Date.UTC(2016, index, 1)).toISOString().slice(0, 7);
      store.getState().addMonthlySnapshot(chartSnapshot(month, {
        cryptoValue: 100000,
        debtValue: 200000,
        equityValue: index === count - 1 ? 8700000 : 700000 + index * 1000,
        investedValue: 900000,
        portfolioValue: index === count - 1 ? 9000000 : 1000000 + index * 1000,
      }));
    }
    const { getByTestId, getAllByTestId } = await render(<ProgressScreen store={store} />);
    await fireEvent.press(getByTestId("portfolio-monthly-chart-range-All"));
    for (const width of [280, 400]) {
      for (const prefix of ["portfolio", "asset"]) {
        await fireEvent(getByTestId(`${prefix}-trend-chart`, { includeHiddenElements: true }), "layout", {
          nativeEvent: { layout: { width } },
        });
      }
      for (const chart of getAllByTestId("progress-trend-plot", { includeHiddenElements: true })) {
        const { model } = chart.props;
        expect(model.count).toBe(count);
        for (const line of model.lines) {
          // Every month stays on the line; markers thin out on long ranges.
          expect(line.values).toHaveLength(count);
          expect(line.pointRadii.at(-1)).toBe(6);
          expect(line.pointRadii.slice(0, -1).every((radius: number) => radius === (count > 24 ? 0 : 3)))
            .toBe(true);
        }
        const { fontScale } = Dimensions.get("window");
        const narrowEnlarged = fontScale > 1.15 && width - Math.ceil(52 * fontScale) < 250;
        expect(model.xLabels).toHaveLength(narrowEnlarged ? 2 : 3);
        expect(model.xLabels[0]).toMatchObject({ align: "left", index: 0 });
        expect(model.xLabels.at(-1)).toMatchObject({ align: "right", index: count - 1 });
        if (count > 12) expect(model.xLabels.at(-1).text).toContain("\n");
      }
    }
  });

  describe.each(["standard", "minimal"] as const)("%s monthly line geometry", (displayMode) => {
    it.each([
      { label: "rising", values: [1929000, 1987000, 5722000] },
      { label: "falling", values: [5722000, 1987000, 1929000] },
      { label: "flat", values: [1929000, 1929000, 1929000] },
      { label: "two-point", values: [1929000, 1987000] },
    ])("uses straight segments and unchanged points for $label history", async ({ values }) => {
      const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
      store.getState().updatePreferences({ displayMode });
      values.forEach((value, index) => {
        store.getState().addMonthlySnapshot(chartSnapshot(`2026-0${index + 1}`, {
          cryptoValue: 0,
          debtValue: 0,
          equityValue: value,
          investedValue: 1900000,
          portfolioValue: value,
        }));
      });
      const saved = store.getState().monthlySnapshots;
      const view = await render(<ProgressScreen store={store} />);
      const assertPortfolio = () => {
        const chart = view.getAllByTestId("progress-trend-plot", { includeHiddenElements: true })[0];
        expect(chart.props.model.lines[0].values).toEqual(values);
        return chart;
      };
      assertPortfolio();
      if (displayMode === "minimal") await fireEvent.press(view.getByTestId("progress-details-toggle"));
      expect(assertPortfolio().props.model.lines[1].values)
        .toEqual(values.map(() => 1900000));
      const asset = view.getAllByTestId("progress-trend-plot", { includeHiddenElements: true })[1];
      expect(asset.props.model.lines[0].values).toEqual(values);
      await fireEvent.press(view.getByTestId("progress-mask-toggle"));
      expect(assertPortfolio().props.formatYLabel("1929000")).toBe(MASKED_INR_VALUE);
      expect(store.getState().monthlySnapshots).toEqual(saved);
    });
  });

  it("breaks lines at missing months and withholds their monthly percentage", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(aprilSnapshot);
    store.getState().addMonthlySnapshot({ ...maySnapshot, id: "july", month: "2026-07" });
    const screen = await render(<ProgressScreen store={store} />);
    const [portfolio, asset] = screen.getAllByTestId("progress-trend-plot", { includeHiddenElements: true });
    // No line or fill bridges April to July; every series breaks at the same month.
    expect(portfolio.props.model.fillUnderFirst).toBe(false);
    expect(portfolio.props.model.segments).toEqual([[0, 0], [1, 1]]);
    expect(asset.props.model.segments).toEqual(portfolio.props.model.segments);
    expect(screen.getByTestId("asset-trend-selected-panel").props.accessibilityLabel)
      .toContain("Previous calendar month is missing; change unavailable");
    expect(screen.getByTestId("portfolio-chart-context")).toHaveTextContent(/Missing months/u);
  });

  it("hides only series that stay zero across the selected range", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot({ ...aprilSnapshot, cryptoValue: 0, cashValue: 160000 });
    store.getState().addMonthlySnapshot({ ...maySnapshot, cryptoValue: 0, debtValue: 0, cashValue: 505000 });
    const screen = await render(<ProgressScreen store={store} />);
    expect(screen.queryByTestId("asset-trend-Crypto")).toBeNull();
    expect(screen.getByTestId("asset-trend-Debt")).toBeTruthy();
    expect(screen.getAllByTestId("progress-trend-plot", { includeHiddenElements: true })[1].props.model.lines)
      .toHaveLength(2);
  });

  it("gives a focused small asset series its own disclosed scale", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(chartSnapshot("2026-01", {
      cryptoValue: 2,
      debtValue: 10,
      equityValue: 900000,
      investedValue: 800000,
      portfolioValue: 900012,
    }));
    store.getState().addMonthlySnapshot(chartSnapshot("2026-02", {
      cryptoValue: 3,
      debtValue: 12,
      equityValue: 1000000,
      investedValue: 900000,
      portfolioValue: 1000015,
    }));

    const { getAllByTestId, getByTestId, queryByTestId } = await render(
      <ProgressScreen store={store} />,
    );
    const initialAssetChart = getAllByTestId("progress-trend-plot", {
      includeHiddenElements: true,
    })[1];
    expect(initialAssetChart.props.model.lines).toHaveLength(3);
    expect(initialAssetChart.props.model.maxValue).toBe(2000000);
    // Overlapping asset fills would hide each other, so only a focused class is filled.
    expect(initialAssetChart.props.model.fillUnderFirst).toBe(false);

    await fireEvent.press(getByTestId("asset-trend-Debt"));

    const focusedAssetChart = getAllByTestId("progress-trend-plot", {
      includeHiddenElements: true,
    })[1];
    expect(focusedAssetChart.props.model.lines).toHaveLength(1);
    expect(focusedAssetChart.props.model.lines[0].values)
      .toEqual([10, 12]);
    expect(focusedAssetChart.props.model.maxValue).toBe(20);
    expect(focusedAssetChart.props.model.fillUnderFirst).toBe(true);
    expect(getByTestId("asset-trend-focused-scale")).toHaveTextContent(
      "Debt scale · Other asset lines hidden",
    );

    await fireEvent.press(getByTestId("asset-trend-Debt"));
    expect(queryByTestId("asset-trend-focused-scale")).toBeNull();
    expect(getAllByTestId("progress-trend-plot", { includeHiddenElements: true })[1].props.model.lines)
      .toHaveLength(3);
  });

  it("disables chart animation when reduced motion is enabled", async () => {
    jest.mocked(useReducedMotionPreference).mockReturnValue(true);

    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(maySnapshot);
    store.getState().addMonthlySnapshot(aprilSnapshot);

    const { getAllByTestId } = await render(<ProgressScreen store={store} />);
    const [portfolioChart, assetChart] = getAllByTestId("progress-trend-plot", {
      includeHiddenElements: true,
    });

    expect(portfolioChart.props.model.animate).toBe(false);
    expect(assetChart.props.model.animate).toBe(false);
  });

  it("renders one timeframe for both charts and updates it (#878)", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(marchSnapshot);
    store.getState().addMonthlySnapshot(aprilSnapshot);
    store.getState().addMonthlySnapshot(maySnapshot);

    const { getByTestId, queryByTestId, queryByText } = await render(
      <ProgressScreen store={store} />,
    );

    expect(getByTestId("portfolio-monthly-chart-range-3M")).toBeTruthy();
    expect(getByTestId("portfolio-monthly-chart-range-6M")).toBeTruthy();
    expect(getByTestId("portfolio-monthly-chart-range-1Y")).toBeTruthy();
    expect(getByTestId("portfolio-monthly-chart-range-All")).toBeTruthy();
    expect(getByTestId("portfolio-monthly-chart-range-Custom")).toBeTruthy();
    expect(queryByTestId("asset-monthly-chart-range-3M")).toBeNull();
    expect(queryByTestId("asset-chart-context")).toBeNull();
    expect(getByTestId("portfolio-monthly-chart-range-3M").props.accessibilityLabel).toBe("Charts: show 3M");

    await fireEvent.press(getByTestId("portfolio-monthly-chart-range-3M"));

    expect(queryByText("Mar 2026")).toBeNull();
    const id = "portfolio-monthly-chart-range-3M";
    expect(getByTestId(id)).toHaveStyle({ backgroundColor: colors.primary });
    expect(within(getByTestId(id)).getByText("3M")).toHaveStyle({ color: colors.text.inverse });
    expect(getByTestId("portfolio-chart-context")).toHaveTextContent(
      "Mar 2026 to May 2026",
    );
  });

  it("cancels a custom range without changing either chart or the monthly answer", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(marchSnapshot);
    store.getState().addMonthlySnapshot(aprilSnapshot);
    store.getState().addMonthlySnapshot(maySnapshot);

    const { getAllByTestId, getByTestId, queryByTestId } = await render(
      <ProgressScreen store={store} />,
    );

    await fireEvent.press(getByTestId("portfolio-monthly-chart-range-Custom"));
    expect(getByTestId("portfolio-custom-range-panel")).toBeTruthy();
    await fireEvent.press(getByTestId("portfolio-custom-range-start"));
    await fireEvent.press(getByTestId("portfolio-custom-range-start-2026-04"));
    await fireEvent.press(getByTestId("portfolio-custom-range-cancel"));

    expect(queryByTestId("portfolio-custom-range-panel")).toBeNull();
    expect(getByTestId("portfolio-monthly-chart-range-All")).toHaveStyle({ backgroundColor: colors.primary });
    expect(within(getByTestId("progress-monthly-answer")).getByText("₹13.85L")).toBeTruthy();
    const [portfolioChart, assetChart] = getAllByTestId("progress-trend-plot", {
      includeHiddenElements: true,
    });
    expect(portfolioChart.props.model.count).toBe(3);
    expect(assetChart.props.model.count).toBe(3);
  });

  it("treats Android Back as cancel in the custom range panel", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(marchSnapshot);
    store.getState().addMonthlySnapshot(aprilSnapshot);
    store.getState().addMonthlySnapshot(maySnapshot);

    const { getByTestId, queryByTestId } = await render(<ProgressScreen store={store} />);

    await fireEvent.press(getByTestId("portfolio-monthly-chart-range-Custom"));
    await fireEvent(getByTestId("portfolio-custom-range-modal"), "requestClose");

    expect(queryByTestId("portfolio-custom-range-panel")).toBeNull();
    expect(getByTestId("portfolio-monthly-chart-range-All")).toHaveStyle({ backgroundColor: colors.primary });
  });

  it("applies one custom range to both charts from persisted snapshot months (#878)", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(marchSnapshot);
    store.getState().addMonthlySnapshot(aprilSnapshot);
    store.getState().addMonthlySnapshot(maySnapshot);

    const { getAllByTestId, getByTestId, queryByTestId } = await render(
      <ProgressScreen store={store} />,
    );

    await fireEvent.press(getByTestId("portfolio-monthly-chart-range-Custom"));
    await fireEvent.press(getByTestId("portfolio-custom-range-start"));

    expect(getByTestId("portfolio-custom-range-start-2026-03")).toBeTruthy();
    expect(getByTestId("portfolio-custom-range-start-2026-04")).toBeTruthy();
    expect(
      queryByTestId("portfolio-custom-range-start-2026-05"),
    ).toBeNull();
    expect(
      queryByTestId("portfolio-custom-range-start-2026-02"),
    ).toBeNull();

    await fireEvent.press(getByTestId("portfolio-custom-range-start-2026-04"));
    await fireEvent.press(getByTestId("portfolio-custom-range-apply"));

    const [portfolioChart, assetChart] = getAllByTestId("progress-trend-plot", {
      includeHiddenElements: true,
    });

    expect(portfolioChart.props.model.count).toBe(2);
    expect(assetChart.props.model.count).toBe(2);
  });

  it("only offers valid end months after the selected start month", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(marchSnapshot);
    store.getState().addMonthlySnapshot(aprilSnapshot);
    store.getState().addMonthlySnapshot(maySnapshot);

    const { getByTestId, queryByTestId } = await render(
      <ProgressScreen store={store} />,
    );

    await fireEvent.press(getByTestId("portfolio-monthly-chart-range-Custom"));
    await fireEvent.press(getByTestId("portfolio-custom-range-end"));
    await fireEvent.press(getByTestId("portfolio-custom-range-end-2026-04"));
    await fireEvent.press(getByTestId("portfolio-custom-range-start"));
    expect(
      queryByTestId("portfolio-custom-range-start-2026-05"),
    ).toBeNull();
    await fireEvent.press(getByTestId("portfolio-custom-range-start-2026-04"));

    expect(getByTestId("portfolio-custom-range-end")).toHaveTextContent(
      /May 2026/,
    );
    await fireEvent.press(getByTestId("portfolio-custom-range-end"));
    expect(
      queryByTestId("portfolio-custom-range-end-2026-03"),
    ).toBeNull();
    expect(
      queryByTestId("portfolio-custom-range-end-2026-04"),
    ).toBeNull();
    expect(getByTestId("portfolio-custom-range-end-2026-05")).toBeTruthy();
    await fireEvent.press(getByTestId("portfolio-custom-range-end-2026-05"));
    await fireEvent.press(getByTestId("portfolio-custom-range-apply"));

    expect(queryByTestId("portfolio-custom-range-error")).toBeNull();
  });

  it("selects stored months across ten years through year-first navigation", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    for (let index = 0; index < 120; index += 1) {
      const month = new Date(Date.UTC(2016, index, 1)).toISOString().slice(0, 7);
      store.getState().addMonthlySnapshot(chartSnapshot(month, {
        cryptoValue: 100000,
        debtValue: 200000,
        equityValue: 700000 + index * 1000,
        investedValue: 900000,
        portfolioValue: 1000000 + index * 1000,
      }));
    }

    const { getByTestId, getByText, queryByTestId } = await render(
      <ProgressScreen store={store} />,
    );
    await fireEvent.press(getByTestId("portfolio-monthly-chart-range-Custom"));
    await fireEvent.press(getByTestId("portfolio-custom-range-start"));

    expect(getByText("Current selection: January 2016")).toBeTruthy();
    expect(getByTestId("portfolio-custom-range-start-previous-year")).toBeDisabled();
    expect(getByTestId("portfolio-custom-range-start-2016-01")).toBeTruthy();
    expect(queryByTestId("portfolio-custom-range-start-2017-01")).toBeNull();

    await fireEvent.press(getByTestId("portfolio-custom-range-start-choose-year"));
    expect(getByTestId("portfolio-custom-range-start-year-2025")).toBeTruthy();
    expect(getByTestId("portfolio-custom-range-start-year-2016")).toBeTruthy();
    expect(queryByTestId("portfolio-custom-range-start-year-2015")).toBeNull();
    expect(queryByTestId("portfolio-custom-range-start-year-2026")).toBeNull();
    await fireEvent.press(getByTestId("portfolio-custom-range-start-year-2025"));

    expect(getByTestId("portfolio-custom-range-start-next-year")).toBeDisabled();
    expect(getByTestId("portfolio-custom-range-start-2025-11")).toBeTruthy();
    expect(queryByTestId("portfolio-custom-range-start-2025-12")).toBeNull();
    await fireEvent.press(getByTestId("portfolio-custom-range-start-2025-11"));
    await fireEvent.press(getByTestId("portfolio-custom-range-apply"));

    expect(getByTestId("portfolio-chart-context")).toHaveTextContent(
      "Nov 2025 to Dec 2025",
    );
  });

  it("keeps missing months and invalid end years out of sparse range choices", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    for (const month of ["2016-01", "2016-03", "2026-02", "2026-05"]) {
      store.getState().addMonthlySnapshot(chartSnapshot(month, {
        cryptoValue: 100000,
        debtValue: 200000,
        equityValue: 700000,
        investedValue: 900000,
        portfolioValue: 1000000,
      }));
    }

    const { getAllByTestId, getByTestId, queryByTestId } = await render(
      <ProgressScreen store={store} />,
    );
    await fireEvent.press(getByTestId("portfolio-monthly-chart-range-Custom"));
    await fireEvent.press(getByTestId("portfolio-custom-range-start"));

    expect(getByTestId("portfolio-custom-range-start-2016-01")).toBeTruthy();
    expect(getByTestId("portfolio-custom-range-start-2016-03")).toBeTruthy();
    expect(queryByTestId("portfolio-custom-range-start-2016-02")).toBeNull();
    await fireEvent.press(getByTestId("portfolio-custom-range-start-2016-03"));
    await fireEvent.press(getByTestId("portfolio-custom-range-end"));
    await fireEvent.press(getByTestId("portfolio-custom-range-end-choose-year"));

    expect(queryByTestId("portfolio-custom-range-end-year-2016")).toBeNull();
    expect(getByTestId("portfolio-custom-range-end-year-2026")).toBeTruthy();
    // Three separate back presses, far enough apart not to be one press delivered twice.
    const clock = jest.spyOn(Date, "now").mockReturnValue(1_000);
    await fireEvent(getByTestId("portfolio-custom-range-modal"), "requestClose");
    expect(getByTestId("portfolio-custom-range-end-2026-02")).toBeTruthy();
    clock.mockReturnValue(2_000);
    await fireEvent(getByTestId("portfolio-custom-range-modal"), "requestClose");
    expect(getByTestId("portfolio-custom-range-panel")).toBeTruthy();
    clock.mockReturnValue(3_000);
    await fireEvent(getByTestId("portfolio-custom-range-modal"), "requestClose");
    expect(queryByTestId("portfolio-custom-range-panel")).toBeNull();
    clock.mockRestore();

    const [portfolioChart, assetChart] = getAllByTestId("progress-trend-plot", {
      includeHiddenElements: true,
    });
    expect(portfolioChart.props.model.count).toBe(4);
    expect(assetChart.props.model.count).toBe(4);
  });

  it("updates an existing month instead of creating duplicate snapshots", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addMonthlySnapshot(maySnapshot);
    const onComplete = jest.fn();
    const { getByTestId, getByText } = await render(
      <ReviewSnapshotScreen
        onCancel={jest.fn()}
        onComplete={onComplete}
        store={store}
      />,
    );

    await fireEvent.changeText(getByTestId("snapshot-month-input"), "2026-05");
    await fireEvent.changeText(getByTestId("snapshot-portfolio-input"), "1400000");
    await fireEvent.changeText(getByTestId("snapshot-invested-input"), "1070000");
    await fireEvent.changeText(getByTestId("snapshot-equity-input"), "890000");
    await fireEvent.changeText(getByTestId("snapshot-debt-input"), "320000");
    await fireEvent.changeText(getByTestId("snapshot-crypto-input"), "50000");
    await fireEvent.changeText(getByTestId("snapshot-cash-input"), "140000");
    await fireEvent.changeText(getByTestId("snapshot-investment-input"), "70000");
    await fireEvent.press(getByText("Save snapshot changes"));

    expect(store.getState().monthlySnapshots).toHaveLength(1);
    expect(store.getState().monthlySnapshots[0]).toMatchObject({
      id: maySnapshot.id,
      investedValue: 1070000,
      monthlyInvestment: 70000,
      performanceBasis: maySnapshot.performanceBasis,
      portfolioValue: 1400000,
    });
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
