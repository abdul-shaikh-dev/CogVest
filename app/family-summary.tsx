import { router } from "expo-router";

import { FamilySummaryScreen } from "@/src/features/familySummary/FamilySummaryScreen";

export default function FamilySummaryRoute() {
  return (
    <FamilySummaryScreen
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace("/(tabs)/settings");
      }}
    />
  );
}
