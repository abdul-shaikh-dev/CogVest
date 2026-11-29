import { router } from "expo-router";

import { DashboardScreen as DashboardFeatureScreen } from "@/src/features/dashboard";
import { useQuickSetupSession } from "@/src/features/quickSetup";
import { getAutoBackupStore } from "@/src/services/backup/autoBackupRuntime";
import { getBackupStatusStore } from "@/src/services/backup/backupStatus";
import { getAppLockStore } from "@/src/services/security/appLock";

export default function DashboardScreen() {
  const quickSetup = useQuickSetupSession();

  return (
    <DashboardFeatureScreen
      appLockStore={getAppLockStore()}
      autoBackupStore={getAutoBackupStore()}
      backupStatusStore={getBackupStatusStore()}
      onOpenInsight={(kind) => router.push({ pathname: "/insight", params: { kind } })}
      onReviewPayouts={(assetId) => router.push({ pathname: "/payouts", params: { assetId } })}
      onConfirmPayouts={() => router.push("/payout-coverage")}
      onSetBasis={() => router.push("/measurement-basis")}
      onOpenSipDue={() => router.push("/sip-due")}
      onAddTrade={() => {
        router.push("/add-holding");
      }}
      onOpenHoldings={() => {
        router.navigate("/(tabs)/holdings");
      }}
      onOpenEpf={() => {
        router.navigate({ pathname: "/(tabs)/holdings", params: { destination: "epf" } });
      }}
      onOpenProgress={() => {
        router.navigate("/(tabs)/progress");
      }}
      onQuickSetup={() => {
        router.navigate({ pathname: "/(tabs)/holdings", params: { openAddMenu: "true" } });
      }}
      quickSetupSavedCount={quickSetup.session?.items.length ?? 0}
    />
  );
}
