import { act, fireEvent, render } from "@testing-library/react-native";
import { useState } from "react";
import { Share, Text } from "react-native";
import { createStore } from "zustand/vanilla";

import type { AutoBackupStoreState } from "@/src/services/backup/autoBackup";
import { createErrorLogStore } from "@/src/services/errorLog";
import { createMemoryJsonStorage } from "@/src/services/storage";

import { AppErrorBoundary, ErrorLogScreen } from "..";

jest.mock("expo-router", () => ({ router: { canDismiss: jest.fn(() => false), dismissAll: jest.fn(), replace: jest.fn() } }));
jest.mock("expo-router/react-navigation", () => ({
  useFocusEffect: (effect: () => void) => require("react").useEffect(effect, [effect]),
}));

// Synthetic records only.
const records = { assets: [{ id: "asset-1", name: "Contoso Pharma", symbol: "CNTP" }] };

function createLog() {
  let id = 0;
  return createErrorLogStore({
    appVersion: "1.0.45", currentScreen: () => "/asset?id=asset-1", newId: () => `e${(id += 1)}`,
    now: () => new Date("2026-12-01T10:00:00.000Z"), sensitiveSource: () => records, storage: createMemoryJsonStorage(),
  });
}

function Exploding({ armed }: { armed: boolean }) {
  if (armed) throw new Error("Contoso Pharma (CNTP) failed at 4,567.89");
  return <Text>Working screen</Text>;
}

function Harness({ backup, log }: { backup?: AutoBackupStoreState; log: ReturnType<typeof createLog> }) {
  const [armed, setArmed] = useState(false);
  return (
    <>
      <Text onPress={() => setArmed(true)} testID="arm">Arm</Text>
      <Text onPress={() => setArmed(false)} testID="disarm">Disarm</Text>
      <AppErrorBoundary autoBackupStore={backup ? () => createStore(() => backup) : undefined} log={log}>
        <Exploding armed={armed} />
      </AppErrorBoundary>
    </>
  );
}

describe("error screen and log (#903)", () => {
  beforeEach(() => jest.spyOn(console, "error").mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  it("shows the error screen, saves a redacted entry, and restarts", async () => {
    const log = createLog();
    const screen = await render(<Harness log={log} />);
    await fireEvent.press(screen.getByTestId("arm"));
    expect(screen.getByTestId("app-error-screen")).toBeTruthy();
    expect(screen.getByText("Something went wrong")).toBeTruthy();
    // Without automatic backup set up, there is no backup button.
    expect(screen.queryByTestId("app-error-backup")).toBeNull();
    expect(log.read()).toHaveLength(1);
    expect(log.read()[0]).toMatchObject({ kind: "screen", message: "[redacted] ([redacted]) failed at #", screen: "/asset" });

    const share = jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction", activityType: undefined });
    await fireEvent.press(screen.getByTestId("app-error-share"));
    expect(share.mock.calls[0][0]).toMatchObject({ message: expect.stringContaining("[redacted] ([redacted]) failed at #") });
    expect(JSON.stringify(share.mock.calls)).not.toMatch(/Contoso|CNTP|4,567/u);

    await fireEvent.press(screen.getByTestId("disarm"));
    await fireEvent.press(screen.getByTestId("app-error-restart"));
    expect(screen.getByText("Working screen")).toBeTruthy();
  });

  it("backs up now from the error screen when automatic backup is on", async () => {
    const runNow = jest.fn(async () => ({ kind: "saved" as const, fileName: "backup.cogvest" }));
    const backup = { settings: { folderLabel: "Backups" }, runNow } as unknown as AutoBackupStoreState;
    const screen = await render(<Harness backup={backup} log={createLog()} />);
    await fireEvent.press(screen.getByTestId("arm"));
    await act(async () => {
      fireEvent.press(screen.getByTestId("app-error-backup"));
    });
    expect(runNow).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("app-error-backup-result")).toHaveTextContent("Backup saved to your backup folder.");
  });

  it("lists, shares and clears the log after confirmation", async () => {
    const log = createLog();
    log.record({ error: new Error("first"), kind: "crash", fatal: true });
    log.record({ error: new TypeError("second"), kind: "background", job: "Price refresh" });
    const screen = await render(<ErrorLogScreen log={log} onBack={jest.fn()} />);
    expect(screen.getByTestId("error-log-count")).toHaveTextContent("2 errors, newest first.");
    expect(screen.getByTestId("error-log-entry-0")).toHaveTextContent(/Price refresh failed/u);
    expect(screen.getByTestId("error-log-entry-1")).toHaveTextContent(/App error, app closed/u);

    const share = jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction", activityType: undefined });
    await fireEvent.press(screen.getByTestId("error-log-share"));
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringMatching(/^CogVest error log/u) }));

    await fireEvent.press(screen.getByTestId("error-log-clear"));
    await fireEvent.press(screen.getByTestId("error-log-clear-cancel"));
    expect(log.read()).toHaveLength(2);
    await fireEvent.press(screen.getByTestId("error-log-clear"));
    await fireEvent.press(screen.getByTestId("error-log-clear-confirm-button"));
    expect(log.read()).toEqual([]);
    expect(screen.getByTestId("error-log-empty")).toBeTruthy();
  });

  it("updates when a new error is saved while the log is open", async () => {
    const log = createLog();
    const screen = await render(<ErrorLogScreen log={log} onBack={jest.fn()} />);
    expect(screen.getByTestId("error-log-empty")).toBeTruthy();
    await act(async () => {
      log.record({ error: new Error("late"), kind: "promise" });
    });
    expect(screen.getByTestId("error-log-entry-0-message")).toHaveTextContent("Error: late");
  });
});
