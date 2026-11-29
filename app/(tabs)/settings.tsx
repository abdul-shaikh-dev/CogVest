import { SettingsScreen } from "@/src/features/settings";
import { getAutoBackupStore } from "@/src/services/backup/autoBackupRuntime";
import { getBackupStatusStore } from "@/src/services/backup/backupStatus";
import { getAppLockStore } from "@/src/services/security/appLock";

export default function SettingsTabScreen() {
  return <SettingsScreen appLockStore={getAppLockStore()} autoBackupStore={getAutoBackupStore()} backupStatusStore={getBackupStatusStore()} />;
}
