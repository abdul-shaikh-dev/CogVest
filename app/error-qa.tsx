import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { AppButton, AppText } from "@/src/components/common";
import { canUseVisualQaHarness } from "@/src/testing/visualQaSeed";

function Thrower(): never {
  throw new Error("Test error from the QA screen");
}

/** QA builds only: throws during render so the error screen and log can be tested (#903). */
export default function ErrorQaRoute() {
  const { token } = useLocalSearchParams<{ token?: string }>();
  const [armed, setArmed] = useState(false);
  if (!canUseVisualQaHarness({ token })) {
    return <AppText testID="error-qa-blocked">Error QA is unavailable.</AppText>;
  }
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={{ flex: 1, gap: 16, padding: 24, paddingTop: 64 }}>
        <AppText>Synthetic test only. The button throws during render.</AppText>
        <AppButton onPress={() => setArmed(true)} testID="error-qa-throw" title="Throw a test error" />
        {armed ? <Thrower /> : null}
      </View>
    </>
  );
}
