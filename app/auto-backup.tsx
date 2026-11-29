import { router } from "expo-router";

import { AutoBackupScreen } from "@/src/features/backup/AutoBackupScreen";
import { getAutoBackupStore } from "@/src/services/backup/autoBackupRuntime";

export default function AutoBackupRoute() {
  return (
    <AutoBackupScreen
      onBack={() => {
        if (router.canGoBack()) router.back();
        else router.replace("/(tabs)/settings");
      }}
      store={getAutoBackupStore()}
    />
  );
}
