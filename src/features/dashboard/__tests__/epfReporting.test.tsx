import { act, fireEvent, render, renderHook, within } from "@testing-library/react-native";
import { DashboardScreen } from "../DashboardScreen";
import { useDashboard } from "../useDashboard";
import { createEpfReportingFixture, epfReportingDate } from "@/src/testing/epfReportingFixture";
import { createPortfolioValueLogStorage, portfolioValueLogStorageKey } from "@/src/services/portfolioValueLogStorage";
import { createMemoryJsonStorage } from "@/src/services/storage";

test("EPF + PPF + Debt is 200000 once, with unknown capital and no snapshot mutation", async () => {
  const store = createEpfReportingFixture();
  const before = store.getState().captureBackup().payload;
  const { result } = await renderHook(() => useDashboard({ store, now: epfReportingDate }));
  expect(result.current.totalValue).toBe(200000);
  expect(result.current.allocation.find(item => item.assetClass === "debt")).toMatchObject({ value: 200000, percentage: 100 });
  expect(result.current.investedCapitalComplete).toBe(false);
  expect(result.current.rollupTotals.pnl).toBeNull();
  expect(store.getState().captureBackup().payload).toEqual(before);
  await act(() => store.getState().applyEpfCommand({ commandId: "delete", reason: "Remove test account",
    change: { type: "accountRemove", id: "epf" } }, store.getState().getBackupRevision()));
  expect(result.current.totalValue).toBe(60000);
  expect(result.current.investedCapitalComplete).toBe(true);
});

test("a linked legacy EPF holding is replaced by its account without deleting the holding", async () => {
  const store = createEpfReportingFixture();
  store.getState().addAsset({ id: "legacy-epf", name: "Old EPF", symbol: "EPF", ticker: "EPF",
    assetClass: "debt", currency: "INR", instrumentType: "other" });
  store.getState().addOpeningPosition({ id: "legacy-opening", assetId: "legacy-epf", date: "2025-06-01",
    quantity: 1, averageCostPrice: 130000, currentPrice: 140000 });
  const total = async (now: Date) => (await renderHook(() => useDashboard({ store, now }))).result.current.totalValue;
  expect(await total(epfReportingDate)).toBe(340000);
  const account = store.getState().epf.accounts[0];
  await act(() => store.getState().applyEpfCommand({ commandId: "link", reason: "Link old EPF holding",
    change: { type: "accountPut", account: { ...account, legacyAssetId: "legacy-epf" } } }, store.getState().getBackupRevision()));
  expect(await total(epfReportingDate)).toBe(200000);
  expect(store.getState().assets.some((asset) => asset.id === "legacy-epf")).toBe(true);
});

test.each(["standard", "minimal"] as const)("shows EPF evidence, unknown basis and masking in %s mode", async displayMode => {
  const store = createEpfReportingFixture();
  store.getState().updatePreferences({ displayMode });
  const screen = await render(<DashboardScreen store={store} now={epfReportingDate} />);
  expect(within(screen.getByTestId("dashboard-allocation-debt")).getByLabelText("₹2,00,000.00")).toBeTruthy();
  expect(screen.getByTestId("dashboard-epf-value").props.accessibilityLabel).toBe("₹1,40,000.00");
  expect(screen.getByText("EPF · as of 01 Jan 2026 · later activity unconfirmed")).toBeTruthy();
  if (displayMode === "minimal") await fireEvent.press(screen.getByTestId("dashboard-performance-toggle"));
  // The pair says invested is unknown and the P&L unavailable (#875).
  expect(within(screen.getByTestId("dashboard-invested-context")).getByText("Invested")).toBeTruthy();
  expect(screen.getByTestId("dashboard-invested")).toHaveTextContent("Unknown");
  expect(within(screen.getByTestId("dashboard-top-metrics")).getByText("Portfolio P&L")).toBeTruthy();
  // The P&L, and the portfolio return with no snapshot to start from; its reason is one tap away (#782).
  expect(screen.getAllByText("Unavailable")).toHaveLength(2);
  await fireEvent.press(screen.getByTestId("dashboard-xirr-toggle"));
  expect(within(screen.getByTestId("dashboard-xirr-details")).getByText("Save a month-end snapshot in Progress, or set a start date, to measure the return.")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("dashboard-mask-toggle"));
  expect(screen.getByTestId("dashboard-epf-value").props.accessibilityLabel).toBe("Amount hidden");
});

test("the EPF card opens the accounts and describes Progress scope accurately", async () => {
  const store = createEpfReportingFixture();
  const onOpenEpf = jest.fn();
  const screen = await render(<DashboardScreen store={store} now={epfReportingDate} onOpenEpf={onOpenEpf} />);
  expect(screen.getByText("Included in Debt. Progress shows EPF month-end values separately.")).toBeTruthy();
  await fireEvent.press(screen.getByTestId("dashboard-open-epf"));
  expect(onOpenEpf).toHaveBeenCalledTimes(1);
  await screen.unmount();
  expect((await render(<DashboardScreen store={store} now={epfReportingDate} />)).queryByTestId("dashboard-open-epf")).toBeNull();
});

test("the value chart saves Progress's scope, without EPF, and says so (#902)", async () => {
  const store = createEpfReportingFixture();
  const storage = createMemoryJsonStorage();
  const valueLogStorage = createPortfolioValueLogStorage(storage);
  // An earlier saved day, so the chart has two points to draw.
  valueLogStorage.record({ date: "2025-12-31", value: 55000, invested: 50000, cash: 0 });
  const screen = await render(<DashboardScreen store={store} now={epfReportingDate} valueLogStorage={valueLogStorage} />);
  await act(async () => {
    await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
  });
  // The Dashboard total is 2,00,000 with EPF's 1,40,000; the chart joins month-ends, which leave EPF out.
  const saved = storage.getItem<{ points: { date: string; value: number }[] }>(portfolioValueLogStorageKey)?.points.at(-1);
  expect(saved?.value).toBe(60000);
  expect(screen.getByTestId("dashboard-value-note")).toHaveTextContent(/Leaves out EPF, as Progress does\.$/);
});
