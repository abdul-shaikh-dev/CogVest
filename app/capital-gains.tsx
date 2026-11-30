import { router } from "expo-router";

import { CapitalGainsScreen } from "@/src/features/capitalGains/CapitalGainsScreen";
import { useFocusedBackHandler } from "@/src/hooks";

function close() {
  if (router.canGoBack()) router.back();
  else router.replace("/(tabs)/holdings");
}

export default function CapitalGainsRoute() {
  useFocusedBackHandler(close);
  return <CapitalGainsScreen onClose={close} />;
}
