import fs from "node:fs";
import path from "node:path";

import { act, fireEvent, render, waitFor } from "@testing-library/react-native";

import { FamilySummaryScreen } from "@/src/features/familySummary/FamilySummaryScreen";
import { createFamilySummaryService, FamilySummarySaveError } from "@/src/services/familySummary";
import { createMemoryJsonStorage } from "@/src/services/storage";
import { kinfileImportKeyStorageKey } from "@/src/services/storage/backupKeys";
import { createPortfolioStore } from "@/src/store";

jest.mock("expo-router/react-navigation", () => ({
  useFocusEffect: (effect: () => void) => require("react").useEffect(effect, [effect]),
}));

// Synthetic data only (#966). The key is shaped like a Kinfile import key; nothing is really encrypted.
const now = new Date(2026, 11, 6, 10);
const key = fs.readFileSync(path.join(__dirname, "../../../testing/familySummaryFixture.test-recipient.txt"), "utf8").trim();
const fingerprint = "age1pq1t…pgcp52ug";

function setup({
  pickFolder = jest.fn(async () => undefined),
  pickKeyFile = jest.fn(async () => ({ text: `${key}\n` })),
  savedKey,
}: {
  pickFolder?: jest.Mock;
  pickKeyFile?: jest.Mock;
  savedKey?: string;
} = {}) {
  const storage = createMemoryJsonStorage(savedKey ? { [kinfileImportKeyStorageKey]: savedKey } : {});
  const encrypt = jest.fn(async () => new Uint8Array([1, 2, 3]));
  const service = createFamilySummaryService({ encrypt, pickFolder, pickKeyFile, storage });
  const store = createPortfolioStore({ now: () => now, storage: createMemoryJsonStorage() });
  store.getState().addCashEntry({
    amount: 25000, date: "2026-11-01", id: "c1", label: "Synthetic", purpose: "capitalContribution", type: "addition",
  });
  return { encrypt, pickFolder, service, storage, store };
}

describe("FamilySummaryScreen (#966)", () => {
  it("asks for the key, shows its fingerprint, and saves it only when confirmed", async () => {
    const { service, storage, store } = setup();
    const screen = await render(<FamilySummaryScreen now={now} onBack={jest.fn()} service={service} store={store} />);
    expect(screen.getByTestId("family-summary-save")).toBeDisabled();
    await fireEvent.press(screen.getByTestId("family-summary-pick-key"));
    await waitFor(() => expect(screen.getByTestId("family-summary-candidate-fingerprint")).toHaveTextContent(fingerprint));
    expect(storage.getItem(kinfileImportKeyStorageKey)).toBeNull();
    await fireEvent.press(screen.getByTestId("family-summary-use-key"));
    expect(storage.getItem(kinfileImportKeyStorageKey)).toBe(key);
    expect(screen.getByTestId("family-summary-key-fingerprint")).toHaveTextContent(fingerprint);
  });

  it("cancelling the key file or the fingerprint check saves nothing", async () => {
    const { service, storage, store } = setup({ pickKeyFile: jest.fn(async () => undefined) });
    const screen = await render(<FamilySummaryScreen now={now} onBack={jest.fn()} service={service} store={store} />);
    await fireEvent.press(screen.getByTestId("family-summary-pick-key"));
    expect(screen.queryByTestId("family-summary-candidate-fingerprint")).toBeNull();
    await fireEvent.changeText(screen.getByTestId("family-summary-paste-key"), key);
    await fireEvent.press(screen.getByTestId("family-summary-check-key"));
    await fireEvent.press(screen.getByTestId("family-summary-candidate-cancel"));
    expect(storage.getItem(kinfileImportKeyStorageKey)).toBeNull();
  });

  it("refuses a malformed pasted key with a plain message", async () => {
    const { service, storage, store } = setup();
    const screen = await render(<FamilySummaryScreen now={now} onBack={jest.fn()} service={service} store={store} />);
    await fireEvent.changeText(screen.getByTestId("family-summary-paste-key"), "AGE-SECRET-KEY-PQ-1ABC");
    await fireEvent.press(screen.getByTestId("family-summary-check-key"));
    expect(screen.getByTestId("family-summary-problem")).toHaveTextContent(/starts with age1pq1/u);
    expect(storage.getItem(kinfileImportKeyStorageKey)).toBeNull();
  });

  it("previews the summary, masks the total, and a cancelled folder pick writes nothing", async () => {
    const { encrypt, pickFolder, service, store } = setup({ savedKey: key });
    store.getState().updatePreferences({ maskWealthValues: true });
    const screen = await render(<FamilySummaryScreen now={now} onBack={jest.fn()} service={service} store={store} />);
    expect(screen.getByTestId("family-summary-count-cash")).toHaveTextContent(/Cash\s*1/u);
    expect(screen.getByTestId("family-summary-total")).not.toHaveTextContent(/25,000/u);
    await fireEvent.press(screen.getByTestId("family-summary-save"));
    await waitFor(() => expect(pickFolder).toHaveBeenCalled());
    expect(encrypt).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("family-summary-message")).toBeNull();
    expect(screen.queryByTestId("family-summary-problem")).toBeNull();
  });

  it("confirms the file name after saving", async () => {
    const written: Uint8Array[] = [];
    const pickFolder = jest.fn(async () => ({
      createFile: () => ({
        bytes: async () => written[0] ?? new Uint8Array(),
        delete: jest.fn(),
        write: async (bytes: Uint8Array) => { written.push(bytes); },
      }),
    }));
    const { service, store } = setup({ pickFolder, savedKey: key });
    const screen = await render(<FamilySummaryScreen now={now} onBack={jest.fn()} service={service} store={store} />);
    await fireEvent.press(screen.getByTestId("family-summary-save"));
    await waitFor(() => expect(screen.getByTestId("family-summary-message"))
      .toHaveTextContent("Saved cogvest-family-summary-2026-12-06.json.age. Open it in Kinfile to import it."));
  });

  it("starts one save for a double tap", async () => {
    const { service, store } = setup({ savedKey: key });
    let finish: (name: string) => void = () => undefined;
    const save = jest.spyOn(service, "save").mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const screen = await render(<FamilySummaryScreen now={now} onBack={jest.fn()} service={service} store={store} />);
    const button = screen.getByTestId("family-summary-save");
    await fireEvent.press(button);
    await fireEvent.press(button);
    await act(async () => finish("cogvest-family-summary-2026-12-06.json.age"));
    expect(screen.getByTestId("family-summary-message")).toBeTruthy();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("shows a plain error when the save fails", async () => {
    const { service, store } = setup({ savedKey: key });
    jest.spyOn(service, "save").mockRejectedValueOnce(new FamilySummarySaveError("The summary couldn't be saved. Check the folder and free space, then try again."));
    const screen = await render(<FamilySummaryScreen now={now} onBack={jest.fn()} service={service} store={store} />);
    await fireEvent.press(screen.getByTestId("family-summary-save"));
    await waitFor(() => expect(screen.getByTestId("family-summary-problem")).toHaveTextContent(/couldn't be saved/u));
  });

  it("removes the key only after confirming", async () => {
    const { service, storage, store } = setup({ savedKey: key });
    const screen = await render(<FamilySummaryScreen now={now} onBack={jest.fn()} service={service} store={store} />);
    await fireEvent.press(screen.getByTestId("family-summary-remove-key"));
    await fireEvent.press(screen.getByTestId("family-summary-remove-cancel"));
    expect(storage.getItem(kinfileImportKeyStorageKey)).toBe(key);
    await fireEvent.press(screen.getByTestId("family-summary-remove-key"));
    await fireEvent.press(screen.getByTestId("family-summary-remove-confirm"));
    expect(storage.getItem(kinfileImportKeyStorageKey)).toBeNull();
    expect(screen.getByTestId("family-summary-save")).toBeDisabled();
  });
});
