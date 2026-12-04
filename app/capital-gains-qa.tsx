import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { createMMKV } from "react-native-mmkv";

import { AppButton, AppText, ScreenContainer } from "@/src/components/common";
import { CapitalGainsScreen } from "@/src/features/capitalGains/CapitalGainsScreen";
import { createMmkvJsonStorage } from "@/src/services/storage";
import { createPortfolioStore } from "@/src/store";
import { canUseVisualQaHarness } from "@/src/testing/visualQaSeed";

// A known synthetic FY 2025-26 (#900). Fixed clock, a cached 31 Jan 2018 close
// and no network, so the totals are exact.
const now = new Date("2026-11-30T12:00:00");
const token = "cogvest-local-visual-qa";
const noFetch = async () => ({ ok: false as const, error: "QA fixture: no network" });

/**
 * Stands in for the folder picker (#947): reports what the Schedule 112A file
 * actually holds, its row count and column 14 total, so a flow can assert it.
 */
async function recordFiles(files: readonly { name: string; text: string }[]) {
  return files.map(({ name, text }) => {
    if (!name.includes("schedule-112a")) return name;
    const rows = text.trimEnd().split(/\r?\n/u).slice(1);
    const total = rows.reduce((sum, row) => sum + Number(row.split(",").at(-1)), 0);
    return `${name} (${rows.length} rows, 112A total ${total})`;
  });
}

let sharedStore: ReturnType<typeof createPortfolioStore> | undefined;
function qaStore() {
  sharedStore ??= createPortfolioStore({ storage: createMmkvJsonStorage(createMMKV({ id: "capital-gains-qa" })), now: () => now });
  return sharedStore;
}

function EnabledQa({ page }: { page?: string }) {
  const store = qaStore();
  const [ready, setReady] = useState(false);
  if (page === "report") {
    return (
      <CapitalGainsScreen fetchHistoricalPrice={noFetch} now={now} onClose={() => router.back()} saveFiles={recordFiles} store={store} />
    );
  }
  function reset() {
    const state = store.getState();
    store.setState({ assets: [], cashEntries: [], distributionCoverage: [], distributions: [], openingPositions: [], trades: [] });
    state.clearQuoteCache();
    state.updatePreferences({ hasCompletedOnboarding: true, maskWealthValues: false, displayMode: "standard" });
    const stock = (id: string, name: string) => state.addAsset({ id, name, symbol: id.toUpperCase(), ticker: `${id.toUpperCase()}.NS`,
      currency: "INR", assetClass: "stock", exchange: "NSE" });
    const trade = (id: string, assetId: string, type: "buy" | "sell", date: string, quantity: number, pricePerUnit: number) =>
      state.addTrade({ id, assetId, type, date, quantity, pricePerUnit, totalValue: quantity * pricePerUnit });
    // Bought before February 2018: the 31 Jan 2018 close of 150 lifts the cost to 1,500, a long-term gain of 1,500.
    stock("cgqa-old", "Synthetic Heritage Ltd");
    trade("cgqa-old-buy", "cgqa-old", "buy", "2016-05-02", 10, 100);
    trade("cgqa-old-sell", "cgqa-old", "sell", "2025-07-01", 10, 300);
    state.upsertHistoricalQuote({ assetId: "cgqa-old", asOfMonth: "2018-01", basis: "historical-close", currency: "INR",
      fetchedAt: "2026-11-30T06:00:00.000Z", price: 150, source: "yahoo" });
    // Short-term: a loss of 40 and a gain of 120.
    stock("cgqa-new", "Synthetic Newco Ltd");
    trade("cgqa-new-buy", "cgqa-new", "buy", "2025-04-02", 10, 100);
    trade("cgqa-new-sell-1", "cgqa-new", "sell", "2025-08-01", 4, 90);
    trade("cgqa-new-sell-2", "cgqa-new", "sell", "2025-09-01", 6, 120);
    // An equity fund with a long-term gain of 1,30,000.
    state.addAsset({ id: "cgqa-fund", name: "Synthetic Flexi Cap Fund", symbol: "CGQAFUND", ticker: "CGQAFUND", currency: "INR",
      assetClass: "etf", instrumentType: "mutualFund" });
    trade("cgqa-fund-buy", "cgqa-fund", "buy", "2023-01-02", 1000, 100);
    trade("cgqa-fund-sell", "cgqa-fund", "sell", "2025-06-02", 1000, 230);
    // Crypto: 4,000 with no term.
    state.addAsset({ id: "cgqa-coin", name: "Synthetic Coin", symbol: "CGQAC", ticker: "cgqa-coin", quoteSourceId: "cgqa-coin",
      currency: "INR", assetClass: "crypto", exchange: "CRYPTO", instrumentType: "crypto", sectorType: "digitalAsset" });
    trade("cgqa-coin-buy", "cgqa-coin", "buy", "2022-03-01", 1, 1000);
    trade("cgqa-coin-sell", "cgqa-coin", "sell", "2025-10-01", 1, 5000);
    // A gold ETF bought in April 2023 to March 2025 and sold after 1 April 2025: long-term after 12 months, 50.
    state.addAsset({ id: "cgqa-gold", name: "Synthetic Gold ETF", symbol: "CGQAGOLD", ticker: "CGQAGOLD.NS", currency: "INR",
      assetClass: "etf", instrumentType: "etf", exchange: "NSE", sectorType: "commodities" });
    trade("cgqa-gold-buy", "cgqa-gold", "buy", "2024-01-02", 5, 50);
    trade("cgqa-gold-sell", "cgqa-gold", "sell", "2025-08-01", 5, 60);
    // A debt fund bought after March 2023: 200 taxed at the slab rate (#926).
    state.addAsset({ id: "cgqa-debt", name: "Synthetic Short Duration Fund", symbol: "CGQADEBT", ticker: "CGQADEBT", currency: "INR",
      assetClass: "debt", instrumentType: "mutualFund" });
    trade("cgqa-debt-buy", "cgqa-debt", "buy", "2024-05-02", 100, 10);
    trade("cgqa-debt-sell", "cgqa-debt", "sell", "2025-10-01", 100, 12);
    state.updatePreferences({ capitalGainsSlabRate: undefined });
    // Still held at 150 (#925): a long-term lot up 1,000 and a short-term lot down 500, long-term from 02 Jun 2027.
    stock("cgqa-held", "Synthetic Holdco Ltd");
    trade("cgqa-held-buy-1", "cgqa-held", "buy", "2025-03-03", 20, 100);
    trade("cgqa-held-buy-2", "cgqa-held", "buy", "2026-06-01", 10, 200);
    store.setState({ quoteCache: { "cgqa-held": {
      assetId: "cgqa-held", asOf: "2026-11-30T06:00:00.000Z", currency: "INR", price: 150, source: "yahoo",
    } } });
    setReady(true);
  }
  return (
    <ScreenContainer scroll>
      <AppText variant="title">Capital gains QA</AppText>
      <AppText testID="capital-gains-qa-status">{ready ? "Fixture ready" : "Isolated synthetic fixture"}</AppText>
      <AppButton testID="capital-gains-qa-reset" title="Reset fixture" onPress={reset} />
      <AppButton testID="capital-gains-qa-open" title="Open report"
        onPress={() => router.push({ pathname: "/capital-gains-qa", params: { token, page: "report" } })} />
    </ScreenContainer>
  );
}

export default function CapitalGainsQa() {
  const params = useLocalSearchParams<{ token?: string; page?: string }>();
  if (!canUseVisualQaHarness({ token: params.token })) return <ScreenContainer><AppText>Unavailable</AppText></ScreenContainer>;
  return <EnabledQa key={params.page ?? "config"} page={params.page} />;
}
