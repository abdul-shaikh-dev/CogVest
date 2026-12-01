import { isQaHarnessEnabled } from "@/src/testing/qaHarness";

import type { QuoteFetcher } from "./types";
import { getDefaultFetcher, yahooChartBaseUrl } from "./utils";

/**
 * A test-only switch that makes Yahoo's price requests fail (#906), so the
 * exchange fallback can be checked on a phone. It is held in memory only, and
 * takes effect only where QA harness routes may run: development builds and
 * the local E2E build. A release build never blocks anything.
 */
let yahooBlocked = false;

export function setYahooBlockedForQa(blocked: boolean) {
  yahooBlocked = blocked;
}

export function isYahooBlockedForQa(harnessEnabled = isQaHarnessEnabled()) {
  return harnessEnabled && yahooBlocked;
}

export function blockYahooFetcher(fetcher: QuoteFetcher): QuoteFetcher {
  return (input, init) =>
    String(input).startsWith(yahooChartBaseUrl)
      ? Promise.reject(new Error("Yahoo blocked by the QA switch."))
      : fetcher(input, init);
}

/** The fetcher for a price refresh: undefined (the default) unless the QA switch is on. */
export function qaRefreshFetcher(harnessEnabled = isQaHarnessEnabled()): QuoteFetcher | undefined {
  return isYahooBlockedForQa(harnessEnabled) ? blockYahooFetcher(getDefaultFetcher()) : undefined;
}
