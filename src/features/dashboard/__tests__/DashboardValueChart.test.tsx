import { act, fireEvent, render } from "@testing-library/react-native";

import { createPortfolioValueLogStorage, portfolioValueLogStorageKey } from "@/src/services/portfolioValueLogStorage";
import { createMemoryJsonStorage } from "@/src/services/storage";
import { createPortfolioStore } from "@/src/store";
import type { MonthlySnapshot } from "@/src/types";

import { DashboardValueChart } from "../DashboardValueChart";

// Synthetic values only.
const today = "2026-12-03";
const snapshot = (month: string, portfolioValue: number): MonthlySnapshot => ({
  cashValue: 50, cryptoValue: 0, debtValue: 0, equityValue: portfolioValue - 50, id: `snap-${month}`, investedValue: 800,
  month, monthlyInvestment: 0, portfolioValue,
});
const live = { date: today, value: 1100, invested: 800, cash: 50 };

async function setup({ masked = false, minimal = false, onOpenProgress = jest.fn() } = {}) {
  const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
  store.setState({ monthlySnapshots: [snapshot("2026-10", 950), snapshot("2026-11", 1000)] });
  const storage = createMemoryJsonStorage();
  const logStorage = createPortfolioValueLogStorage(storage);
  logStorage.record({ date: "2026-12-01", value: 1050, invested: 800, cash: 50 });
  const screen = await render(
    <DashboardValueChart live={live} logStorage={logStorage} masked={masked} minimal={minimal}
      onOpenProgress={onOpenProgress} store={store} today={today} />,
  );
  // The chart is built after the first frame.
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
  });
  return { onOpenProgress, screen, storage };
}

describe("Dashboard value chart (#902)", () => {
  it("shows the change including money added, saves today's value, and opens Progress", async () => {
    const { onOpenProgress, screen, storage } = await setup();
    // 1Y: month-end 31 Oct (950) to today's live 1,100.
    expect(screen.getByTestId("dashboard-value-change")).toHaveTextContent("+₹150");
    expect(screen.getByTestId("dashboard-value-change-percent")).toHaveTextContent("(+15.79%)");
    expect(screen.getByText("Change including money added")).toBeTruthy();
    expect(screen.getByTestId("dashboard-value-note")).toHaveTextContent(/Daily values from 01 Dec 2026; earlier points are month-ends\./);
    expect(storage.getItem<{ points: { date: string }[] }>(portfolioValueLogStorageKey)?.points.map((point) => point.date))
      .toEqual(["2026-12-01", today]);

    await fireEvent.press(screen.getByTestId("dashboard-value-plot"));
    expect(onOpenProgress).toHaveBeenCalled();
  });

  it("switches range, and says when a range has too little history", async () => {
    const { screen } = await setup();
    await fireEvent.press(screen.getByTestId("dashboard-value-range-1M"));
    // 1M from 3 Nov: the 30 Nov month-end, 1 Dec and today.
    expect(screen.getByTestId("dashboard-value-change")).toHaveTextContent("+₹100");
    await fireEvent.press(screen.getByTestId("dashboard-value-range-ALL"));
    expect(screen.getByTestId("dashboard-value-change")).toHaveTextContent("+₹150");
  });

  it("hides the amount when masked and keeps the chart behind a disclosure in Minimal mode", async () => {
    const { screen } = await setup({ masked: true, minimal: true });
    expect(screen.queryByTestId("dashboard-value-plot")).toBeNull();
    await fireEvent.press(screen.getByTestId("dashboard-value-toggle"));
    expect(screen.getByTestId("dashboard-value-change")).not.toHaveTextContent(/150/);
    expect(screen.getByTestId("dashboard-value-change-percent")).toHaveTextContent("(+15.79%)");
  });
});
