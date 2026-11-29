import * as Haptics from "expo-haptics";
import Constants from "expo-constants";
import { fireEvent, render, within } from "@testing-library/react-native";

import { SettingsScreen } from "@/src/features/settings";
import { MASKED_INR_VALUE } from "@/src/components/common";
import { createMemoryJsonStorage } from "@/src/services/storage";
import { createPortfolioStore } from "@/src/store";

/** Quotes are kept only for saved assets (#651). */
function addQuoteAsset(store: ReturnType<typeof createPortfolioStore>, id: string) {
  store.getState().addAsset({
    assetClass: "stock", currency: "INR", exchange: "NSE", id, name: id, symbol: id, ticker: `${id}.NS`,
  });
}

const mockPush = jest.fn();

jest.mock("expo-router", () => ({
  router: { push: (...args: unknown[]) => mockPush(...args) },
}));

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { expoConfig: { version: "test-version" } },
}));

jest.mock("expo-haptics", () => ({
  selectionAsync: jest.fn(),
}));

const mockedConstants = Constants as unknown as {
  expoConfig?: { version?: string };
};

describe("SettingsScreen", () => {
  it("persists appearance separately from display mode and masking", async () => {
    const storage = createMemoryJsonStorage();
    const store = createPortfolioStore({ storage });
    store.getState().updatePreferences({ displayMode: "minimal", maskWealthValues: true });
    const view = await render(<SettingsScreen store={store} />);
    expect(view.getByTestId("appearance-system").props.accessibilityState.checked).toBe(true);
    for (const appearance of ["light", "dark", "system"] as const) {
      await fireEvent.press(view.getByTestId(`appearance-${appearance}`));
      expect(view.getByTestId(`appearance-${appearance}`).props.accessibilityState.checked).toBe(true);
      expect(createPortfolioStore({ storage }).getState().preferences).toMatchObject({ appearance, displayMode: "minimal", maskWealthValues: true });
    }
  });
  it.each(["standard", "minimal"] as const)("keeps Settings to preferences and groups app facts once in %s mode", async (displayMode) => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().updatePreferences({ displayMode });
    const view = await render(<SettingsScreen store={store} />);
    // Tools live on their screens now (#880): Holdings › Add and the Dashboard allocation card.
    expect(view.queryByTestId("futures-settings-card")).toBeNull();
    expect(view.queryByRole("header", { name: "Investment tools" })).toBeNull();
    for (const id of ["open-futures-action", "open-allocation-targets", "open-sips", "open-import-file"]) {
      expect(view.queryByTestId(id)).toBeNull();
    }
    const backup = within(view.getByTestId("backup-settings-card"));
    expect(backup.getByText("Save a copy to a location you choose, protected with a passphrase if you like.")).toBeTruthy();
    expect(backup.getByText("Review a backup before it replaces this device's portfolio.")).toBeTruthy();
    expect(view.getAllByRole("header", { name: "App information" })).toHaveLength(1);
    expect(view.queryByText("About")).toBeNull();
    expect(view.getByText("Base currency")).toBeTruthy();
    expect(view.getByText("Version")).toBeTruthy();
  });

  it("shows Appearance as one segmented row", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const view = await render(<SettingsScreen store={store} />);
    const group = within(view.getByTestId("appearance-settings"));
    expect(group.getAllByRole("radio").map((radio) => radio.props.accessibilityLabel)).toEqual([
      "Follow system appearance",
      "Light appearance",
      "Dark appearance",
    ]);
    await fireEvent.press(view.getByTestId("appearance-dark"));
    expect(store.getState().preferences.appearance).toBe("dark");
    expect(view.getByTestId("appearance-dark").props.accessibilityState.checked).toBe(true);
    expect(view.getByTestId("appearance-system").props.accessibilityState.checked).toBe(false);
  });

  it("uses named choices and disclosures without generic action text", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const view = await render(<SettingsScreen store={store} />);
    expect(view.getByTestId("display-mode-options").props.accessibilityRole).toBe("radiogroup");
    const standard = view.getByRole("radio", { name: "Standard display mode" });
    const minimal = view.getByRole("radio", { name: "Minimal display mode" });
    expect(minimal.props.accessibilityHint).toContain("warnings and actions stay available");
    expect(standard.props.accessibilityState.checked).toBe(true);
    expect(view.getByTestId("display-mode-description")).toHaveTextContent("Monthly activity, portfolio insights and optional guidance.");
    expect(view.queryByText("Hides monthly activity, insights and guidance. Keeps core values and actions.")).toBeNull();
    await fireEvent.press(minimal);
    expect(standard.props.accessibilityState.checked).toBe(false);
    expect(minimal.props.accessibilityState.checked).toBe(true);
    expect(view.getByTestId("display-mode-description")).toHaveTextContent(/Returns and breakdowns on demand; warnings and actions stay available\./);
    expect(view.queryByText("Monthly activity, portfolio insights and optional guidance.")).toBeNull();
    await fireEvent.press(minimal);
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
    await fireEvent.press(standard);
    expect(store.getState().preferences.displayMode).toBe("standard");
    for (const label of ["Choose", "Selected", "Show", "Hide"]) {
      expect(view.queryByText(label)).toBeNull();
    }
    for (const id of ["privacy-details-toggle", "settings-price-details-toggle"]) {
      const disclosure = view.getByTestId(id);
      expect(disclosure.props.accessibilityRole).toBe("button");
      expect(disclosure.props.accessibilityState.expanded).toBe(false);
      await fireEvent.press(disclosure);
      expect(disclosure.props.accessibilityState.expanded).toBe(true);
    }
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockedConstants.expoConfig = { version: "test-version" };
  });

  it("routes to the focused backup and restore flows and explains manual backup privacy", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const { getByTestId, getByText } = await render(<SettingsScreen store={store} />);

    expect(getByText("Portfolio backup")).toBeTruthy();
    await fireEvent.press(getByTestId("backup-portfolio-action"));
    await fireEvent.press(getByTestId("restore-backup-action"));
    expect(mockPush).toHaveBeenNthCalledWith(1, "/backup?mode=export");
    expect(mockPush).toHaveBeenNthCalledWith(2, "/backup?mode=restore");

    await fireEvent.press(getByTestId("privacy-details-toggle"));
    expect(getByText("Backups are not encrypted unless you protect them with a passphrase: save them only somewhere you trust.")).toBeTruthy();
  });

  it("shows collapsed privacy settings and toggles value masking", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const {
      getAllByText,
      getByLabelText,
      getByTestId,
      getByText,
      queryByTestId,
      queryByText,
    } = await render(<SettingsScreen store={store} />);

    expect(getByTestId("value-mask-toggle")).toBeTruthy();
    expect(getByTestId("value-mask-toggle").props.accessibilityState).toEqual({
      checked: false,
    });
    expect(getByText("Settings")).toBeTruthy();
    expect(queryByText("Local-first controls")).toBeNull();
    expect(queryByText("Local only")).toBeNull();
    expect(getByText("Privacy & storage")).toBeTruthy();
    expect(queryByTestId("privacy-storage-details")).toBeNull();
    expect(queryByText("Android backup")).toBeNull();
    expect(
      getByTestId("privacy-details-toggle").props.accessibilityState,
    ).toEqual({ expanded: false });
    expect(
      getByText(`Hide portfolio amounts. Preview ${MASKED_INR_VALUE}`),
    ).toBeTruthy();

    await fireEvent.press(getByTestId("privacy-details-toggle"));

    expect(
      getByTestId("privacy-details-toggle").props.accessibilityState,
    ).toEqual({ expanded: true });
    expect(getByTestId("privacy-storage-details")).toBeTruthy();
    expect(getByText("Android backup")).toBeTruthy();
    expect(getByText("Excluded")).toBeTruthy();
    expect(
      getByText(
        "Cloud backup, device-to-device, and cross-platform transfer are disabled.",
      ),
    ).toBeTruthy();
    expect(
      getByText(
        "Records stay in app-private Android storage, protected by device security; CogVest adds no encryption of its own.",
      ),
    ).toBeTruthy();
    expect(getByText("Account")).toBeTruthy();
    expect(getByText("Not required")).toBeTruthy();
    expect(getByText("Cloud sync")).toBeTruthy();
    expect(getAllByText("Off")).toHaveLength(2);
    expect(getByText("Analytics")).toBeTruthy();
    expect(getByText("Value masking")).toBeTruthy();
    expect(getByText("Display")).toBeTruthy();
    expect(getByText("Minimal")).toBeTruthy();
    expect(queryByText(/LTCG/i)).toBeNull();

    await fireEvent.press(getByTestId("privacy-details-toggle"));

    expect(
      getByTestId("privacy-details-toggle").props.accessibilityState,
    ).toEqual({ expanded: false });
    expect(queryByTestId("privacy-storage-details")).toBeNull();

    await fireEvent.press(getByLabelText("Toggle value masking"));

    expect(getByTestId("value-mask-toggle").props.accessibilityState).toEqual({
      checked: true,
    });
    expect(store.getState().preferences.maskWealthValues).toBe(true);
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
  });

  it("offers screenshot blocking off by default, and saves it when turned on (#660)", async () => {
    const storage = createMemoryJsonStorage();
    const store = createPortfolioStore({ storage });
    const { getByLabelText, getByTestId } = await render(<SettingsScreen store={store} />);

    expect(getByTestId("screen-capture-toggle").props.accessibilityState).toEqual({ checked: false });
    await fireEvent.press(getByLabelText("Toggle screenshot blocking"));

    expect(getByTestId("screen-capture-toggle").props.accessibilityState).toEqual({ checked: true });
    expect(createPortfolioStore({ storage }).getState().preferences.blockScreenCapture).toBe(true);
    await fireEvent.press(getByLabelText("Toggle screenshot blocking"));
    expect(store.getState().preferences.blockScreenCapture).toBe(false);
  });

  it("keeps the widget value off by default, and saves it when turned on (#786)", async () => {
    const storage = createMemoryJsonStorage();
    const store = createPortfolioStore({ storage });
    const { getByLabelText, getByTestId } = await render(<SettingsScreen store={store} />);

    expect(getByTestId("widget-value-toggle").props.accessibilityState).toEqual({ checked: false });
    await fireEvent.press(getByLabelText("Show value on home-screen widget"));

    expect(getByTestId("widget-value-toggle").props.accessibilityState).toEqual({ checked: true });
    expect(createPortfolioStore({ storage }).getState().preferences.showWidgetValue).toBe(true);
    await fireEvent.press(getByLabelText("Show value on home-screen widget"));
    expect(store.getState().preferences.showWidgetValue).toBe(false);
  });

  it("shows empty price information without refresh or provider claims", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const { getByTestId, getByText, queryByRole, queryByTestId, queryByText } =
      await render(<SettingsScreen store={store} />);
    const toggle = getByTestId("settings-price-details-toggle");

    expect(toggle.props.accessibilityState).toEqual({ expanded: false });
    expect(queryByTestId("settings-price-details")).toBeNull();
    expect(queryByText("Latest quote refresh")).toBeNull();
    expect(queryByText("Clear local data")).toBeNull();
    expect(queryByText("Unavailable")).toBeNull();

    await fireEvent.press(toggle);

    expect(toggle.props.accessibilityState).toEqual({ expanded: true });
    expect(getByTestId("settings-price-details")).toBeTruthy();
    expect(getByText("Newest price update date")).toBeTruthy();
    expect(getByText("No quotes yet")).toBeTruthy();
    expect(getByText("Price sources")).toBeTruthy();
    expect(getByText("None yet")).toBeTruthy();
    expect(getByText("No separate price updates saved yet.")).toBeTruthy();
    expect(getByText("Manual price updates")).toBeTruthy();
    expect(getByText("0 price updates")).toBeTruthy();
    expect(queryByText("Live")).toBeNull();
    expect(queryByText("Provider")).toBeNull();
    expect(queryByRole("button", { name: "Price sources" })).toBeNull();

    await fireEvent.press(toggle);

    expect(toggle.props.accessibilityState).toEqual({ expanded: false });
    expect(queryByTestId("settings-price-details")).toBeNull();
  });

  it("does not treat an initial manual holding price as a saved price update", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    store.getState().addOpeningPosition({
      assetId: "asset-initial-manual",
      averageCostPrice: 100,
      date: "2026-05-01T00:00:00.000Z",
      id: "opening-initial-manual",
      manualValuation: {
        asOf: "2026-05-02T00:00:00.000Z",
        currency: "INR",
        price: 120,
        provenance: "user",
        source: "manual",
      },
      quantity: 10,
    });

    const { getByTestId, getByText } = await render(<SettingsScreen store={store} />);

    await fireEvent.press(getByTestId("settings-price-details-toggle"));

    expect(store.getState().quoteCache).toEqual({});
    expect(
      store.getState().openingPositions[0]?.manualValuation?.price,
    ).toBe(120);
    expect(
      getByText(
        "These are separate price updates. Prices entered with initial holdings may also be in use; check Dashboard for valuation coverage.",
      ),
    ).toBeTruthy();
    expect(getByText("No separate price updates saved yet.")).toBeTruthy();
    expect(getByText("0 price updates")).toBeTruthy();
  });

  it("shows manual saved-price provenance without calling it live", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    addQuoteAsset(store, "asset-manual");
    store.getState().upsertQuote({
      assetId: "asset-manual",
      asOf: "2026-05-16T10:00:00.000Z",
      currency: "INR",
      price: 200,
      source: "manual",
    });

    const { getByTestId, getByText, queryByText } = await render(
      <SettingsScreen store={store} />,
    );

    await fireEvent.press(getByTestId("settings-price-details-toggle"));

    expect(getByText("16 May 2026")).toBeTruthy();
    expect(getByText("Manual")).toBeTruthy();
    expect(getByText("Prices you entered yourself.")).toBeTruthy();
    expect(getByText("1 price update")).toBeTruthy();
    expect(queryByText("Live")).toBeNull();
    expect(queryByText("Provider")).toBeNull();
  });

  it("shows provider saved-price provenance without a Live label", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    addQuoteAsset(store, "asset-live");
    store.getState().upsertQuote({
      assetId: "asset-live",
      asOf: "2026-05-15T10:00:00.000Z",
      currency: "INR",
      price: 100,
      source: "yahoo",
    });

    const { getByTestId, getByText, queryByText } = await render(
      <SettingsScreen store={store} />,
    );

    await fireEvent.press(getByTestId("settings-price-details-toggle"));

    expect(getByText("15 May 2026")).toBeTruthy();
    expect(getByText("Provider")).toBeTruthy();
    expect(
      getByText("Saved provider prices; freshness is shown on Dashboard."),
    ).toBeTruthy();
    expect(getByText("0 price updates")).toBeTruthy();
    expect(queryByText("Live")).toBeNull();
  });

  it("shows mixed saved-price provenance and keeps quote facts informational", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    addQuoteAsset(store, "asset-live");
    store.getState().upsertQuote({
      assetId: "asset-live",
      asOf: "2026-05-15T10:00:00.000Z",
      currency: "INR",
      price: 100,
      source: "yahoo",
    });
    addQuoteAsset(store, "asset-manual");
    store.getState().upsertQuote({
      assetId: "asset-manual",
      asOf: "2026-05-16T10:00:00.000Z",
      currency: "INR",
      price: 200,
      source: "manual",
    });

    const { getByTestId, getByText, queryByRole, queryByText } = await render(
      <SettingsScreen store={store} />,
    );

    await fireEvent.press(getByTestId("settings-price-details-toggle"));

    expect(getByText("16 May 2026")).toBeTruthy();
    expect(getByText("Mixed")).toBeTruthy();
    expect(
      getByText("Saved provider prices and prices you entered."),
    ).toBeTruthy();
    expect(getByText("1 price update")).toBeTruthy();
    expect(queryByText("Latest quote refresh")).toBeNull();
    expect(queryByText("Provider status")).toBeNull();
    expect(queryByText("Live")).toBeNull();
    expect(queryByRole("button", { name: "Newest price update date" })).toBeNull();
    expect(queryByRole("button", { name: "Manual price updates" })).toBeNull();
    expect(queryByText("Clear local data")).toBeNull();
    expect(queryByText("Unavailable")).toBeNull();
  });

  it("shows About values with a truthful configured version", async () => {
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });
    const { getByText, queryByRole } = await render(<SettingsScreen store={store} />);

    expect(getByText("Base currency")).toBeTruthy();
    expect(getByText("Portfolio totals are reported in INR.")).toBeTruthy();
    expect(getByText("INR")).toBeTruthy();
    expect(getByText("Version")).toBeTruthy();
    expect(getByText("CogVest for Android.")).toBeTruthy();
    expect(getByText("test-version")).toBeTruthy();
    expect(queryByRole("button", { name: "Base currency" })).toBeNull();
    expect(queryByRole("button", { name: "Version" })).toBeNull();
  });

  it("falls back when Expo does not provide an app version", async () => {
    mockedConstants.expoConfig = undefined;
    const store = createPortfolioStore({ storage: createMemoryJsonStorage() });

    const { getByText } = await render(<SettingsScreen store={store} />);

    expect(getByText("Not available")).toBeTruthy();
  });

  it("selects and persists Minimal display mode", async () => {
    const storage = createMemoryJsonStorage();
    const store = createPortfolioStore({ storage });
    const { getByTestId, queryByTestId, queryByText } = await render(
      <SettingsScreen store={store} />,
    );

    expect(getByTestId("display-mode-standard").props.accessibilityState).toEqual({
      checked: true,
    });
    expect(queryByTestId("nudge-minimal")).toBeNull();
    expect(queryByText("Minimal Mode")).toBeNull();

    await fireEvent.press(getByTestId("display-mode-minimal"));

    expect(store.getState().preferences.displayMode).toBe("minimal");
    expect(getByTestId("display-mode-minimal").props.accessibilityState).toEqual({
      checked: true,
    });
    expect(
      createPortfolioStore({ storage }).getState().preferences.displayMode,
    ).toBe("minimal");
  });
});
