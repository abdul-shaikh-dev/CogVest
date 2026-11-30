import { fireEvent, render } from "@testing-library/react-native";

import { buildUnrealisedGains } from "@/src/domain/capitalGains";
import { createMemoryJsonStorage } from "@/src/services/storage";
import { createPortfolioStore } from "@/src/store";
import type { Asset, Holding, Quote, Trade } from "@/src/types";

import { CapitalGainsScreen } from "../CapitalGainsScreen";
import {
  unrealisedFixItems, unrealisedHoldingRows, unrealisedLotSummary, unrealisedLotTitle, unrealisedPrices,
} from "../unrealisedView";

// Synthetic holdings only.
const stock: Asset = { id: "syn", name: "Synthetic Industries", symbol: "SYN", ticker: "SYN.NS", currency: "INR",
  assetClass: "stock", exchange: "NSE", instrumentType: "stock", sectorType: "industrial" };
const fresh: Asset = { ...stock, id: "new", name: "New Synthetic", symbol: "NEW", ticker: "NEW.NS", taxCategory: "listedEquity" };
const trades: Trade[] = [
  { id: "b1", assetId: "syn", type: "buy", date: "2024-05-02", quantity: 10, pricePerUnit: 100, totalValue: 1000 },
  { id: "b2", assetId: "new", type: "buy", date: "2026-06-02", quantity: 4, pricePerUnit: 50, totalValue: 200 },
] as Trade[];
const quote = (assetId: string, price: number): Quote => ({
  assetId, asOf: "2026-11-30T09:00:00.000Z", currency: "INR", price, source: "yahoo",
});

describe("unrealised gains view (#925)", () => {
  const report = buildUnrealisedGains({ assets: [stock, fresh], trades, openingPositions: [], asOf: "2026-11-30", prices: { syn: 200 } });

  it("takes INR prices from holdings and skips pending or foreign ones", () => {
    const holding = (asset: Asset, currentPrice: number | null, valuation: Holding["valuation"]) => ({ asset, currentPrice, valuation }) as Holding;
    expect(unrealisedPrices([
      holding(stock, 200, { asOf: null, currency: "INR", price: 200, source: "yahoo", status: "fetched" }),
      holding(fresh, null, { status: "pending" }),
      holding({ ...stock, id: "us", currency: "USD" }, 10, { asOf: null, currency: "USD", price: 10, source: "yahoo", status: "fetched" }),
    ])).toEqual({ syn: 200 });
  });

  it("lists holdings by value, with the date a short-term lot turns long-term", () => {
    const rows = unrealisedHoldingRows(report, [stock, fresh]);
    expect(rows.map((row) => [row.title, row.value, row.gain])).toEqual([["Synthetic Industries", 2000, 1000], ["New Synthetic", 0, 0]]);
    expect(unrealisedLotSummary(rows[0].lots[0])).toMatch(/^Long-term · held \d+ days$/);
    expect([rows[0].longGain, rows[0].shortGain, rows[0].nextLongTermOn]).toEqual([1000, null, null]);
    expect(unrealisedLotTitle(rows[0].lots[0])).toBe("02 May 2024 · 10 units");
    expect(unrealisedLotSummary(rows[1].lots[0])).toBe("Needs a current price");
    const short = buildUnrealisedGains({ assets: [fresh], trades, openingPositions: [], asOf: "2026-11-30", prices: { new: 60 } });
    expect(unrealisedLotSummary(short.holdings[0].lots[0])).toBe("Short-term · long-term from 03 Jun 2027");
  });

  it("says what to check: a missing price and a suggested category", () => {
    expect(unrealisedFixItems(report, [stock, fresh]).map((item) => item.key)).toEqual(["new:needsPrice", "suggested"]);
  });
});

describe("CapitalGainsScreen unrealised (#925)", () => {
  function setup(masked = false) {
    const store = createPortfolioStore({ now: () => new Date("2026-11-30T10:00:00"), storage: createMemoryJsonStorage() });
    store.setState({ assets: [stock, fresh], trades, quoteCache: { syn: quote("syn", 200), new: quote("new", 40) } });
    store.getState().updatePreferences({ maskWealthValues: masked });
    return store;
  }

  it("switches to gains on what is still held, with the exemption left this year", async () => {
    const screen = await render(<CapitalGainsScreen fetchHistoricalPrice={jest.fn()} now={new Date("2026-11-30T10:00:00")}
      onClose={jest.fn()} store={setup()} />);
    expect(screen.queryByTestId("unrealised-totals")).toBeNull();
    await fireEvent.press(screen.getByTestId("capital-gains-mode-unrealised"));
    expect(screen.queryByTestId("capital-gains-year")).toBeNull();
    expect(screen.getByTestId("unrealised-as-of")).toHaveTextContent(/If sold on 30 Nov 2026/);
    expect(screen.getByTestId("unrealised-totals-value")).toHaveTextContent("+₹960.00");
    expect(screen.getByTestId("unrealised-listedEquity-long-net")).toHaveTextContent("+₹1,000.00");
    expect(screen.getByTestId("unrealised-listedEquity-short-net")).toHaveTextContent("-₹40.00");
    expect(screen.getByTestId("unrealised-exemption-left")).toHaveTextContent("₹1,25,000.00");
    await fireEvent.press(screen.getByTestId("unrealised-holdings-toggle"));
    expect(screen.getByTestId("unrealised-holding-new-gain")).toHaveTextContent("-₹40.00");
    expect(screen.getByTestId("unrealised-holding-syn-gain")).toHaveTextContent("+₹1,000.00");
    // Lots stay folded until a holding is opened, one line each (#929).
    expect(screen.queryByTestId("unrealised-holding-new-lots")).toBeNull();
    await fireEvent.press(screen.getByTestId("unrealised-holding-new-toggle"));
    expect(screen.getByTestId("unrealised-holding-new-lots")).toHaveTextContent(/02 Jun 2026 · 4 units/);
    expect(screen.getByTestId("unrealised-holding-new-lots")).toHaveTextContent(/Next lot turns long-term on 03 Jun 2027/);
    await fireEvent.press(screen.getByTestId("capital-gains-mode-realised"));
    expect(screen.getByTestId("capital-gains-year")).toBeTruthy();
  });

  it("hides amounts when masked", async () => {
    const screen = await render(<CapitalGainsScreen fetchHistoricalPrice={jest.fn()} now={new Date("2026-11-30T10:00:00")}
      onClose={jest.fn()} store={setup(true)} />);
    await fireEvent.press(screen.getByTestId("capital-gains-mode-unrealised"));
    expect(screen.getByTestId("unrealised-listedEquity-long-net")).toHaveTextContent("₹••••");
    expect(screen.queryByText(/1,000/)).toBeNull();
  });
});

describe("confirming suggested categories from To check (#932)", () => {
  function setup() {
    const store = createPortfolioStore({ now: () => new Date("2026-11-30T10:00:00"), storage: createMemoryJsonStorage() });
    store.setState({ assets: [stock, fresh], trades, quoteCache: { syn: quote("syn", 200), new: quote("new", 40) } });
    return store;
  }
  const categoryOf = (store: ReturnType<typeof setup>, id: string) => store.getState().assets.find((asset) => asset.id === id)?.taxCategory;
  async function open(store: ReturnType<typeof setup>) {
    const screen = await render(<CapitalGainsScreen fetchHistoricalPrice={jest.fn()} now={new Date("2026-11-30T10:00:00")}
      onClose={jest.fn()} store={store} />);
    await fireEvent.press(screen.getByTestId("capital-gains-mode-unrealised"));
    return screen;
  }

  it("confirms every suggestion in one tap, and undoes it", async () => {
    const store = setup();
    const screen = await open(store);
    expect(screen.getByTestId("capital-gains-fix-suggested")).toHaveTextContent(/Category suggested for 1 holding/);

    await fireEvent.press(screen.getByTestId("capital-gains-confirm-all"));
    expect(categoryOf(store, "syn")).toBe("listedEquity");
    expect(screen.getByTestId("capital-gains-categories-saved")).toHaveTextContent(/Confirmed 1 category\./);
    expect(screen.queryByTestId("capital-gains-fix-suggested")).toBeNull();

    await fireEvent.press(screen.getByTestId("capital-gains-categories-undo"));
    expect(categoryOf(store, "syn")).toBeUndefined();
    expect(screen.getByTestId("capital-gains-fix-suggested")).toBeTruthy();
    expect(screen.queryByTestId("capital-gains-categories-saved")).toBeNull();
  });

  it("changes one holding's category from a picker, and the totals follow", async () => {
    const store = setup();
    const screen = await open(store);
    await fireEvent.press(screen.getByTestId("capital-gains-fix-suggested-toggle"));
    expect(screen.getByTestId("capital-gains-fix-syn:suggested")).toHaveTextContent(/Suggested: Listed equity/);

    await fireEvent.press(screen.getByTestId("capital-gains-change-syn"));
    await fireEvent.press(screen.getByTestId("capital-gains-category-equityFund"));
    expect(categoryOf(store, "syn")).toBe("equityFund");
    expect(screen.getByTestId("capital-gains-categories-saved")).toHaveTextContent(/^Set Synthetic Industries to Equity-oriented fund\.Undo$/);
    expect(screen.getByTestId("unrealised-equityFund-long-net")).toHaveTextContent("+₹1,000.00");
  });
});
