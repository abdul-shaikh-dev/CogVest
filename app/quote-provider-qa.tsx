import { Stack, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { AppButton, AppText } from "@/src/components/common";
import { isYahooBlockedForQa, setYahooBlockedForQa } from "@/src/services/quotes/qaProviderSwitch";
import { canUseVisualQaHarness } from "@/src/testing/visualQaSeed";

/**
 * QA builds only: blocks Yahoo's price requests for this app session, so the
 * NSE and BSE closing-price fallback can be checked on a phone (#906).
 */
export default function QuoteProviderQaRoute() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const [blocked, setBlocked] = useState(() => isYahooBlockedForQa());
  if (!canUseVisualQaHarness({ token })) {
    return <AppText testID="quote-provider-qa-blocked">Price source QA is unavailable.</AppText>;
  }
  const toggle = (next: boolean) => {
    setYahooBlockedForQa(next);
    setBlocked(isYahooBlockedForQa());
  };
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={{ flex: 1, gap: 16, padding: 24, paddingTop: 64 }}>
        <AppText>Test only. Blocks Yahoo price requests until the app restarts.</AppText>
        <AppText testID="quote-provider-qa-state" weight="bold">
          {blocked ? "Yahoo is blocked." : "Yahoo is allowed."}
        </AppText>
        <AppButton onPress={() => toggle(true)} testID="quote-provider-qa-block" title="Block Yahoo" />
        <AppButton onPress={() => toggle(false)} testID="quote-provider-qa-allow" title="Allow Yahoo" />
        <AppButton onPress={() => router.replace("/")} testID="quote-provider-qa-done" title="Go to Dashboard" />
      </View>
    </>
  );
}
