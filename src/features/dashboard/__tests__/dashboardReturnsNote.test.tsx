import { fireEvent, render } from "@testing-library/react-native";

import { createMemoryJsonStorage } from "@/src/services/storage";
import { createPortfolioStore } from "@/src/store";

import { DashboardScreen } from "../DashboardScreen";

// Building a portfolio whose P&L and XIRR point different ways takes many
// dated records; the rule itself is unit-tested in dashboardViewModel.test.
// Here only the Dashboard's response to it is under test (#875).
jest.mock("../dashboardViewModel", () => ({
  ...jest.requireActual("../dashboardViewModel"),
  returnsPointDifferentWays: () => true,
}));

const now = new Date("2026-01-01T12:00:00");

function seed(displayMode: "standard" | "minimal" = "standard") {
  const store = createPortfolioStore({ now: () => now, storage: createMemoryJsonStorage() });
  store.getState().addAsset({ id: "stock", name: "Synthetic", symbol: "SYN", ticker: "SYN.NS", currency: "INR", assetClass: "stock", exchange: "NSE" });
  store.getState().addTrade({ id: "buy", assetId: "stock", type: "buy", date: "2025-01-01", quantity: 100, pricePerUnit: 100, totalValue: 10000 });
  store.getState().upsertQuote({ asOf: "2026-01-01T10:00:00.000Z", assetId: "stock", currency: "INR", price: 110, source: "yahoo" });
  store.getState().updatePreferences({ displayMode });
  return store;
}

describe("Dashboard returns note (#875, #904)", () => {
  it("says what P&L and XIRR each measure inside the XIRR breakdown", async () => {
    const screen = await render(<DashboardScreen now={now} store={seed()} />);
    expect(screen.queryByTestId("dashboard-returns-differ")).toBeNull();
    await fireEvent.press(screen.getByTestId("dashboard-xirr-toggle"));
    expect(screen.getByTestId("dashboard-returns-differ")).toHaveTextContent(
      "Why this differs from P&L: P&L compares today's value with what you paid. XIRR also counts Cash and when each amount moved.",
    );
  });

  it("stays behind the Minimal disclosure with the figures it explains", async () => {
    const screen = await render(<DashboardScreen now={now} store={seed("minimal")} />);
    expect(screen.queryByTestId("dashboard-returns-differ")).toBeNull();
    await fireEvent.press(screen.getByTestId("dashboard-performance-toggle"));
    await fireEvent.press(screen.getByTestId("dashboard-xirr-toggle"));
    expect(screen.getByTestId("dashboard-returns-differ")).toBeTruthy();
  });
});
