import { act, renderHook } from "@testing-library/react-native";

import { useDashboard } from "@/src/features/dashboard/useDashboard";
import { createMemoryJsonStorage } from "@/src/services/storage";
import { createPortfolioStore } from "@/src/store";
import type { Asset, PpfAccount, Trade } from "@/src/types";
import type { UsdmFuturesAccount } from "@/src/domain/usdmFutures";

const stockAsset: Asset = {
  assetClass: "stock",
  currency: "INR",
  exchange: "NSE",
  id: "asset-reliance",
  name: "Reliance Industries",
  symbol: "RELIANCE",
  ticker: "RELIANCE.NS",
};

const etfAsset: Asset = {
  assetClass: "etf",
  currency: "INR",
  exchange: "NSE",
  id: "asset-niftybees",
  name: "Nippon India Nifty 50 BeES",
  symbol: "NIFTYBEES",
  ticker: "NIFTYBEES.NS",
};

const buyStock: Trade = {
  assetId: stockAsset.id,
  conviction: 4,
  date: "2026-04-20",
  id: "trade-stock",
  pricePerUnit: 100,
  quantity: 2,
  totalValue: 200,
  type: "buy",
};

const buyEtf: Trade = {
  assetId: etfAsset.id,
  date: "2026-04-21",
  id: "trade-etf",
  pricePerUnit: 50,
  quantity: 2,
  totalValue: 100,
  type: "buy",
};

describe("useDashboard", () => {
  it("includes only reconciled Futures wallet equity, never contract notional", async () => {
    const now = new Date("2026-09-29T12:00:00Z");
    const store = createPortfolioStore({ storage: createMemoryJsonStorage(), now: () => now });
    const account: UsdmFuturesAccount = {
      id: "binance-usdm-main", settlementAsset: "USDT", marginMode: "cross", positionMode: "one-way",
      openingAt: "2026-09-01T00:00:00Z", openingWalletUsdt: "1000",
      openingRate: { inrPerUsdt: "90", observedAt: "2026-09-01T00:00:00Z", source: "Manual dated quote" },
      events: [{ type: "execution", id: "open", at: "2026-09-02T00:00:00Z", contract: "BTCUSDT", side: "buy", quantity: "1", price: "100", feeUsdt: "1", leverage: "10" }],
      eventRates: [{ eventId: "open", inrPerUsdt: "90", observedAt: "2026-09-02T00:00:00Z", source: "Manual dated quote" }],
      valuation: {
        asOf: "2026-09-29T11:00:00Z", marks: [{ contract: "BTCUSDT", priceUsdt: "120", observedAt: "2026-09-29T11:00:00Z", source: "Binance mark" }],
        inrRate: { inrPerUsdt: "90", observedAt: "2026-09-29T11:00:00Z", source: "Manual dated quote" },
        reconciliation: { observedWalletUsdt: "999", observedAt: "2026-09-29T11:00:00Z", source: "Binance Futures wallet", allOpenPositionsConfirmed: true, allWalletEventsConfirmed: true, portfolioBoundaryConfirmed: true },
      },
    };
    await act(() => store.getState().saveFuturesAccount(account));
    const { result } = await renderHook(() => useDashboard({ now, store }));
    expect(result.current.totalValue).toBe(91710);
    expect(result.current.rollupTotals.totalInvested).toBe(90000);
    expect(result.current.rollupTotals.pnl).toBe(1710);
    expect(result.current.futuresEquityInr).toBe(91710);
    await act(() => store.getState().saveFuturesAccount({ ...account, valuation: undefined }));
    expect(result.current.totalValue).toBeNull();
    expect(result.current.rollupTotals.valuationCoverage.status).toBe("incomplete");
  });
  it("derives total, allocation, day change, quote freshness, and conviction readiness", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addAsset(stockAsset);
    store.getState().addAsset(etfAsset);
    store.getState().addTrade(buyStock);
    store.getState().addTrade(buyEtf);
    store.getState().addCashEntry({
      amount: 50,
      date: "2026-04-22",
      id: "cash-1",
      label: "Broker cash",
      purpose: "capitalContribution",
      type: "addition",
    });
    store.getState().upsertQuote({
      asOf: "2026-04-22T10:00:00.000Z",
      assetId: stockAsset.id,
      currency: "INR",
      dayChangePct: 10,
      price: 150,
      source: "yahoo",
    });
    store.getState().upsertQuote({
      asOf: "2026-04-21T10:00:00.000Z",
      assetId: etfAsset.id,
      currency: "INR",
      dayChangePct: -5,
      price: 100,
      source: "yahoo",
    });

    const { result } = await renderHook(() =>
      useDashboard({
        now: new Date("2026-04-22T10:10:00.000Z"),
        store,
      }),
    );

    expect(result.current.totalValue).toBe(550);
    expect(result.current.rollupTotals).toMatchObject({
      cashBalance: 50,
      holdingsCurrentValue: 500,
      pnl: 200,
      pnlPct: 66.67,
      totalCurrentValue: 550,
      totalInvested: 300,
      valuationCoverage: {
        pendingHoldings: 0,
        status: "complete",
        totalHoldings: 2,
        valuedHoldings: 2,
      },
    });
    expect(result.current.cashBalance).toBe(50);
    // Today only (#901): the ETF was last priced the day before, so it is left
    // out rather than mixed in, and the percentage is of the stock alone.
    expect(result.current.dayChange).toEqual({
      absolute: 27.27,
      covered: 1,
      date: "2026-04-22",
      fundsPending: 0,
      isToday: true,
      percentage: 10,
      status: "available",
      total: 2,
    });
    expect(result.current.quoteFreshness).toEqual({
      current: 1,
      manual: 0,
      missing: 0,
      stale: 1,
      status: "partial",
      total: 2,
    });
    expect(result.current.allocation).toEqual([
      {
        assetClass: "stock",
        percentage: 54.55,
        value: 300,
      },
      {
        assetClass: "etf",
        percentage: 36.36,
        value: 200,
      },
      {
        assetClass: "cash",
        percentage: 9.09,
        value: 50,
      },
    ]);
    expect(result.current.convictionReadiness).toMatchObject({
      isReady: false,
      ratedTradeCount: 1,
      requiredTradeCount: 5,
    });
    expect(result.current.rollupRows).toMatchObject([
      {
        asset: stockAsset,
        currentAllocationPct: 60,
        currentValue: 300,
        initialAllocationPct: 66.67,
        investedValue: 200,
        pnl: 100,
        pnlPct: 50,
      },
      {
        asset: etfAsset,
        currentAllocationPct: 40,
        currentValue: 200,
        initialAllocationPct: 33.33,
        investedValue: 100,
        pnl: 100,
        pnlPct: 100,
      },
    ]);
  });

  it("does not classify cash holdings as missing quotes", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const cashAsset: Asset = {
      assetClass: "cash",
      currency: "INR",
      id: "asset-cash",
      name: "Cash",
      symbol: "CASH",
      ticker: "CASH",
    };
    store.getState().addAsset(cashAsset);
    store.getState().addTrade({
      assetId: cashAsset.id,
      date: "2026-04-20",
      id: "trade-cash",
      pricePerUnit: 1,
      quantity: 100,
      totalValue: 100,
      type: "buy",
    });

    const { result } = await renderHook(() => useDashboard({ store }));

    expect(result.current.quoteFreshness).toEqual({
      current: 0,
      manual: 0,
      missing: 0,
      stale: 0,
      status: "empty",
      total: 0,
    });
  });

  it("includes debt and crypto opening positions in consolidated allocation", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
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
      id: "asset-btc",
      instrumentType: "crypto",
      name: "Bitcoin",
      quoteSourceId: "bitcoin",
      sectorType: "digitalAsset",
      symbol: "BTC",
      ticker: "bitcoin",
    };

    store.getState().addAsset(debtAsset);
    store.getState().addAsset(cryptoAsset);
    store.getState().addOpeningPosition({
      assetId: debtAsset.id,
      averageCostPrice: 950,
      currentPrice: 1000,
      date: "2026-04-20",
      id: "opening-ppf",
      quantity: 100,
    });
    store.getState().addOpeningPosition({
      assetId: cryptoAsset.id,
      averageCostPrice: 5000000,
      currentPrice: 5800000,
      date: "2026-04-20",
      id: "opening-btc",
      quantity: 0.02,
    });
    store.getState().upsertQuote({
      asOf: "2026-04-22T10:00:00.000Z",
      assetId: cryptoAsset.id,
      currency: "INR",
      price: 6000000,
      source: "coingecko",
    });
    store.getState().addCashEntry({
      amount: 30000,
      date: "2026-04-22",
      id: "cash-1",
      label: "Broker cash",
      purpose: "capitalContribution",
      type: "addition",
    });

    const { result } = await renderHook(() => useDashboard({ store }));

    expect(result.current.totalValue).toBe(250000);
    expect(result.current.allocation).toEqual([
      { assetClass: "crypto", percentage: 48, value: 120000 },
      { assetClass: "debt", percentage: 40, value: 100000 },
      { assetClass: "cash", percentage: 12, value: 30000 },
    ]);
    expect(result.current.instrumentAllocation).toEqual([
      { label: "crypto", percentage: 54.55, value: 120000 },
      { label: "ppf", percentage: 45.45, value: 100000 },
    ]);
    expect(result.current.sectorAllocation).toEqual([
      { label: "digitalAsset", percentage: 54.55, value: 120000 },
      { label: "fixedIncome", percentage: 45.45, value: 100000 },
    ]);
  });

  it("derives current-month investment and Cash change without household rates", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addAsset(stockAsset);
    store.getState().addTrade({
      ...buyStock,
      date: "2026-05-05",
      totalValue: 200,
    });
    store.getState().addTrade({
      ...buyEtf,
      assetId: stockAsset.id,
      date: "2026-04-21",
      id: "trade-old",
      totalValue: 1000,
    });
    store.getState().addCashEntry({
      amount: 1000,
      date: "2026-05-01",
      id: "cash-addition",
      label: "Salary",
      purpose: "capitalContribution",
      type: "addition",
    });
    store.getState().addCashEntry({
      amount: 250,
      date: "2026-05-10",
      id: "cash-withdrawal",
      label: "Transfer",
      purpose: "withdrawal",
      type: "withdrawal",
    });
    store.getState().addOpeningPosition({
      assetId: stockAsset.id,
      averageCostPrice: 50,
      currentPrice: 60,
      date: "2026-05-12",
      id: "opening-current-month",
      quantity: 4,
    });
    store.getState().addTrade({
      ...buyStock,
      date: "2026-05-20",
      id: "future-trade",
      totalValue: 900,
    });
    store.getState().addOpeningPosition({
      assetId: stockAsset.id,
      averageCostPrice: 100,
      currentPrice: 100,
      date: "2026-05-21",
      id: "future-opening",
      quantity: 5,
    });
    store.getState().addCashEntry({
      amount: 3000,
      date: "2026-05-22",
      id: "future-cash",
      label: "Future salary",
      purpose: "capitalContribution",
      type: "addition",
    });

    const { result } = await renderHook(() =>
      useDashboard({ now: new Date("2026-05-16T00:00:00.000Z"), store }),
    );

    expect(result.current.monthlyMetrics).toEqual({
      cashAdded: 1000,
      cashChange: 750,
      investment: 400,
    });
  });

  it("toggles value masking through the dashboard hook", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const { result } = await renderHook(() => useDashboard({ store }));

    expect(result.current.maskWealthValues).toBe(false);

    await act(() => {
      result.current.toggleMaskWealthValues();
    });

    expect(store.getState().preferences.maskWealthValues).toBe(true);
  });

  it("refreshes quotes and persists refreshed quote cache", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addAsset(stockAsset);
    store.getState().addTrade(buyStock);
    const cachedQuote = {
      asOf: "2026-05-15T10:00:00.000Z",
      assetId: stockAsset.id,
      currency: "INR" as const,
      dayChangePct: 1.5,
      price: 165,
      source: "yahoo" as const,
    };
    store.getState().upsertQuote(cachedQuote);
    const refreshQuotes = jest.fn().mockResolvedValue({
      failed: [],
      quoteCache: {
        [stockAsset.id]: {
          asOf: "2026-05-16T10:00:00.000Z",
          assetId: stockAsset.id,
          currency: "INR",
          price: 175,
          source: "yahoo",
        },
      },
      timedOut: [],
      updated: [stockAsset.id],
    });
    const { result } = await renderHook(() =>
      useDashboard({ refreshQuotes, store }),
    );

    await act(async () => {
      await result.current.refresh();
    });

    expect(refreshQuotes).toHaveBeenCalledWith({
      assets: [expect.objectContaining(stockAsset)],
      cachedQuotes: {
        [stockAsset.id]: cachedQuote,
      },
    });
    expect(store.getState().quoteCache[stockAsset.id]).toMatchObject({
      price: 175,
      source: "yahoo",
    });
  });

  it("includes confirmed PPF value in portfolio totals and Debt allocation", async () => {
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

    const { result } = await renderHook(() =>
      useDashboard({ now: new Date("2026-08-15T10:00:00.000Z"), store }),
    );

    expect(result.current.totalValue).toBe(100_000);
    expect(result.current.rollupTotals).toMatchObject({
      holdingsCurrentValue: 100_000,
      totalCurrentValue: 100_000,
      totalInvested: 100_000,
    });
    expect(result.current.allocation).toEqual([
      { assetClass: "debt", percentage: 100, value: 100_000 },
    ]);
  });

  it("replaces a linked legacy PPF holding instead of double counting it", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const legacyPpf: Asset = {
      assetClass: "debt",
      currency: "INR",
      id: "legacy-ppf",
      instrumentType: "ppf",
      name: "Old PPF",
      sectorType: "other",
      symbol: "PPF",
      ticker: "PPF",
    };
    store.getState().addAsset(legacyPpf);
    store.getState().addOpeningPosition({
      assetId: legacyPpf.id,
      averageCostPrice: 100_000,
      currentPrice: 100_000,
      date: "2026-07-01",
      id: "legacy-opening",
      quantity: 1,
    });
    store.getState().addPpfAccount({
      balanceAsOf: "2026-07-31",
      confirmedBalance: 100_000,
      createdAt: "2026-08-01T10:00:00.000Z",
      id: "ppf-linked",
      legacyAssetId: legacyPpf.id,
      nickname: "Primary PPF",
      opening: { financialYearStart: 2020, kind: "financialYear" },
      provider: "India Post",
      status: "active",
    });

    const { result } = await renderHook(() =>
      useDashboard({ now: new Date("2026-08-15T10:00:00.000Z"), store }),
    );

    expect(result.current.totalValue).toBe(100_000);
    expect(result.current.rollupTotals.totalInvested).toBe(100_000);
    expect(result.current.monthlyMetrics.investment).toBe(0);
    expect(result.current.allocation).toEqual([
      { assetClass: "debt", percentage: 100, value: 100_000 },
    ]);
  });

  it("counts an imported buy's charges in this month's investment (#649)", async () => {
    const now = new Date("2026-09-20T12:00:00Z");
    const store = createPortfolioStore({ storage: createMemoryJsonStorage(), now: () => now });
    store.getState().addAsset(stockAsset);
    store.getState().addTrade({
      assetId: stockAsset.id, date: "2026-09-10", id: "imported", pricePerUnit: 100, quantity: 2, totalValue: 200, type: "buy",
      importProvenance: { fees: 10, importBatchId: "batch", originalRowNumber: 1, sourceFormat: "zerodha-tradebook",
        sourceVersion: "1", taxes: 5 },
    });

    const { result } = await renderHook(() => useDashboard({ now, store }));

    expect(result.current.monthlyMetrics.investment).toBe(215);
  });
});
