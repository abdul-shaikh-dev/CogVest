import { router, useLocalSearchParams } from "expo-router";
import { useIsFocused } from "expo-router/react-navigation";

import { AddOpeningPositionForm } from "@/src/features/openingPositions";
import {
  canUseVisualQaHarness,
  visualQaAssetLookupResults,
  resolveVisualQaQuote,
} from "@/src/testing/visualQaSeed";

export default function AddHoldingScreen() {
  const isFocused = useIsFocused();
  const params = useLocalSearchParams<{
    isin?: string;
    quantity?: string;
    query?: string;
    token?: string;
    visualQaState?: string;
  }>();
  const canUseVisualQaState = canUseVisualQaHarness({
    token: params.token,
  });
  const visualQaState = canUseVisualQaState ? params.visualQaState : undefined;

  return (
    <AddOpeningPositionForm
      hardwareBackEnabled={isFocused}
      initialVisualQaState={
        visualQaState === "review" ? "review" : undefined
      }
      onCancel={() => router.canGoBack() ? router.back() : router.replace("/(tabs)/holdings")}
      onAddPpfAccount={(legacy) =>
        router.replace({
          pathname: "/ppf-account",
          params: legacy
            ? {
                ...(legacy.assetId ? { legacyAssetId: legacy.assetId } : {}),
                ...(legacy.name ? { legacyName: legacy.name } : {}),
              }
            : {},
        })
      }
      onComplete={() => router.replace("/(tabs)/holdings")}
      prefill={
        params.query || params.quantity || params.isin
          ? { isin: params.isin, quantity: params.quantity, query: params.query }
          : undefined
      }
      resolveQuote={
        visualQaState === "lookup"
          ? async ({ asset }) => resolveVisualQaQuote(asset)
          : undefined
      }
      searchAssetLookupResults={
        visualQaState === "lookup"
          ? async () => ({ failures: [], results: visualQaAssetLookupResults })
          : visualQaState === "lookup-failure"
            ? async () => ({ failures: ["Provider unavailable"], results: [] })
          : undefined
      }
    />
  );
}
