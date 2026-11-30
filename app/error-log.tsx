import { router } from "expo-router";

import { ErrorLogScreen } from "@/src/features/errorLog";
import { getErrorLog } from "@/src/services/errorLog";

export default function ErrorLogRoute() {
  return (
    <ErrorLogScreen
      log={getErrorLog()}
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace("/(tabs)/settings");
      }}
    />
  );
}
