import { act, render } from "@testing-library/react-native";

import { QuoteProviderStatusList } from "@/src/features/settings/QuoteProviderStatusList";
import { createQuoteProviderStatusStore } from "@/src/services/quotes/providerStatus";
import { createMemoryJsonStorage } from "@/src/services/storage";

describe("Price source status in Settings (#906)", () => {
  it("says when no refresh has run", async () => {
    const store = createQuoteProviderStatusStore(createMemoryJsonStorage());
    const screen = await render(<QuoteProviderStatusList store={store} />);
    expect(screen.getByTestId("settings-price-source-status-empty")).toHaveTextContent("No price refresh yet.");
  });

  it("shows each source's last success, and an error only while it is the latest outcome", async () => {
    const store = createQuoteProviderStatusStore(createMemoryJsonStorage());
    store.record({ nse: { succeeded: true }, yahoo: { error: "Network request failed", succeeded: false } }, "2026-11-30T08:00:00.000Z");
    const screen = await render(<QuoteProviderStatusList store={store} />);

    expect(screen.getByTestId("settings-price-source-yahoo")).toHaveTextContent(/Yahoo Finance.*Has not worked yet/);
    expect(screen.getByTestId("settings-price-source-yahoo-error")).toHaveTextContent(/Last error 30 Nov 2026.*Network request failed/);
    expect(screen.getByTestId("settings-price-source-nse")).toHaveTextContent(/NSE closing prices.*Last worked 30 Nov 2026/);

    await act(async () => store.record({ yahoo: { succeeded: true } }, "2026-11-30T09:00:00.000Z"));
    expect(screen.queryByTestId("settings-price-source-yahoo-error")).toBeNull();
    expect(screen.getByTestId("settings-price-source-yahoo")).toHaveTextContent(/Last worked 30 Nov 2026/);
  });
});
