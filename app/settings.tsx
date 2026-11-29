import { SettingsScreen as SettingsFeatureScreen } from "@/src/features/settings";
import { getAutoBackupStore } from "@/src/services/backup/autoBackupRuntime";
import { getBackupStatusStore } from "@/src/services/backup/backupStatus";
import { getAppLockStore } from "@/src/services/security/appLock";

export default function SettingsScreen() {
  return <SettingsFeatureScreen appLockStore={getAppLockStore()} autoBackupStore={getAutoBackupStore()} backupStatusStore={getBackupStatusStore()} />;
}
