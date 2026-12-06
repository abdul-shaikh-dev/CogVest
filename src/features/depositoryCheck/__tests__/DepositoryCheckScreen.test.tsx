import { fireEvent, render, waitFor } from "@testing-library/react-native";

import { parseCdslStatement } from "@/src/domain/depositoryStatement/cdslCas";
import { DepositoryCheckScreen } from "@/src/features/depositoryCheck";
import { CasPdfExtractionError } from "@/src/services/import-export/casPdfExtraction";
import { createMemoryJsonStorage } from "@/src/services/storage";
import { createPortfolioStore } from "@/src/store";
import { cdslStatementFixtureText } from "@/src/testing/cdslStatementFixture";

// Synthetic holdings against the synthetic CDSL statement (#952).
const now = new Date("2026-11-30T12:00:00");

function setup() {
  const store = createPortfolioStore({ now: () => now, storage: createMemoryJsonStorage() });
  const state = store.getState();
  const add = (id: string, quantity: number, isin?: string, fund = false) => {
    state.addAsset({ id, name: `Synthetic ${id}`, symbol: id.toUpperCase(), ticker: fund ? id.toUpperCase() : `${id.toUpperCase()}.NS`,
      currency: "INR", assetClass: fund ? "etf" : "stock", ...(fund ? { instrumentType: "mutualFund" as const } : { exchange: "NSE" as const }),
      ...(isin ? { isin } : {}) });
    state.addTrade({ id: `${id}-buy`, assetId: id, type: "buy", date: "2025-04-02", quantity, pricePerUnit: 100, totalValue: quantity * 100 });
  };
  add("ind", 50, "INE000S01010");
  add("power", 1200, "INE000P02020");
  add("motors", 10);
  add("flexi", 1000.5, "INF000F01CD2", true);
  add("liquid", 10.25, "INF000L01EF3", true);
  add("us", 300, "INF000U01GH4", true);
  return store;
}

async function open(store = setup(), readStatement = jest.fn(async ({ password }: { password: string }) => {
  if (password !== "SYNTHETIC") throw new CasPdfExtractionError("incorrectPassword", "wrong");
  return parseCdslStatement(cdslStatementFixtureText);
})) {
  const onAddHolding = jest.fn();
  const onOpenHolding = jest.fn();
  const screen = await render(
    <DepositoryCheckScreen onAddHolding={onAddHolding} onBack={jest.fn()} onOpenHolding={onOpenHolding}
      pickFile={async () => ({ name: "statement.pdf", size: 1, uri: "file:///statement.pdf" })}
      readStatement={readStatement} store={store} />,
  );
  return { onAddHolding, onOpenHolding, readStatement, screen, store };
}

async function readWith(screen: Awaited<ReturnType<typeof render>>, password: string) {
  await fireEvent.press(screen.getByTestId("choose-depository-statement"));
  await waitFor(() => expect(screen.getByTestId("depository-statement-file")).toHaveTextContent("statement.pdf"));
  await fireEvent.changeText(screen.getByTestId("depository-statement-password"), password);
  await fireEvent.press(screen.getByTestId("read-depository-statement"));
}

describe("depository statement check screen (#952)", () => {
  it("reads the statement and sorts every holding, changing nothing", async () => {
    const { readStatement, screen, store } = await open();
    const before = JSON.stringify(store.getState().assets);
    await readWith(screen, "SYNTHETIC");

    await waitFor(() => expect(screen.getByTestId("depository-check-summary"))
      .toHaveTextContent(/^As on 30 Sept? 2026: 4 match · 1 different · 1 likely the same · 1 only on the statement$/u));
    expect(readStatement).toHaveBeenCalledWith({ password: "SYNTHETIC", source: { name: "statement.pdf", size: 1, uri: "file:///statement.pdf" } });
    expect(screen.getByTestId("depository-row-INE000P02020")).toHaveTextContent(/Statement 1,250 units · CogVest 1,200 units/u);
    expect(JSON.stringify(store.getState().assets)).toBe(before);
    // Nothing from the statement or the password reaches storage.
    expect(JSON.stringify(store.getState())).not.toContain("SYNTHETIC\"");
    expect(JSON.stringify(store.getState())).not.toContain("INF000N01AB1");
  });

  it("takes a statement chosen under Import a file on arrival, once (#960)", async () => {
    const pickFile = jest.fn(async () => ({ name: "shared.pdf", size: 1, uri: "content://shared" }));
    const screen = await render(
      <DepositoryCheckScreen autoChoose onAddHolding={jest.fn()} onBack={jest.fn()} onOpenHolding={jest.fn()}
        pickFile={pickFile} readStatement={jest.fn()} store={setup()} />,
    );
    await waitFor(() => expect(screen.getByTestId("depository-statement-file")).toHaveTextContent("shared.pdf"));
    await screen.rerender(
      <DepositoryCheckScreen autoChoose onAddHolding={jest.fn()} onBack={jest.fn()} onOpenHolding={jest.fn()}
        pickFile={pickFile} readStatement={jest.fn()} store={setup()} />,
    );
    expect(pickFile).toHaveBeenCalledTimes(1);
  });

  it("says when the password is wrong and keeps nothing", async () => {
    const { screen, store } = await open();
    await readWith(screen, "WRONG");

    await waitFor(() => expect(screen.getByTestId("depository-check-problem")).toHaveTextContent(/didn't open the statement/u));
    expect(screen.queryByTestId("depository-check-summary")).toBeNull();
    expect(JSON.stringify(store.getState())).not.toContain("WRONG");
  });

  it("explains a statement it can't read", async () => {
    const { screen } = await open(setup(), jest.fn(async (_input: { password: string }) => parseCdslStatement("CAMS statement")));
    await readWith(screen, "SYNTHETIC");
    await waitFor(() => expect(screen.getByTestId("depository-check-problem")).toHaveTextContent(/isn't a CDSL statement/u));
  });

  it("pairs a holding with no ISIN and the same units, and saves the ISIN only when asked (#970)", async () => {
    const { screen, store } = await open();
    await readWith(screen, "SYNTHETIC");
    await waitFor(() => screen.getByTestId("depository-check-likely-same"));

    // The statement's 10 units of SAMPLE MOTORS and CogVest's 10 units with no ISIN.
    expect(screen.getByTestId("depository-row-INE000M03030")).toHaveTextContent(/SAMPLE MOTORS LIMITED/u);
    expect(screen.getByTestId("depository-row-INE000M03030")).toHaveTextContent(/In CogVest as Synthetic motors/u);
    expect(screen.getByTestId("depository-row-INE000M03030")).toHaveTextContent(/10 units on both/u);
    expect(store.getState().assets.find((asset) => asset.id === "motors")?.isin).toBeUndefined();

    await fireEvent.press(screen.getByTestId("depository-save-isin-INE000M03030"));
    expect(store.getState().assets.find((asset) => asset.id === "motors")?.isin).toBe("INE000M03030");
    await waitFor(() => expect(screen.getByTestId("depository-check-summary"))
      .toHaveTextContent(/^As on 30 Sept? 2026: 5 match · 1 different · 1 only on the statement$/u));
  });

  it("links a statement line to a holding with no ISIN, and the check updates", async () => {
    const store = setup();
    // Units that don't agree: no pairing is suggested.
    store.setState({
      trades: store.getState().trades.map((trade) => trade.assetId === "motors" ? { ...trade, quantity: 8, totalValue: 800 } : trade),
    });
    const { screen } = await open(store);
    await readWith(screen, "SYNTHETIC");
    await waitFor(() => screen.getByTestId("depository-link-INE000M03030"));
    expect(screen.queryByTestId("depository-check-likely-same")).toBeNull();

    await fireEvent.press(screen.getByTestId("depository-link-INE000M03030"));
    // Only holdings without an ISIN are offered.
    expect(screen.queryByTestId("depository-link-to-ind")).toBeNull();
    await fireEvent.press(screen.getByTestId("depository-link-to-motors"));

    expect(store.getState().assets.find((asset) => asset.id === "motors")?.isin).toBe("INE000M03030");
    await waitFor(() => expect(screen.getByTestId("depository-check-summary"))
      .toHaveTextContent(/^As on 30 Sept? 2026: 4 match · 2 different · 1 only on the statement$/u));
  });

  it("opens Add Holding with the statement's name, units and ISIN", async () => {
    const { onAddHolding, onOpenHolding, screen } = await open();
    await readWith(screen, "SYNTHETIC");
    await waitFor(() => screen.getByTestId("depository-add-INF000N01AB1"));

    await fireEvent.press(screen.getByTestId("depository-add-INF000N01AB1"));
    expect(onAddHolding).toHaveBeenCalledWith({ isin: "INF000N01AB1", quantity: "300", query: "SAMPLE NIFTY INDEX ETF" });
    await fireEvent.press(screen.getByTestId("depository-row-INE000P02020"));
    expect(onOpenHolding).toHaveBeenCalledWith("power");
  });

  it("warns when the statement is older than every record", async () => {
    const store = setup();
    store.setState({ trades: store.getState().trades.map((trade) => ({ ...trade, date: "2026-10-15" })) });
    const { screen } = await open(store);
    await readWith(screen, "SYNTHETIC");
    await waitFor(() => expect(screen.getByTestId("depository-check-older")).toHaveTextContent(/older than your first record/u));
  });
});
