import { fireEvent, render } from "@testing-library/react-native";

import { FixedDepositScreen } from "@/src/features/fixedDeposits/FixedDepositScreen";
import { createMemoryJsonStorage } from "@/src/services/storage";
import { createPortfolioStore } from "@/src/store";

const now = new Date(2026, 10, 30, 10);

function storeWithCash(amount = 150000) {
  const store = createPortfolioStore({ now: () => now, storage: createMemoryJsonStorage() });
  store.getState().addCashEntry({ amount, date: "2025-01-01", id: "deposit", label: "Synthetic deposit", purpose: "capitalContribution", type: "addition" });
  return store;
}

async function pickDate(screen: Awaited<ReturnType<typeof render>>, testID: string, date: Date) {
  await fireEvent.press(screen.getByTestId(testID));
  await fireEvent(screen.getByTestId(`${testID}-picker`), "onChange", { nativeEvent: { timestamp: date.getTime() } });
}

async function choose(screen: Awaited<ReturnType<typeof render>>, prefix: string, value: string) {
  await fireEvent.press(screen.getByTestId(`${prefix}-picker`));
  await fireEvent.press(screen.getByTestId(`${prefix}-${value}`));
}

const existing = {
  id: "fd-1", nickname: "Synthetic FD", institution: "Synthetic Bank", principal: 100000, maturityAmount: 107100,
  startDate: "2025-01-02", maturityDate: "2026-01-02", fundedFromCash: true,
};

describe("FixedDepositScreen (#763)", () => {
  it("adds a deposit paid from Cash", async () => {
    const store = storeWithCash();
    const onSaved = jest.fn();
    const screen = await render(<FixedDepositScreen now={now} onBack={jest.fn()} onSaved={onSaved} store={store} />);
    await fireEvent.changeText(screen.getByTestId("fd-nickname-input"), "Synthetic FD");
    await fireEvent.changeText(screen.getByTestId("fd-institution-input"), "Synthetic Bank");
    await fireEvent.changeText(screen.getByTestId("fd-principal-input"), "100000");
    await fireEvent.changeText(screen.getByTestId("fd-maturity-amount-input"), "121000");
    await pickDate(screen, "fd-start-date", new Date(2026, 0, 2, 12));
    await pickDate(screen, "fd-maturity-date", new Date(2028, 0, 2, 12));
    await fireEvent.press(screen.getByTestId("save-fixed-deposit"));
    expect(store.getState().fixedDeposits).toEqual([expect.objectContaining({
      nickname: "Synthetic FD", principal: 100000, maturityAmount: 121000, startDate: "2026-01-02", maturityDate: "2028-01-02", fundedFromCash: true,
    })]);
    expect(store.getState().cashEntries.some((entry) => entry.linkedFixedDeposit?.leg === "open")).toBe(true);
    expect(onSaved).toHaveBeenCalledWith(store.getState().fixedDeposits[0].id);
  });

  it("shows field problems and keeps what was typed", async () => {
    const store = storeWithCash();
    const screen = await render(<FixedDepositScreen now={now} onBack={jest.fn()} onSaved={jest.fn()} store={store} />);
    await fireEvent.changeText(screen.getByTestId("fd-principal-input"), "100000");
    await fireEvent.press(screen.getByTestId("save-fixed-deposit"));
    expect(screen.getByTestId("fixed-deposit-save-error")).toHaveTextContent("Check the highlighted fields.");
    expect(screen.getByTestId("fd-nickname-input-error")).toBeTruthy();
    expect(screen.getByTestId("fd-principal-input")).toHaveProp("value", "100000");
    expect(store.getState().fixedDeposits).toEqual([]);
  });

  it("explains when paying from Cash would overdraw it", async () => {
    const store = storeWithCash(5000);
    const screen = await render(<FixedDepositScreen now={now} onBack={jest.fn()} onSaved={jest.fn()} store={store} />);
    await fireEvent.changeText(screen.getByTestId("fd-nickname-input"), "Synthetic FD");
    await fireEvent.changeText(screen.getByTestId("fd-institution-input"), "Synthetic Bank");
    await fireEvent.changeText(screen.getByTestId("fd-principal-input"), "100000");
    await fireEvent.changeText(screen.getByTestId("fd-maturity-amount-input"), "107100");
    await pickDate(screen, "fd-start-date", new Date(2026, 0, 2, 12));
    await pickDate(screen, "fd-maturity-date", new Date(2027, 0, 2, 12));
    await fireEvent.press(screen.getByTestId("save-fixed-deposit"));
    expect(screen.getByTestId("fixed-deposit-save-error")).toHaveTextContent(/Cash would go below zero on 02 Jan 2026/u);
    expect(store.getState().fixedDeposits).toEqual([]);
  });

  it("asks to record the payout of a matured deposit, prefilled from the receipt", async () => {
    const store = storeWithCash();
    store.getState().saveFixedDeposit(existing);
    const screen = await render(<FixedDepositScreen depositId="fd-1" now={now} onBack={jest.fn()} onSaved={jest.fn()} store={store} />);
    expect(screen.getByTestId("fixed-deposit-status")).toHaveTextContent("Matured 02 Jan 2026 · record the payout");
    expect(screen.getByTestId("fixed-deposit-value")).toHaveTextContent("₹1,07,100.00");
    await fireEvent.press(screen.getByTestId("record-fd-payout"));
    expect(screen.getByTestId("fd-amount-received-input")).toHaveProp("value", "107100");
    await fireEvent.press(screen.getByTestId("save-fixed-deposit"));
    expect(store.getState().fixedDeposits[0].closure).toEqual({ kind: "matured", date: "2026-01-02", amountReceived: 107100, toCash: true });
    expect(screen.getByTestId("fixed-deposit-status")).toHaveTextContent("Paid out 02 Jan 2026");
  });

  it("records an early closure not paid into Cash", async () => {
    const store = storeWithCash();
    store.getState().saveFixedDeposit({ ...existing, maturityDate: "2027-01-02" });
    const screen = await render(<FixedDepositScreen depositId="fd-1" now={now} onBack={jest.fn()} onSaved={jest.fn()} store={store} />);
    await fireEvent.press(screen.getByTestId("record-fd-payout"));
    await fireEvent.changeText(screen.getByTestId("fd-amount-received-input"), "104500");
    await choose(screen, "fd-to-cash", "no");
    await fireEvent.press(screen.getByTestId("save-fixed-deposit"));
    expect(store.getState().fixedDeposits[0].closure).toEqual({ kind: "early", date: "2026-11-30", amountReceived: 104500, toCash: false });
    expect(store.getState().cashEntries.some((entry) => entry.linkedFixedDeposit?.leg === "close")).toBe(false);
  });

  it("deletes a deposit and its Cash entry only after confirmation", async () => {
    const store = storeWithCash();
    store.getState().saveFixedDeposit(existing);
    const onBack = jest.fn();
    const screen = await render(<FixedDepositScreen depositId="fd-1" now={now} onBack={onBack} onSaved={jest.fn()} store={store} />);
    await fireEvent.press(screen.getByTestId("delete-fixed-deposit"));
    expect(screen.getByTestId("delete-fixed-deposit-confirmation")).toHaveTextContent(/Cash entries are removed/u);
    await fireEvent.press(screen.getByTestId("keep-fixed-deposit"));
    expect(store.getState().fixedDeposits).toHaveLength(1);
    await fireEvent.press(screen.getByTestId("delete-fixed-deposit"));
    await fireEvent.press(screen.getByTestId("confirm-delete-fixed-deposit"));
    expect(store.getState().fixedDeposits).toEqual([]);
    expect(store.getState().cashEntries.map((entry) => entry.id)).toEqual(["deposit"]);
    expect(onBack).toHaveBeenCalled();
  });

  it("masks amounts when values are hidden", async () => {
    const store = storeWithCash();
    store.getState().saveFixedDeposit(existing);
    store.getState().updatePreferences({ maskWealthValues: true });
    const screen = await render(<FixedDepositScreen depositId="fd-1" now={now} onBack={jest.fn()} onSaved={jest.fn()} store={store} />);
    expect(screen.getByTestId("fixed-deposit-value")).toHaveTextContent("₹••••");
    expect(screen.queryByText("₹1,00,000.00")).toBeNull();
  });
});
