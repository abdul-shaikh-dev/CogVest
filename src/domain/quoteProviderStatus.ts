/**
 * Price source status for Settings (#906): when each source last answered,
 * and its last error. Kept on this phone only, outside the portfolio records
 * and backups. Messages come from CogVest's own provider errors, which name
 * the source and status, never a holding.
 */

export const quoteProviderNames = ["yahoo", "nse", "bse", "amfi", "coingecko"] as const;

export type QuoteProviderStatusName = (typeof quoteProviderNames)[number];

export type QuoteProviderStatusEntry = {
  lastErrorAt?: string;
  lastError?: string;
  lastSuccessAt?: string;
};

export type QuoteProviderStatus = Partial<Record<QuoteProviderStatusName, QuoteProviderStatusEntry>>;

export const quoteProviderLabels: Record<QuoteProviderStatusName, string> = {
  amfi: "AMFI NAV",
  bse: "BSE closing prices",
  coingecko: "CoinGecko",
  nse: "NSE closing prices",
  yahoo: "Yahoo Finance",
};

/** Longest error kept, so a provider's odd message can't grow the record. */
export const quoteProviderErrorMaxLength = 200;

const isIsoTime = (value: unknown): value is string =>
  typeof value === "string" && Number.isFinite(Date.parse(value));

/** Reads a saved status, dropping anything malformed. */
export function parseQuoteProviderStatus(value: unknown): QuoteProviderStatus {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const status: QuoteProviderStatus = {};
  for (const name of quoteProviderNames) {
    const raw = (value as Record<string, unknown>)[name];
    if (!raw || typeof raw !== "object") continue;
    const { lastError, lastErrorAt, lastSuccessAt } = raw as Record<string, unknown>;
    const entry: QuoteProviderStatusEntry = {};
    if (isIsoTime(lastSuccessAt)) entry.lastSuccessAt = lastSuccessAt;
    if (isIsoTime(lastErrorAt) && typeof lastError === "string" && lastError.trim()) {
      entry.lastErrorAt = lastErrorAt;
      entry.lastError = lastError.slice(0, quoteProviderErrorMaxLength);
    }
    if (entry.lastSuccessAt || entry.lastErrorAt) status[name] = entry;
  }
  return status;
}

/** Adds one refresh's outcomes. A source not asked keeps what it had. */
export function applyQuoteProviderOutcomes(
  status: QuoteProviderStatus,
  outcomes: Partial<Record<QuoteProviderStatusName, { error?: string; succeeded: boolean }>>,
  at: string,
): QuoteProviderStatus {
  const next: QuoteProviderStatus = { ...status };
  for (const name of quoteProviderNames) {
    const outcome = outcomes[name];
    if (!outcome) continue;
    const entry: QuoteProviderStatusEntry = { ...next[name] };
    if (outcome.succeeded) entry.lastSuccessAt = at;
    if (outcome.error) {
      entry.lastErrorAt = at;
      entry.lastError = outcome.error.slice(0, quoteProviderErrorMaxLength);
    }
    next[name] = entry;
  }
  return next;
}

/** Rows for Settings, in source order: only sources CogVest has asked. */
export function quoteProviderStatusRows(status: QuoteProviderStatus) {
  return quoteProviderNames.flatMap((name) => {
    const entry = status[name];
    if (!entry) return [];
    // The error matters only when it is newer than the last success.
    const failingNow = Boolean(entry.lastErrorAt) &&
      (!entry.lastSuccessAt || Date.parse(entry.lastErrorAt!) > Date.parse(entry.lastSuccessAt));
    return [{
      failingNow,
      label: quoteProviderLabels[name],
      lastError: entry.lastError,
      lastErrorAt: entry.lastErrorAt,
      lastSuccessAt: entry.lastSuccessAt,
      name,
    }];
  });
}
