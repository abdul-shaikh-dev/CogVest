/**
 * Automatic backups (#899).
 *
 * CogVest is the only record of the portfolio, so it can write an encrypted
 * backup to a folder the user picked once, without being asked. These rules
 * are pure: which files are CogVest's automatic backups, which old ones to
 * remove, when the next one is due, and what to tell the user.
 *
 * - One file per day. A later backup on the same day replaces that day's
 *   earlier file, so today's changes are never left unsaved.
 * - The newest `keep` days are kept. Only files whose names match the
 *   automatic pattern are ever removed: manual exports and anything else in
 *   the folder are left alone.
 * - A backup is due when the records changed since the last automatic backup,
 *   or when the last one is a week old even without changes.
 * - After a failure the next attempt waits an hour, so a revoked folder or a
 *   full disk does not retry on every app switch.
 */

export const autoBackupDefaultKeep = 7;
export const autoBackupKeepOptions = [3, 7, 14, 30] as const;
export type AutoBackupKeep = (typeof autoBackupKeepOptions)[number];

/** A backup is written at least this often, even without changes. */
export const autoBackupRefreshDays = 7;
/** Waiting time after a failed attempt before trying again on its own. */
export const autoBackupRetryMinutes = 60;
/** Changes wait this long before a backup while the app stays open. */
export const autoBackupChangeDelayMs = 2 * 60 * 1000;

const dayMs = 24 * 60 * 60 * 1000;
const minuteMs = 60 * 1000;

export type AutoBackupFailureKind =
  /** The folder was removed, or CogVest no longer has access to it. */
  | "folder-access"
  /** Writing the file failed: usually no free space. */
  | "write-failed"
  /** The written file did not read back as written. */
  | "verify-failed"
  /** The saved key could not be used; automatic backup must be set up again. */
  | "key-damaged"
  /** The records could not be packed into a valid backup. */
  | "invalid-backup";

export type AutoBackupFailure = { at: string; kind: AutoBackupFailureKind };

export type AutoBackupState = {
  /** When automatic backup was turned on. */
  enabledAt: string;
  /** Kept days of automatic backup files. */
  keep: AutoBackupKeep;
  lastSuccessAt?: string;
  lastFileName?: string;
  /** `portfolioFingerprint` of the records the last automatic backup saved. */
  fingerprintAtSuccess?: string;
  lastFailure?: AutoBackupFailure;
};

const fileNamePattern = /^CogVest-auto-(\d{4}-\d{2}-\d{2})-(\d{6})-protected\.json$/u;

/** The local calendar date as YYYY-MM-DD. */
export function localDateKey(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** `CogVest-auto-2026-11-30-140512-protected.json`, in local time. */
export function autoBackupFileName(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  const time = `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `CogVest-auto-${localDateKey(date)}-${time}-protected.json`;
}

/** True only for names this feature writes. */
export function isAutoBackupFileName(name: string) {
  return fileNamePattern.test(name);
}

/**
 * The automatic files to remove after `written` was saved: other files from
 * the same day, and whole days beyond the newest `keep`. `written` is never
 * removed, and neither is any name that isn't an automatic backup.
 */
export function autoBackupFilesToRemove(names: readonly string[], written: string, keep: number) {
  const writtenMatch = fileNamePattern.exec(written);
  if (!writtenMatch) return [];
  const writtenDay = writtenMatch[1];
  const automatic = names
    .map((name) => ({ name, match: fileNamePattern.exec(name) }))
    .filter((item): item is { name: string; match: RegExpExecArray } => item.match !== null && item.name !== written);
  const remove = new Set<string>();
  const newestPerDay = new Map<string, string>();
  for (const { name, match } of automatic) {
    const day = match[1];
    if (day === writtenDay) {
      remove.add(name);
      continue;
    }
    const current = newestPerDay.get(day);
    if (current === undefined || name > current) {
      if (current !== undefined) remove.add(current);
      newestPerDay.set(day, name);
    } else {
      remove.add(name);
    }
  }
  // Days newer than the one just written stay (the clock may have moved back).
  const olderDays = [...newestPerDay.keys()].filter((day) => day < writtenDay).sort().reverse();
  const keptOlder = Math.max(0, keep - 1);
  for (const day of olderDays.slice(keptOlder)) remove.add(newestPerDay.get(day) as string);
  return [...remove].sort();
}

export type AutoBackupDueInput = {
  state: AutoBackupState;
  now: Date;
  fingerprint: string;
  recordCount: number;
};

export type AutoBackupDue =
  | { due: false; reason: "no-records" | "up-to-date" | "waiting-after-failure" }
  | { due: true; reason: "first" | "changed" | "refresh" };

export function autoBackupDue({ state, now, fingerprint, recordCount }: AutoBackupDueInput): AutoBackupDue {
  if (recordCount === 0) return { due: false, reason: "no-records" };
  const failedAt = state.lastFailure ? Date.parse(state.lastFailure.at) : Number.NaN;
  const lastSuccess = state.lastSuccessAt ? Date.parse(state.lastSuccessAt) : Number.NaN;
  // A failure newer than the last success waits before the next try.
  if (Number.isFinite(failedAt) && !(lastSuccess > failedAt)
    && now.getTime() - failedAt < autoBackupRetryMinutes * minuteMs && now.getTime() >= failedAt) {
    return { due: false, reason: "waiting-after-failure" };
  }
  if (!Number.isFinite(lastSuccess)) return { due: true, reason: "first" };
  if (state.fingerprintAtSuccess !== fingerprint) return { due: true, reason: "changed" };
  if (now.getTime() - lastSuccess >= autoBackupRefreshDays * dayMs) return { due: true, reason: "refresh" };
  return { due: false, reason: "up-to-date" };
}

export type AutoBackupHealth =
  | { kind: "off" }
  | { kind: "ok"; lastSuccessAt: string; lastFileName?: string }
  | { kind: "pending" }
  | { kind: "failing"; failure: AutoBackupFailure; lastSuccessAt?: string };

/**
 * What the user is told. A failure newer than the last success is reported
 * until a backup succeeds; one that came before it is history.
 */
export function autoBackupHealth(state: AutoBackupState | undefined): AutoBackupHealth {
  if (!state) return { kind: "off" };
  const failedAt = state.lastFailure ? Date.parse(state.lastFailure.at) : Number.NaN;
  const lastSuccess = state.lastSuccessAt ? Date.parse(state.lastSuccessAt) : Number.NaN;
  if (state.lastFailure && Number.isFinite(failedAt) && !(lastSuccess > failedAt)) {
    return { kind: "failing", failure: state.lastFailure, lastSuccessAt: state.lastSuccessAt };
  }
  if (state.lastSuccessAt && Number.isFinite(lastSuccess)) {
    return { kind: "ok", lastSuccessAt: state.lastSuccessAt, lastFileName: state.lastFileName };
  }
  return { kind: "pending" };
}

/** Plain words for each failure, and the one thing that fixes it. */
export const autoBackupFailureCopy: Record<AutoBackupFailureKind, { message: string; fix: "choose-folder" | "retry" | "set-up-again" }> = {
  "folder-access": {
    message: "CogVest can't reach the backup folder. It may have been moved, deleted or its access removed.",
    fix: "choose-folder",
  },
  "write-failed": {
    message: "The backup file couldn't be written. The phone may be out of space.",
    fix: "retry",
  },
  "verify-failed": {
    message: "The backup file didn't read back as written, so it was removed.",
    fix: "retry",
  },
  "key-damaged": {
    message: "The saved backup key can't be used. Turn automatic backup on again with your passphrase.",
    fix: "set-up-again",
  },
  "invalid-backup": {
    message: "Your records couldn't be packed into a valid backup. Your data is unchanged.",
    fix: "retry",
  },
};
