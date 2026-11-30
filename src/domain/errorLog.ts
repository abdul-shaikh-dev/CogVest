/**
 * The on-phone error log (#903). It keeps the last few unexpected errors so a
 * problem can be investigated, and nothing leaves the phone unless the user
 * shares it. Entries never hold portfolio data:
 *
 * - every string found in the user's records (names, symbols, notes, IDs) is
 *   replaced in the message and the stack,
 * - every number in the message is replaced, so no amount survives,
 * - only the stack's frame lines are kept, not the message it repeats,
 * - a thrown value that isn't an Error is recorded by type only, and
 * - the screen is its path without query parameters.
 */

export type ErrorLogKind = "crash" | "screen" | "promise" | "background";

export type ErrorLogEntry = {
  id: string;
  at: string;
  kind: ErrorLogKind;
  /** The background job that failed, such as "Quote refresh". */
  job?: string;
  name: string;
  message: string;
  stack: string[];
  screen: string | null;
  appVersion: string;
  fatal: boolean;
};

export type ErrorLog = { version: 1; entries: ErrorLogEntry[] };

export const errorLogMaxEntries = 50;
export const errorLogMaxMessageLength = 300;
export const errorLogMaxFrames = 25;
export const errorLogMaxFrameLength = 200;
const maxNameLength = 60;
const maxJobLength = 60;
const maxScreenLength = 120;
/** Single characters say nothing about the user. Two-character values, such as a symbol, go only as whole words. */
const minSensitiveLength = 2;
const shortSensitiveLength = 3;
/** Large enough for a lifetime of records; a walk that stops short withholds the message instead. */
export const errorLogMaxWalkNodes = 2_000_000;

const kinds = new Set<ErrorLogKind>(["crash", "screen", "promise", "background"]);
const redacted = "[redacted]";

export const emptyErrorLog = (): ErrorLog => ({ version: 1, entries: [] });

/**
 * Every string value in the user's records, longest first, for redaction.
 * Keys are not collected: they are field names from the code, not data.
 * Throws when the records are too large to walk completely, so the caller
 * withholds the message rather than redacting against part of them.
 */
export function collectSensitiveStrings(records: unknown, maxNodes = errorLogMaxWalkNodes): string[] {
  const found = new Set<string>();
  const seen = new Set<object>();
  const stack: unknown[] = [records];
  let visited = 0;
  while (stack.length > 0) {
    if (visited >= maxNodes) throw new Error("The records are too large to check completely.");
    const value = stack.pop();
    visited += 1;
    if (typeof value === "string") {
      const text = value.trim();
      if (text.length >= minSensitiveLength) found.add(text);
    } else if (value && typeof value === "object" && !seen.has(value)) {
      seen.add(value);
      for (const child of Array.isArray(value) ? value : Object.values(value)) {
        if (typeof child !== "function") stack.push(child);
      }
    }
  }
  return [...found].sort((left, right) => right.length - left.length);
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

/**
 * Replaces the records' strings. In a message any occurrence goes; in a stack
 * frame, which is the app's own code, only whole words, so a short value can't
 * cut a function name in half.
 */
function redactStrings(text: string, sensitive: readonly string[], wholeWords = false) {
  let result = text;
  for (const value of sensitive) {
    if (result.length === 0) break;
    if (!result.toLowerCase().includes(value.toLowerCase())) continue;
    result = wholeWords || value.length < shortSensitiveLength
      ? result.replace(new RegExp(`(^|[^A-Za-z0-9_$])${escapeRegExp(value)}(?=[^A-Za-z0-9_$]|$)`, "gi"), `$1${redacted}`)
      : result.replace(new RegExp(escapeRegExp(value), "gi"), redacted);
  }
  return result;
}

const truncate = (text: string, length: number) => (text.length > length ? `${text.slice(0, length - 1)}…` : text);

/** An error message with the records' strings and every number removed. */
export function redactErrorMessage(message: string, sensitive: readonly string[]) {
  // Addresses can name a folder or a ticker (a backup folder, a quote URL).
  const withoutUris = message.replace(/\b[a-z][a-z\d+.-]*:\/\/\S+/giu, "[address]");
  const withoutStrings = redactStrings(withoutUris, sensitive);
  // Digits with their separators: amounts, quantities, dates and IDs alike.
  const withoutNumbers = withoutStrings.replace(/\d[\d,._:/-]*/gu, "#");
  return truncate(withoutNumbers.replace(/\s+/gu, " ").trim(), errorLogMaxMessageLength);
}

/**
 * The frame lines of a stack, each redacted of the records' strings. The
 * first line repeats the message, so it is dropped. Line and column numbers
 * stay: they point into the app's own code, not the user's data.
 */
export function redactStackFrames(stack: string | undefined, sensitive: readonly string[]) {
  if (!stack) return [];
  return stack
    .split("\n")
    .map((line) => line.trim())
    // V8 and Hermes write "at fn (file:1:2)"; JavaScriptCore writes "fn@file:1:2".
    .filter((line) => /^at\s/u.test(line) || /^[\w$.<>]*@\S+:\d+/u.test(line))
    .slice(0, errorLogMaxFrames)
    .map((line) => truncate(redactStrings(line, sensitive, true), errorLogMaxFrameLength));
}

/** A route path without its query or fragment, which can carry record IDs. */
export function errorLogScreen(path: string | null | undefined, sensitive: readonly string[]) {
  if (!path) return null;
  const pathname = path.split(/[?#]/u)[0];
  return pathname ? truncate(redactStrings(pathname, sensitive), maxScreenLength) : null;
}

/** Name, message and stack of a thrown value. A value that isn't an Error is described by its type only. */
export function describeThrown(error: unknown): { name: string; message: string; stack?: string } {
  if (error instanceof Error) {
    return { name: error.name || "Error", message: error.message ?? "", stack: error.stack };
  }
  if (typeof error === "string") return { name: "Thrown text", message: error };
  if (error === null || error === undefined) return { name: "Thrown value", message: String(error) };
  const type = typeof error === "object" ? (error.constructor?.name || "Object") : typeof error;
  // The value itself could hold anything, so it is not written down.
  return { name: "Thrown value", message: `A ${type} value was thrown.` };
}

export function createErrorLogEntry({
  appVersion, at, error, fatal = false, id, job, kind, screen, sensitive,
}: {
  appVersion: string;
  at: string;
  error: unknown;
  fatal?: boolean;
  id: string;
  job?: string;
  kind: ErrorLogKind;
  screen?: string | null;
  sensitive: readonly string[];
}): ErrorLogEntry {
  const thrown = describeThrown(error);
  return {
    id,
    at,
    kind,
    ...(job ? { job: truncate(job, maxJobLength) } : {}),
    // A custom error name could be built from data too.
    name: truncate(redactErrorMessage(thrown.name, sensitive) || "Error", maxNameLength),
    message: redactErrorMessage(thrown.message, sensitive),
    stack: redactStackFrames(thrown.stack, sensitive),
    screen: errorLogScreen(screen, sensitive),
    appVersion: truncate(appVersion, 40),
    fatal,
  };
}

/** Adds an entry, dropping the oldest beyond the limit. */
export function appendErrorLogEntry(log: ErrorLog, entry: ErrorLogEntry, max = errorLogMaxEntries): ErrorLog {
  const entries = [...log.entries, entry];
  return { version: 1, entries: entries.slice(Math.max(0, entries.length - max)) };
}

const isString = (value: unknown, max: number): value is string => typeof value === "string" && value.length <= max;

function parseEntry(value: unknown): ErrorLogEntry | null {
  if (!value || typeof value !== "object") return null;
  const entry = value as Record<string, unknown>;
  if (
    !isString(entry.id, 80) || !isString(entry.at, 40) || !kinds.has(entry.kind as ErrorLogKind) ||
    !isString(entry.name, maxNameLength) || !isString(entry.message, errorLogMaxMessageLength) ||
    !Array.isArray(entry.stack) || entry.stack.length > errorLogMaxFrames ||
    !entry.stack.every((line) => isString(line, errorLogMaxFrameLength)) ||
    !(entry.screen === null || isString(entry.screen, maxScreenLength)) ||
    !isString(entry.appVersion, 40) || typeof entry.fatal !== "boolean" ||
    !(entry.job === undefined || isString(entry.job, maxJobLength))
  ) {
    return null;
  }
  return {
    id: entry.id,
    at: entry.at,
    kind: entry.kind as ErrorLogKind,
    ...(entry.job === undefined ? {} : { job: entry.job as string }),
    name: entry.name,
    message: entry.message,
    stack: entry.stack as string[],
    screen: entry.screen as string | null,
    appVersion: entry.appVersion,
    fatal: entry.fatal,
  };
}

/** A stored log; damaged entries are dropped and an unreadable log is null. */
export function parseErrorLog(value: unknown): ErrorLog | null {
  if (!value || typeof value !== "object") return null;
  const log = value as { version?: unknown; entries?: unknown };
  if (log.version !== 1 || !Array.isArray(log.entries)) return null;
  const entries = log.entries.map(parseEntry).filter((entry): entry is ErrorLogEntry => entry !== null);
  return { version: 1, entries: entries.slice(-errorLogMaxEntries) };
}

const kindLabels: Record<ErrorLogKind, string> = {
  background: "Background job failed",
  crash: "App error",
  promise: "Unhandled async error",
  screen: "Screen error",
};

export const errorLogKindLabel = (entry: ErrorLogEntry) => (entry.job ? `${entry.job} failed` : kindLabels[entry.kind]);

/** Plain text for sharing, newest first. */
export function formatErrorLogText(entries: readonly ErrorLogEntry[]) {
  const header = "CogVest error log. Amounts, names, symbols and notes are removed.";
  if (entries.length === 0) return `${header}\n\nNo errors recorded.`;
  const blocks = [...entries].reverse().map((entry) => [
    `${entry.at} · ${errorLogKindLabel(entry)}${entry.fatal ? " · fatal" : ""}`,
    `${entry.name}: ${entry.message}`,
    `Screen: ${entry.screen ?? "unknown"} · App ${entry.appVersion}`,
    ...entry.stack.map((line) => `  ${line}`),
  ].join("\n"));
  return [header, ...blocks].join("\n\n");
}
