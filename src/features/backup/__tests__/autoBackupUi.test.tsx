import { createHash } from "crypto";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import type { AppStateStatus } from "react-native";

import { AutoBackupScreen } from "@/src/features/backup/AutoBackupScreen";
import { AutoBackupFailureNote, AutoBackupSettingsRow } from "@/src/features/backup/AutoBackupSettings";
import { autoBackupSetupProblem, autoBackupStatus } from "@/src/features/backup/autoBackupView";
import { startAutoBackupScheduler } from "@/src/features/backup/useAutoBackupScheduler";
import { createAutoBackupStore, type AutoBackupStoreState } from "@/src/services/backup/autoBackup";
import { createMemoryJsonStorage } from "@/src/services/storage";
import { createPortfolioStore } from "@/src/store";
import { nodeEncryptedBackupDeps } from "@/src/testing/encryptedBackupTestDeps";
import { fakeFolder } from "@/src/testing/fakeAutoBackupFolder";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ router: { push: (...args: unknown[]) => mockPush(...args) } }));
jest.mock("expo-router/react-navigation", () => ({
  useFocusEffect: (effect: () => void) => require("react").useEffect(effect, [effect]),
}));
jest.mock("expo-file-system", () => ({ Directory: {}, File: {} }));
jest.mock("expo-haptics", () => ({ selectionAsync: jest.fn() }));

const passphrase = "orbit lantern basil 42";
const folder = { uri: "content://tree/primary%3ADocuments%2FCogVest-QA", label: "Documents/CogVest-QA" };

function setup() {
  const storage = createMemoryJsonStorage();
  const now = () => new Date("2026-11-30T10:00:00.000Z");
  const portfolioStore = createPortfolioStore({ storage, now });
  portfolioStore.getState().addCashEntry({
    id: "cash", type: "addition", purpose: "capitalContribution", label: "Synthetic cash", date: "2026-01-01", amount: 100,
  });
  const main = fakeFolder();
  const store = createAutoBackupStore({
    storage, portfolioStore, now, appVersion: "1.0.45", encryption: nodeEncryptedBackupDeps,
    digest: async (text) => createHash("sha256").update(text).digest("hex"),
    pickFolder: jest.fn(async () => folder),
    openFolder: () => main,
  });
  return { main, portfolioStore, store };
}

async function turnOn(screen: Awaited<ReturnType<typeof render>>) {
  await fireEvent.press(screen.getByTestId("auto-backup-choose-folder"));
  await waitFor(() => expect(screen.getByTestId("auto-backup-chosen-folder")).toBeTruthy());
  await fireEvent.changeText(screen.getByTestId("auto-backup-passphrase"), passphrase);
  await fireEvent.changeText(screen.getByTestId("auto-backup-passphrase-confirm"), passphrase);
  await fireEvent.press(screen.getByTestId("auto-backup-enable"));
  await waitFor(() => expect(screen.getByTestId("auto-backup-status")).toBeTruthy());
}

describe("automatic backup screen (#899)", () => {
  it("sets up with a folder and a confirmed passphrase, then shows the status", async () => {
    const { main, store } = setup();
    const screen = await render(<AutoBackupScreen onBack={jest.fn()} store={store} />);
    await fireEvent.press(screen.getByTestId("auto-backup-enable"));
    expect(screen.getByTestId("auto-backup-problem").props.children).toBe("Choose a folder for the backups.");
    await turnOn(screen);
    expect(main.files.size).toBe(1);
    expect(screen.getByTestId("auto-backup-status-title").props.children).toMatch(/^Last automatic backup: 30 Nov 2026/u);
    expect(screen.getByText("Folder: Documents/CogVest-QA")).toBeTruthy();
  });

  it("keeps the form and explains when the first backup can't be written", async () => {
    const { main, store } = setup();
    main.fail.write = true;
    const screen = await render(<AutoBackupScreen onBack={jest.fn()} store={store} />);
    await fireEvent.press(screen.getByTestId("auto-backup-choose-folder"));
    await waitFor(() => expect(screen.getByTestId("auto-backup-chosen-folder")).toBeTruthy());
    await fireEvent.changeText(screen.getByTestId("auto-backup-passphrase"), passphrase);
    await fireEvent.changeText(screen.getByTestId("auto-backup-passphrase-confirm"), passphrase);
    await fireEvent.press(screen.getByTestId("auto-backup-enable"));
    await waitFor(() => expect(screen.getByTestId("auto-backup-problem").props.children).toMatch(/free space/u));
    expect(screen.getByTestId("auto-backup-setup")).toBeTruthy();
    expect(store.getState().settings).toBeUndefined();
  });

  it("shows a failure with its fix, and turns off only after confirming", async () => {
    const { main, portfolioStore, store } = setup();
    const screen = await render(<AutoBackupScreen onBack={jest.fn()} store={store} />);
    await turnOn(screen);
    main.fail.exists = true;
    portfolioStore.getState().addCashEntry({
      id: "more", type: "addition", purpose: "capitalContribution", label: "Synthetic cash", date: "2026-01-02", amount: 5,
    });
    await fireEvent.press(screen.getByTestId("auto-backup-run-now"));
    await waitFor(() => expect(screen.getByTestId("auto-backup-failure")).toBeTruthy());
    expect(screen.getByTestId("auto-backup-fix")).toBeTruthy();
    expect(screen.getAllByText("Choose another folder")).toHaveLength(1);
    expect(screen.queryByTestId("auto-backup-change-folder")).toBeNull();

    await fireEvent.press(screen.getByTestId("auto-backup-off"));
    expect(store.getState().settings).toBeDefined();
    await fireEvent.press(screen.getByTestId("auto-backup-off-confirm-yes"));
    expect(store.getState().settings).toBeUndefined();
    expect(screen.getByTestId("auto-backup-setup")).toBeTruthy();
  });

  it("changes how many days are kept", async () => {
    const { store } = setup();
    const screen = await render(<AutoBackupScreen onBack={jest.fn()} store={store} />);
    await turnOn(screen);
    await fireEvent.press(screen.getByTestId("auto-backup-keep-14"));
    expect(store.getState().settings?.keep).toBe(14);
  });
});

describe("automatic backup in Settings and on the Dashboard (#899)", () => {
  beforeEach(() => mockPush.mockClear());

  it("shows the state in Settings and opens the screen", async () => {
    const { store } = setup();
    const row = await render(<AutoBackupSettingsRow store={store} />);
    expect(row.getByText("Off")).toBeTruthy();
    await fireEvent.press(row.getByTestId("auto-backup-row"));
    expect(mockPush).toHaveBeenCalledWith("/auto-backup");
  });

  it("shows a Dashboard note only while failing", async () => {
    const { main, store } = setup();
    await store.getState().enable(folder, passphrase);
    const note = await render(<AutoBackupFailureNote store={store} />);
    expect(note.queryByTestId("dashboard-auto-backup-failure")).toBeNull();
    main.fail.write = true;
    await act(async () => { await store.getState().runNow(); });
    expect(note.getByTestId("dashboard-auto-backup-failure")).toBeTruthy();
    await fireEvent.press(note.getByTestId("dashboard-auto-backup-failure-open"));
    expect(mockPush).toHaveBeenCalledWith("/auto-backup");
  });
});

describe("automatic backup view (#899)", () => {
  it("checks the set-up form in order", () => {
    expect(autoBackupSetupProblem({ folderChosen: false, passphrase: "", confirmation: "" })).toMatch(/folder/u);
    expect(autoBackupSetupProblem({ folderChosen: true, passphrase: "short", confirmation: "short" })).toMatch(/at least/u);
    expect(autoBackupSetupProblem({ folderChosen: true, passphrase, confirmation: `${passphrase}!` })).toMatch(/match/u);
    expect(autoBackupSetupProblem({ folderChosen: true, passphrase, confirmation: passphrase })).toBeUndefined();
  });

  it("names each state", () => {
    expect(autoBackupStatus(undefined).rowMeta).toBe("Off");
    expect(autoBackupStatus({ enabledAt: "2026-11-30T10:00:00.000Z", keep: 7, folderLabel: "Docs" }).kind).toBe("pending");
  });
});

describe("automatic backup scheduler (#899)", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  function fakeStores() {
    const runIfDue = jest.fn(async () => ({ kind: "skipped" as const, reason: "not-due" as const }));
    const autoState = { settings: { enabledAt: "x", keep: 7, folderLabel: "Docs" }, runIfDue } as unknown as AutoBackupStoreState;
    const autoBackupStore = { getState: () => autoState } as never;
    const listeners: Array<() => void> = [];
    const portfolioStore = { subscribe: (listener: () => void) => { listeners.push(listener); return () => listeners.splice(listeners.indexOf(listener), 1); } } as never;
    let appListener: ((state: AppStateStatus) => void) | undefined;
    const appState = { addEventListener: (_: "change", listener: (state: AppStateStatus) => void) => { appListener = listener; return { remove: () => { appListener = undefined; } }; } };
    return { appState, autoBackupStore, autoState, change: () => listeners.forEach((listener) => listener()), listeners, portfolioStore, runIfDue, toBackground: () => appListener?.("background"), appListener: () => appListener };
  }

  it("runs at start, on leaving the app, and once after a burst of changes", () => {
    const f = fakeStores();
    const stop = startAutoBackupScheduler({ appState: f.appState, autoBackupStore: f.autoBackupStore, delayMs: 1000, portfolioStore: f.portfolioStore });
    expect(f.runIfDue).toHaveBeenCalledTimes(1);
    f.toBackground();
    expect(f.runIfDue).toHaveBeenCalledTimes(2);
    f.change();
    jest.advanceTimersByTime(600);
    f.change(); // A later change doesn't postpone the run.
    jest.advanceTimersByTime(400);
    expect(f.runIfDue).toHaveBeenCalledTimes(3);
    stop();
    expect(f.listeners).toHaveLength(0);
    expect(f.appListener()).toBeUndefined();
  });

  it("ignores changes while automatic backup is off", () => {
    const f = fakeStores();
    (f.autoState as { settings?: unknown }).settings = undefined;
    startAutoBackupScheduler({ appState: f.appState, autoBackupStore: f.autoBackupStore, delayMs: 1000, portfolioStore: f.portfolioStore });
    f.change();
    jest.advanceTimersByTime(5000);
    expect(f.runIfDue).toHaveBeenCalledTimes(1);
  });
});
