import { act, fireEvent, render } from "@testing-library/react-native";
import { Linking } from "react-native";
import { createPortfolioStore } from "@/src/store";
import { createMemoryJsonStorage } from "@/src/services/storage";
import { HoldingDurationScreen } from "../HoldingDurationScreen";
const now = new Date(2026, 8, 8);
function fixture() {
  const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
  store
    .getState()
    .addAsset({
      id: "a",
      name: "Example stock",
      ticker: "EX.NS",
      symbol: "EX",
      currency: "INR",
      assetClass: "stock",
      instrumentType: "stock",
      exchange: "NSE",
    });
  store
    .getState()
    .addOpeningPosition({
      id: "o",
      assetId: "a",
      date: "2025-01-01",
      quantity: 1,
      averageCostPrice: 100,
    });
  return store;
}
describe("Holding duration screen (#972)", () => {
  it("recomputes corrected dates and deleted records without stale results", async () => {
    const store = fixture();
    const screen = await render(
      <HoldingDurationScreen store={store} now={now} onClose={jest.fn()} />,
    );
    expect(screen.getByText("All long-term")).toBeTruthy();
    expect(screen.getByTestId("duration-summary")).toHaveTextContent(/1 of 1 holding fully long-term/u);
    await act(() =>
      store.setState({
        openingPositions: [
          { ...store.getState().openingPositions[0], date: "2026-08-01" },
        ],
      }),
    );
    expect(screen.getByText("All short-term")).toBeTruthy();
    expect(screen.getByText(/^All long-term on 02 Aug 2027$/u)).toBeTruthy();
    await act(() => store.setState({ openingPositions: [] }));
    expect(screen.getByText("No holdings with a holding period")).toBeTruthy();
    expect(screen.queryByText("Example stock")).toBeNull();
  });
  it("splits several purchases and a sale into long-term and short-term units", async () => {
    const store = fixture();
    const state = store.getState();
    state.addTrade({ id: "b1", assetId: "a", type: "buy", date: "2026-03-12", quantity: 30, pricePerUnit: 100, totalValue: 3000 });
    state.addTrade({ id: "b2", assetId: "a", type: "buy", date: "2026-08-01", quantity: 8, pricePerUnit: 100, totalValue: 800 });
    state.addTrade({ id: "s1", assetId: "a", type: "sell", date: "2026-08-20", quantity: 5, pricePerUnit: 120, totalValue: 600 });
    const screen = await render(
      <HoldingDurationScreen store={store} now={now} onClose={jest.fn()} />,
    );
    // The 1 opening unit and 4 of March's are sold first: 26 + 8 short-term remain.
    expect(screen.getByText("All short-term")).toBeTruthy();
    expect(screen.getByText(/^26 units turn long-term on 13 Mar 2027$/u)).toBeTruthy();
    expect(screen.getByText(/34 held · Listed equity \(suggested\) · long-term after 12 months/u)).toBeTruthy();
  });
  it("masks names and dates, suppresses Minimal analysis and has a safe exit", async () => {
    const store = fixture();
    const onClose = jest.fn();
    const screen = await render(
      <HoldingDurationScreen store={store} now={now} onClose={onClose} />,
    );
    await fireEvent.press(screen.getByTestId("duration-mask"));
    expect(screen.queryByText("Example stock")).toBeNull();
    expect(screen.queryByText("All long-term")).toBeNull();
    await act(() => store.getState().updatePreferences({ displayMode: "minimal" }));
    expect(screen.getByText("Optional analysis is paused")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("duration-back"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it("covers ETFs with their suggested category instead of refusing them", async () => {
    const store = fixture();
    store.setState({
      assets: [
        {
          ...store.getState().assets[0],
          assetClass: "etf",
          instrumentType: "etf",
        },
      ],
    });
    const screen = await render(
      <HoldingDurationScreen store={store} now={now} onClose={jest.fn()} />,
    );
    expect(screen.getByText("All long-term")).toBeTruthy();
    expect(screen.getByText(/Equity-oriented fund \(suggested\)/u)).toBeTruthy();
    expect(screen.queryByText(/Comparison unavailable/u)).toBeNull();
  });
  it("handles unavailable external guidance without crashing", async () => {
    const open = jest
      .spyOn(Linking, "openURL")
      .mockRejectedValue(new Error("No browser"));
    const screen = await render(
      <HoldingDurationScreen store={fixture()} now={now} onClose={jest.fn()} />,
    );
    await act(async () =>
      await fireEvent.press(screen.getByText("Read official guidance")),
    );
    expect(screen.getByText(/Could not open the guidance/)).toBeTruthy();
    open.mockRestore();
  });
});
