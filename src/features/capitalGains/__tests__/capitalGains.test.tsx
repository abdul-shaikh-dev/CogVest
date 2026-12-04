import { fireEvent, render, waitFor } from "@testing-library/react-native";

import { buildCapitalGainsReport, capitalGainsCsv, capitalGainsCsvFileName } from "@/src/domain/capitalGains";
import { createMemoryJsonStorage } from "@/src/services/storage";
import { createPortfolioStore } from "@/src/store";
import type { Asset, HistoricalQuote, Trade } from "@/src/types";

import { CapitalGainsScreen } from "../CapitalGainsScreen";
import { assetsNeedingJan2018Value, capitalGainsYears, confirmAllChanges, fixItems, jan2018Prices, suggestionBreakdown } from "../capitalGainsView";

// Synthetic holdings only.
const stock: Asset = { id: "syn", name: "Synthetic Industries", symbol: "SYN", ticker: "SYN.NS", currency: "INR",
  assetClass: "stock", exchange: "NSE", instrumentType: "stock", sectorType: "industrial" };
const old: Asset = { ...stock, id: "old", name: "=Old Synthetic, Ltd", symbol: "OLD", ticker: "OLD.NS", taxCategory: "listedEquity" };
const gold: Asset = { id: "gold", name: "Synthetic Gold ETF", symbol: "SGOLD", ticker: "SGOLD.NS", currency: "INR",
  assetClass: "etf", exchange: "NSE", instrumentType: "etf", sectorType: "commodities" };
const trades: Trade[] = [
  { id: "b1", assetId: "syn", type: "buy", date: "2024-05-02", quantity: 10, pricePerUnit: 100, totalValue: 1000 },
  { id: "s1", assetId: "syn", type: "sell", date: "2025-06-02", quantity: 10, pricePerUnit: 150, totalValue: 1500 },
  { id: "b2", assetId: "old", type: "buy", date: "2016-05-02", quantity: 10, pricePerUnit: 100, totalValue: 1000 },
  { id: "s2", assetId: "old", type: "sell", date: "2025-07-02", quantity: 10, pricePerUnit: 300, totalValue: 3000 },
  { id: "b3", assetId: "gold", type: "buy", date: "2024-01-02", quantity: 5, pricePerUnit: 50, totalValue: 250 },
  { id: "s3", assetId: "gold", type: "sell", date: "2025-08-02", quantity: 5, pricePerUnit: 60, totalValue: 300 },
] as Trade[];
const jan2018 = (assetId: string, price: number, basis: HistoricalQuote["basis"] = "historical-close"): HistoricalQuote => ({
  assetId, asOfMonth: "2018-01", basis, currency: "INR", fetchedAt: "2026-11-30T00:00:00.000Z", price, source: "yahoo",
});

function ready(prices: Record<string, number> = {}) {
  const report = buildCapitalGainsReport({ assets: [stock, old, gold], trades, openingPositions: [], financialYearStart: 2025,
    jan2018Prices: prices, through: "2026-11-30" });
  if (report.status !== "ready") throw new Error("unsupported");
  return report;
}

describe("capital gains view (#900)", () => {
  it("lists years from FY 2024-25 to the current one, newest first", () => {
    expect(capitalGainsYears("2026-11-30")).toEqual([2026, 2025, 2024]);
    expect(capitalGainsYears("2025-03-31")).toEqual([2024]);
  });

  it("uses only usable cached 31 Jan 2018 closes", () => {
    expect(jan2018Prices([stock, old, gold], {
      "old:2018-01": jan2018("old", 150),
      "syn:2018-01": jan2018("syn", 90, "latest-local-fallback"),
      "gold:2017-12": { ...jan2018("gold", 40), asOfMonth: "2017-12" },
    })).toEqual({ old: 150 });
  });

  it("names what to fix: the 2018 value and a suggested category", () => {
    const report = ready();
    expect(assetsNeedingJan2018Value(report)).toEqual(["old"]);
    const items = fixItems(report, [stock, old, gold]);
    // What keeps a sale out of the totals comes first; suggestions fold into one entry (#929).
    expect(items.map((item) => item.key)).toEqual(["old:jan2018", "suggested"]);
    expect(items[1].title).toBe("Categories suggested for 2 holdings");
    expect(items[1].children?.map((child) => [child.key, child.detail])).toEqual([
      ["syn:suggested", "Suggested: Listed equity"], ["gold:suggested", "Suggested: Gold and other non-equity fund"],
    ]);
    // Confirm all saves each suggestion as it stands (#932).
    expect(confirmAllChanges(items[1])).toEqual([
      { assetId: "syn", taxCategory: "listedEquity" }, { assetId: "gold", taxCategory: "otherFund" },
    ]);
    // What Confirm all would save, at a glance.
    expect(suggestionBreakdown(items[1])).toBe("1 Listed equity · 1 Gold and other non-equity fund");
  });

  it("writes one CSV row per lot, quoting text and guarding formulas, never masked", () => {
    const report = ready({ old: 150 });
    const csv = capitalGainsCsv(report, [stock, old, gold]);
    const lines = csv.trim().split("\r\n");
    expect(lines).toHaveLength(4);
    expect(lines[0]).toMatch(/^Financial year,Asset,Symbol,ISIN,Category/);
    expect(lines[1]).toBe("FY 2025-26,Synthetic Industries,SYN,,Listed equity,Suggested,2025-06-02,ok,buy,2024-05-02,10,1000.00,,1000.00,1500.00,500.00,396,long,12.5% above the yearly exemption,Counted");
    expect(lines[2]).toContain(`"'=Old Synthetic, Ltd",OLD,,Listed equity,Confirmed`);
    expect(lines[2]).toContain(",1500.00,1500.00,3000.00,1500.00,");
    expect(lines[3]).toContain(",50.00,578,long,12.5%,Counted");
    expect(capitalGainsCsvFileName(report)).toBe("cogvest-capital-gains-2025-26.csv");
  });
});

describe("CapitalGainsScreen (#900)", () => {
  function setup(masked = false) {
    const store = createPortfolioStore({ now: () => new Date("2026-11-30T10:00:00"), storage: createMemoryJsonStorage() });
    store.setState({ assets: [stock, old, gold], trades });
    store.getState().updatePreferences({ maskWealthValues: masked });
    return store;
  }

  it("fetches the missing 31 Jan 2018 close once, then counts the lot", async () => {
    const store = setup();
    const fetchHistoricalPrice = jest.fn(async () => ({ ok: true as const, quote: jan2018("old", 150) }));
    const screen = await render(<CapitalGainsScreen fetchHistoricalPrice={fetchHistoricalPrice} now={new Date("2026-11-30T10:00:00")}
      onClose={jest.fn()} store={store} />);
    expect(screen.getByTestId("capital-gains-year")).toHaveTextContent("Tax year 2026-27");
    await fireEvent.press(screen.getByTestId("capital-gains-year-earlier"));
    expect(screen.getByTestId("capital-gains-year")).toHaveTextContent("FY 2025-26");
    await waitFor(() => expect(screen.getByTestId("listedEquity-long-net")).toHaveTextContent("+₹2,000.00"));
    expect(fetchHistoricalPrice).toHaveBeenCalledTimes(1);
    expect(fetchHistoricalPrice).toHaveBeenCalledWith({ asset: expect.objectContaining({ id: "old" }), targetMonth: "2018-01" });
    expect(screen.getByTestId("capital-gains-equity-above")).toHaveTextContent("₹0.00");
    expect(screen.queryByTestId("capital-gains-fix-old:jan2018")).toBeNull();
    expect(screen.getByTestId("otherFund-long-net")).toHaveTextContent("+₹50.00");
    await fireEvent.press(screen.getByTestId("capital-gains-about"));
    expect(screen.getByTestId("capital-gains-disclaimer")).toHaveTextContent(/Not tax advice/);
  });

  it("says when a year has no sales, and why earlier years aren't covered (#922)", async () => {
    const store = setup();
    store.setState({ trades: [] });
    const screen = await render(<CapitalGainsScreen fetchHistoricalPrice={jest.fn()} now={new Date("2026-11-30T10:00:00")}
      onClose={jest.fn()} store={store} />);
    expect(screen.getByTestId("capital-gains-no-totals")).toHaveTextContent(/No sales in Tax year 2026-27/);
    expect(screen.queryByTestId("capital-gains-export")).toBeNull();
    expect(screen.queryByTestId("capital-gains-equity-exemption")).toBeNull();
    expect(screen.queryByTestId("capital-gains-first-year")).toBeNull();
    await fireEvent.press(screen.getByTestId("capital-gains-year-earlier"));
    await fireEvent.press(screen.getByTestId("capital-gains-year-earlier"));
    expect(screen.getByTestId("capital-gains-year")).toHaveTextContent("FY 2024-25");
    expect(screen.getByTestId("capital-gains-first-year")).toHaveTextContent(/Reports start at FY 2024-25/);
  });

  it("leaves the lot out when the close can't be fetched", async () => {
    const store = setup();
    const fetchHistoricalPrice = jest.fn(async () => ({ ok: false as const, error: "offline" }));
    const screen = await render(<CapitalGainsScreen fetchHistoricalPrice={fetchHistoricalPrice} now={new Date("2026-11-30T10:00:00")}
      onClose={jest.fn()} store={store} />);
    await fireEvent.press(screen.getByTestId("capital-gains-year-earlier"));
    await waitFor(() => expect(screen.queryByTestId("capital-gains-fetching")).toBeNull());
    expect(screen.getByTestId("listedEquity-long-net")).toHaveTextContent("+₹500.00");
    expect(screen.getByTestId("capital-gains-fix-old:jan2018")).toBeTruthy();
  });

  it("hides amounts when masked, and exports the unmasked CSV only after confirming", async () => {
    const store = setup(true);
    store.getState().upsertHistoricalQuote(jan2018("old", 150));
    const saveCsv = jest.fn(async (fileName: string) => fileName);
    const screen = await render(<CapitalGainsScreen fetchHistoricalPrice={jest.fn()} now={new Date("2026-11-30T10:00:00")}
      onClose={jest.fn()} saveCsv={saveCsv} store={store} />);
    await fireEvent.press(screen.getByTestId("capital-gains-year-earlier"));
    expect(screen.getByTestId("listedEquity-long-net")).toHaveTextContent("₹••••");
    expect(screen.queryByText(/2,000/)).toBeNull();
    await fireEvent.press(screen.getByTestId("capital-gains-export"));
    expect(saveCsv).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId("capital-gains-export-confirm"));
    await waitFor(() => expect(screen.getByTestId("capital-gains-export-status")).toHaveTextContent("Saved cogvest-capital-gains-2025-26.csv."));
    expect(saveCsv).toHaveBeenCalledWith("cogvest-capital-gains-2025-26.csv", expect.stringContaining(",3000.00,1500.00,"));
  });

  it("estimates tax, and adds slab-rate gains once a slab rate is chosen (#926)", async () => {
    const store = setup();
    const debt: Asset = { id: "debt", name: "Synthetic Short Duration", symbol: "SDEBT", ticker: "SDEBT", currency: "INR",
      assetClass: "debt", instrumentType: "mutualFund" };
    store.setState({ assets: [stock, debt], trades: [
      trades[0], trades[1],
      { id: "b9", assetId: "debt", type: "buy", date: "2024-05-02", quantity: 100, pricePerUnit: 10, totalValue: 1000 },
      { id: "s9", assetId: "debt", type: "sell", date: "2025-10-01", quantity: 100, pricePerUnit: 12, totalValue: 1200 },
    ] as Trade[] });
    const screen = await render(<CapitalGainsScreen fetchHistoricalPrice={jest.fn()} now={new Date("2026-11-30T10:00:00")}
      onClose={jest.fn()} store={store} />);
    await fireEvent.press(screen.getByTestId("capital-gains-year-earlier"));
    expect(screen.getByTestId("capital-gains-hero-value")).toHaveTextContent("+₹700.00");
    // 500 long-term equity is inside the exemption; the 200 debt gain waits for a slab rate.
    expect(screen.getByTestId("capital-gains-tax-total")).toHaveTextContent("₹0.00");
    expect(screen.getByText("Estimated tax, so far")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("capital-gains-slab-row"));
    expect(screen.getByText("Income above ₹24L")).toBeTruthy();
    await fireEvent.press(screen.getByTestId("capital-gains-slab-30"));
    expect(store.getState().preferences.capitalGainsSlabRate).toBe(30);
    expect(screen.getByTestId("capital-gains-tax-total")).toHaveTextContent("₹60.00");
    expect(screen.getByText("Estimated tax")).toBeTruthy();
  });
});

describe("tax return export on the screen (#947)", () => {
  function setup() {
    const store = createPortfolioStore({ now: () => new Date("2026-11-30T10:00:00"), storage: createMemoryJsonStorage() });
    store.setState({ assets: [stock, old, gold], trades });
    store.getState().upsertHistoricalQuote(jan2018("old", 150));
    return store;
  }

  it("says what to fix while categories are only suggested, and saves nothing", async () => {
    const saveFiles = jest.fn();
    const screen = await render(<CapitalGainsScreen fetchHistoricalPrice={jest.fn()} now={new Date("2026-11-30T10:00:00")}
      onClose={jest.fn()} saveFiles={saveFiles} store={setup()} />);
    await fireEvent.press(screen.getByTestId("capital-gains-year-earlier"));
    await fireEvent.press(screen.getByTestId("itr-export"));

    expect(screen.getAllByTestId("itr-export-blocker").map((line) => line.props.children.join(""))).toEqual([
      "• Synthetic Industries: confirm its tax category",
      "• Synthetic Gold ETF: confirm its tax category",
    ]);
    expect(screen.queryByTestId("itr-export-confirm")).toBeNull();
    expect(saveFiles).not.toHaveBeenCalled();
  });

  it("saves the Schedule 112A file and the summary after confirming", async () => {
    const store = setup();
    store.setState({ assets: [{ ...stock, taxCategory: "listedEquity" }, old, { ...gold, taxCategory: "otherFund" }] });
    const saveFiles = jest.fn(async (files: readonly { name: string }[]) => files.map((file) => file.name));
    const screen = await render(<CapitalGainsScreen fetchHistoricalPrice={jest.fn()} now={new Date("2026-11-30T10:00:00")}
      onClose={jest.fn()} saveFiles={saveFiles} store={store} />);
    await fireEvent.press(screen.getByTestId("capital-gains-year-earlier"));
    await fireEvent.press(screen.getByTestId("itr-export"));
    expect(screen.getByTestId("itr-export-contents")).toHaveTextContent(/with 2 rows/);
    expect(screen.queryByTestId("itr-export-unpublished")).toBeNull();
    expect(saveFiles).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId("itr-export-confirm"));
    await waitFor(() => expect(screen.getByTestId("capital-gains-export-status")).toHaveTextContent(
      "Saved cogvest-schedule-112a-2025-26.csv and cogvest-capital-gains-summary-2025-26.csv.",
    ));
    const [[files]] = saveFiles.mock.calls as unknown as [[{ name: string; text: string }[]]];
    expect(files[0].text.split("\r\n").slice(1, 3)).toEqual([
      "BE,INNOTAVAILAB,Old Synthetic Ltd,10,300,3000,1500,1000,1500,150,1500,0,1500,1500",
      "AE,INNOTREQUIRD,CONSOLIDATED,,,1500,1000,1000,,,,0,1000,500",
    ]);
    expect(files[1].text).toContain("Not tax advice.");
  });

  it("marks tax year 2026-27, whose form isn't published", async () => {
    const store = setup();
    store.setState({
      assets: [{ ...stock, taxCategory: "listedEquity" }],
      trades: [
        { id: "b9", assetId: "syn", type: "buy", date: "2024-05-02", quantity: 2, pricePerUnit: 100, totalValue: 200 },
        { id: "s9", assetId: "syn", type: "sell", date: "2026-06-02", quantity: 2, pricePerUnit: 150, totalValue: 300 },
      ] as Trade[],
    });
    const screen = await render(<CapitalGainsScreen fetchHistoricalPrice={jest.fn()} now={new Date("2026-11-30T10:00:00")}
      onClose={jest.fn()} saveFiles={jest.fn()} store={store} />);
    await fireEvent.press(screen.getByTestId("itr-export"));
    expect(screen.getByTestId("itr-export-unpublished")).toHaveTextContent(/isn't published yet/);
  });
});
