import { autoBackupFailureCopy, autoBackupHealth, type AutoBackupKeep } from "@/src/domain/autoBackup";
import { backupPassphraseProblem } from "@/src/domain/encryptedBackup";
import type { AutoBackupView } from "@/src/services/backup/autoBackup";

/** "30 Nov 2026, 2:05 pm" on this phone's clock. */
export function formatAutoBackupTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "an unknown time";
  const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(date);
  const time = new Intl.DateTimeFormat("en-IN", { timeStyle: "short" }).format(date);
  return `${day}, ${time}`;
}

export const keepLabel = (keep: AutoBackupKeep) => `${keep} days`;

/** What the automatic backup screen and the Settings row say (#899). */
export function autoBackupStatus(settings: AutoBackupView["settings"]) {
  const health = autoBackupHealth(settings);
  switch (health.kind) {
    case "off":
      return { kind: "off" as const, rowMeta: "Off", title: "Automatic backup is off" };
    case "pending":
      return { kind: "pending" as const, rowMeta: `On · ${settings?.folderLabel ?? ""}`, title: "Waiting for the first automatic backup" };
    case "ok":
      return {
        kind: "ok" as const,
        rowMeta: `On · last ${formatAutoBackupTime(health.lastSuccessAt)}`,
        title: `Last automatic backup: ${formatAutoBackupTime(health.lastSuccessAt)}`,
      };
    case "failing": {
      const copy = autoBackupFailureCopy[health.failure.kind];
      return {
        kind: "failing" as const,
        rowMeta: "Needs attention",
        title: "Automatic backup failed",
        message: copy.message,
        fix: copy.fix,
        failedAt: formatAutoBackupTime(health.failure.at),
        lastSuccess: health.lastSuccessAt ? formatAutoBackupTime(health.lastSuccessAt) : undefined,
      };
    }
  }
}

/** The first problem with the set-up form, or undefined when it can turn on. */
export function autoBackupSetupProblem(input: { folderChosen: boolean; passphrase: string; confirmation: string }) {
  if (!input.folderChosen) return "Choose a folder for the backups.";
  const problem = backupPassphraseProblem(input.passphrase);
  if (problem) return problem;
  if (input.passphrase !== input.confirmation) return "The passphrases don't match.";
  return undefined;
}
