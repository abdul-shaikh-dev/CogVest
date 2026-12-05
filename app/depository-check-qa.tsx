import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { createMMKV } from "react-native-mmkv";

import { AppButton, AppText, ScreenContainer } from "@/src/components/common";
import { parseCdslStatement } from "@/src/domain/depositoryStatement/cdslCas";
import { DepositoryCheckScreen } from "@/src/features/depositoryCheck";
import { CasPdfExtractionError } from "@/src/services/import-export/casPdfExtraction";
import { createMmkvJsonStorage } from "@/src/services/storage";
import { createPortfolioStore } from "@/src/store";
import { cdslStatementFixtureText } from "@/src/testing/cdslStatementFixture";
import { canUseVisualQaHarness } from "@/src/testing/visualQaSeed";

// The synthetic CDSL statement (#952) against an isolated store with one
// difference, one holding missing, and one holding saved without its ISIN.
const now = new Date("2026-11-30T12:00:00");
const token = "cogvest-local-visual-qa";

let sharedStore: ReturnType<typeof createPortfolioStore> | undefined;
function qaStore() {
  sharedStore ??= createPortfolioStore({ storage: createMmkvJsonStorage(createMMKV({ id: "depository-check-qa" })), now: () => now });
  return sharedStore;
}

async function readFixture({ password }: { password: string }) {
  if (!password) throw new CasPdfExtractionError("passwordRequired", "QA fixture: password required");
  return parseCdslStatement(cdslStatementFixtureText);
}

function EnabledQa({ page }: { page?: string }) {
  const store = qaStore();
  const [ready, setReady] = useState(false);
  if (page === "check") {
    return (
      <DepositoryCheckScreen
        onAddHolding={(prefill) => router.push({ pathname: "/add-holding", params: prefill })}
        onBack={() => router.back()}
        onOpenHolding={() => undefined}
        pickFile={async () => ({ name: "synthetic-cdsl-statement.pdf", size: 1, uri: "file:///qa/synthetic-cdsl-statement.pdf" })}
        readStatement={readFixture}
        store={store}
      />
    );
  }
  function reset() {
    const state = store.getState();
    store.setState({ assets: [], cashEntries: [], distributionCoverage: [], distributions: [], openingPositions: [], trades: [] });
    state.clearQuoteCache();
    state.updatePreferences({ hasCompletedOnboarding: true, maskWealthValues: false, displayMode: "standard" });
    const add = (id: string, name: string, quantity: number, isin?: string, fund = false) => {
      state.addAsset({ id, name, symbol: id.toUpperCase(), ticker: fund ? id.toUpperCase() : `${id.toUpperCase()}.NS`,
        currency: "INR", assetClass: fund ? "etf" : "stock", ...(fund ? { instrumentType: "mutualFund" as const } : { exchange: "NSE" as const }),
        ...(isin ? { isin } : {}) });
      state.addTrade({ id: `${id}-buy`, assetId: id, type: "buy", date: "2025-04-02", quantity, pricePerUnit: 100, totalValue: quantity * 100 });
    };
    add("dcqa-ind", "Synthetic Industries", 50, "INE000S01010");
    // 50 short of the statement's 1,250.
    add("dcqa-power", "Sample Power", 1200, "INE000P02020");
    // Saved without an ISIN: shows on both sides until linked.
    add("dcqa-motors", "Sample Motors", 10);
    add("dcqa-flexi", "Sample Flexi Cap Fund", 1000.5, "INF000F01CD2", true);
    add("dcqa-liquid", "Sample Liquid Fund", 10.25, "INF000L01EF3", true);
    add("dcqa-us", "Sample US Equity FoF", 300, "INF000U01GH4", true);
    // The ETF (INF000N01AB1) is missing from CogVest.
    setReady(true);
  }
  return (
    <ScreenContainer scroll>
      <AppText variant="title">Statement check QA</AppText>
      <AppText testID="depository-check-qa-status">{ready ? "Fixture ready" : "Isolated synthetic fixture"}</AppText>
      <AppButton testID="depository-check-qa-reset" title="Reset fixture" onPress={reset} />
      <AppButton testID="depository-check-qa-open" title="Open check"
        onPress={() => router.push({ pathname: "/depository-check-qa", params: { token, page: "check" } })} />
    </ScreenContainer>
  );
}

export default function DepositoryCheckQa() {
  const params = useLocalSearchParams<{ token?: string; page?: string }>();
  if (!canUseVisualQaHarness({ token: params.token })) return <ScreenContainer><AppText>Unavailable</AppText></ScreenContainer>;
  return <EnabledQa key={params.page ?? "config"} page={params.page} />;
}
