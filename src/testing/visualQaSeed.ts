import type { StoreApi } from "zustand/vanilla";

import { buildGeneratedMonthEndSnapshot, getPreviousCompletedMonth } from "@/src/domain/calculations/monthEndSnapshots";
import type { AssetLookupResult } from "@/src/services/assetLookup";
import type { QuoteResult } from "@/src/services/quotes";
import type { PortfolioStoreState } from "@/src/store";
import {
  historicalQuoteCacheKey,
  type Asset,
  type CashEntry,
  type HistoricalQuote,
  type HistoricalQuoteCache,
  type MonthlySnapshot,
  type OpeningPosition,
  type Quote,
} from "@/src/types";

import { isQaHarnessEnabled } from "./qaHarness";

export const visualQaSeedToken = "cogvest-local-visual-qa";
let visualQaSessionActive = false;

export function isVisualQaSessionActive() {
  return visualQaSessionActive;
}

export function canUseVisualQaHarness({
  enabled = isQaHarnessEnabled(),
  token,
}: {
  enabled?: boolean;
  token?: string;
}) {
  return enabled && token === visualQaSeedToken;
}

export const visualQaAssets: Asset[] = [
  {
    assetClass: "stock",
    currency: "INR",
    exchange: "NSE",
    id: "visual-qa-asset-hdfc",
    instrumentType: "stock",
    isin: "INE040A01034",
    name: "HDFC Bank",
    quoteSourceId: "HDFCBANK.NS",
    sectorType: "financialServices",
    symbol: "HDFCBANK",
    ticker: "HDFCBANK.NS",
  },
  {
    assetClass: "etf",
    currency: "INR",
    exchange: "NSE",
    id: "visual-qa-asset-niftybees",
    instrumentType: "etf",
    isin: "INF204KB14I2",
    name: "Nifty 50 ETF",
    quoteSourceId: "NIFTYBEES.NS",
    sectorType: "diversified",
    symbol: "NIFTYBEES",
    ticker: "NIFTYBEES.NS",
  },
  {
    assetClass: "debt",
    currency: "INR",
    exchange: "NSE",
    id: "visual-qa-asset-sgb",
    instrumentType: "bond",
    name: "Sovereign Gold Bond",
    quoteSourceId: "SGBJUN30.NS",
    sectorType: "fixedIncome",
    symbol: "SGBJUN30",
    ticker: "SGBJUN30.NS",
  },
  {
    assetClass: "crypto",
    currency: "INR",
    exchange: "CRYPTO",
    id: "visual-qa-asset-bitcoin",
    instrumentType: "crypto",
    name: "Bitcoin",
    quoteSourceId: "bitcoin",
    sectorType: "digitalAsset",
    symbol: "BTC",
    ticker: "bitcoin",
  },
  {
    assetClass: "debt",
    currency: "INR",
    id: "visual-qa-asset-sample-fund",
    instrumentType: "mutualFund",
    isin: "INF000000001",
    name: "Sample Equity Fund",
    sectorType: "diversified",
    symbol: "SAMPLEFUND",
    ticker: "SAMPLEFUND",
  },
];

export const visualQaOpeningPositions: OpeningPosition[] = [
  {
    assetId: "visual-qa-asset-hdfc",
    averageCostPrice: 1450,
    conviction: 4,
    currentPrice: 1678.25,
    date: "2024-04-15T00:00:00.000Z",
    id: "visual-qa-opening-hdfc",
    notes: "Core banking allocation",
    quantity: 25,
  },
  {
    assetId: "visual-qa-asset-niftybees",
    averageCostPrice: 244.2,
    currentPrice: 255.32,
    date: "2025-02-03T00:00:00.000Z",
    id: "visual-qa-opening-niftybees",
    notes: "Index fund exposure",
    quantity: 198,
  },
  {
    assetId: "visual-qa-asset-sgb",
    averageCostPrice: 5295,
    currentPrice: 5711,
    date: "2025-09-10T00:00:00.000Z",
    id: "visual-qa-opening-sgb",
    notes: "Debt and gold hedge",
    quantity: 10,
  },
  {
    assetId: "visual-qa-asset-bitcoin",
    averageCostPrice: 1100000,
    currentPrice: 1390400,
    date: "2026-01-20T00:00:00.000Z",
    id: "visual-qa-opening-bitcoin",
    notes: "Small crypto sleeve",
    quantity: 1,
  },
];

export const visualQaCashEntries: CashEntry[] = [
  {
    amount: 70000,
    date: "2026-05-03T00:00:00.000Z",
    id: "visual-qa-cash-salary",
    label: "Salary added",
    purpose: "capitalContribution",
    type: "addition",
  },
  {
    amount: 15000,
    date: "2026-05-08T00:00:00.000Z",
    id: "visual-qa-cash-sip-index",
    label: "SIP transfer - Index Fund",
    purpose: "purchaseFunding",
    type: "withdrawal",
  },
  {
    amount: 10000,
    date: "2026-05-16T00:00:00.000Z",
    id: "visual-qa-cash-emergency",
    label: "Emergency fund top-up",
    purpose: "capitalContribution",
    type: "addition",
  },
  {
    amount: 15000,
    date: "2026-05-22T00:00:00.000Z",
    id: "visual-qa-cash-sip-large-cap",
    label: "SIP transfer - Large Cap",
    purpose: "purchaseFunding",
    type: "withdrawal",
  },
];

export const visualQaMonthlySnapshots: MonthlySnapshot[] = [
  {
    cashValue: 230000,
    cryptoValue: 104000,
    debtValue: 238000,
    equityValue: 868000,
    id: "visual-qa-snapshot-2025-11",
    investedValue: 1240000,
    month: "2025-11",
    monthlyInvestment: 58000,
    notes: "November warm-up trend seed",
    performanceBasis: {
      netExternalFlow: 58000,
      status: "complete",
      warnings: [],
      weightedExternalFlow: 29000,
    },
    portfolioValue: 1440000,
  },
  {
    cashValue: 232000,
    cryptoValue: 110000,
    debtValue: 248000,
    equityValue: 910000,
    id: "visual-qa-snapshot-2025-12",
    investedValue: 1300000,
    month: "2025-12",
    monthlyInvestment: 62000,
    notes: "December opening trend seed",
    performanceBasis: {
      netExternalFlow: 62000,
      status: "complete",
      warnings: [],
      weightedExternalFlow: 31000,
    },
    portfolioValue: 1500000,
  },
  {
    cashValue: 256000,
    cryptoValue: 112000,
    debtValue: 260000,
    equityValue: 952000,
    id: "visual-qa-snapshot-2026-01",
    investedValue: 1375000,
    month: "2026-01",
    monthlyInvestment: 70000,
    notes: "January steady contribution",
    performanceBasis: {
      netExternalFlow: 70000,
      status: "complete",
      warnings: [],
      weightedExternalFlow: 35000,
    },
    portfolioValue: 1580000,
  },
  {
    cashValue: 301000,
    cryptoValue: 115000,
    debtValue: 274000,
    equityValue: 995000,
    id: "visual-qa-snapshot-2026-02",
    investedValue: 1460000,
    month: "2026-02",
    monthlyInvestment: 76000,
    notes: "February market lift",
    performanceBasis: {
      netExternalFlow: 76000,
      status: "complete",
      warnings: [],
      weightedExternalFlow: 38000,
    },
    portfolioValue: 1685000,
  },
  {
    cashValue: 351000,
    cryptoValue: 118000,
    debtValue: 286000,
    equityValue: 1035000,
    id: "visual-qa-snapshot-2026-03",
    investedValue: 1555000,
    month: "2026-03",
    monthlyInvestment: 85000,
    notes: "March baseline",
    performanceBasis: {
      netExternalFlow: 85000,
      status: "complete",
      warnings: [],
      weightedExternalFlow: 42500,
    },
    portfolioValue: 1790000,
  },
  {
    cashValue: 311450,
    cryptoValue: 121000,
    debtValue: 310000,
    equityValue: 1187000,
    id: "visual-qa-snapshot-2026-04",
    investedValue: 1676000,
    month: "2026-04",
    monthlyInvestment: 121000,
    notes: "April allocation lift",
    performanceBasis: {
      netExternalFlow: 121000,
      status: "complete",
      warnings: [],
      weightedExternalFlow: 60500,
    },
    portfolioValue: 1929450,
  },
  {
    cashValue: 300450,
    cryptoValue: 120000,
    debtValue: 322000,
    equityValue: 1245000,
    id: "visual-qa-snapshot-2026-05",
    investedValue: 1721000,
    month: "2026-05",
    monthlyInvestment: 45000,
    notes: "May parity seed",
    performanceBasis: {
      netExternalFlow: 45000,
      status: "complete",
      warnings: [],
      weightedExternalFlow: 22500,
    },
    portfolioValue: 1987450,
  },
];

export const visualQaQuotes: Quote[] = [
  {
    asOf: "2026-05-29T10:15:00.000Z",
    assetId: "visual-qa-asset-hdfc",
    currency: "INR",
    dayChangeAbs: 18.15,
    dayChangePct: 1.09,
    price: 1678.25,
    source: "yahoo",
  },
  {
    asOf: "2026-05-29T10:15:00.000Z",
    assetId: "visual-qa-asset-niftybees",
    currency: "INR",
    dayChangeAbs: 6.45,
    dayChangePct: 2.59,
    price: 255.32,
    source: "yahoo",
  },
  {
    asOf: "2026-05-29T10:15:00.000Z",
    assetId: "visual-qa-asset-sgb",
    currency: "INR",
    dayChangeAbs: 4.6,
    dayChangePct: 0.08,
    price: 5711,
    source: "manual",
  },
  {
    asOf: "2026-05-29T10:15:00.000Z",
    assetId: "visual-qa-asset-bitcoin",
    currency: "INR",
    dayChangeAbs: -8500,
    dayChangePct: -0.61,
    price: 1390400,
    source: "coingecko",
  },
];

export const visualQaAssetLookupResults: AssetLookupResult[] = [
  {
    assetClass: "stock",
    currency: "INR",
    exchange: "NSE",
    id: "visual-qa-lookup-tcs",
    instrumentType: "stock",
    instrumentTypeConfidence: "inferred",
    metadataReviewMessage: "Sector needs review. Yahoo did not provide a sector.",
    name: "Tata Consultancy Services",
    provider: "yahoo",
    quoteSourceId: "TCS.NS",
    sectorType: "other",
    sectorTypeConfidence: "reviewRequired",
    sourceLabel: "Visual QA seed",
    symbol: "TCS",
    ticker: "TCS.NS",
  },
  {
    assetClass: "stock",
    currency: "INR",
    exchange: "NSE",
    id: "visual-qa-lookup-hdfc",
    instrumentType: "stock",
    instrumentTypeConfidence: "inferred",
    metadataReviewMessage: "Sector needs review. Yahoo did not provide a sector.",
    name: "HDFC Bank",
    provider: "yahoo",
    quoteSourceId: "HDFCBANK.NS",
    sectorType: "other",
    sectorTypeConfidence: "reviewRequired",
    sourceLabel: "Visual QA seed",
    symbol: "HDFCBANK",
    ticker: "HDFCBANK.NS",
  },
  {
    assetClass: "etf",
    currency: "INR",
    exchange: "NSE",
    id: "visual-qa-lookup-niftybees",
    instrumentType: "etf",
    instrumentTypeConfidence: "inferred",
    metadataReviewMessage: "Provider details look ready. Confirm before saving.",
    name: "Nifty 50 ETF",
    provider: "yahoo",
    quoteSourceId: "NIFTYBEES.NS",
    sectorType: "diversified",
    sectorTypeConfidence: "inferred",
    sourceLabel: "Visual QA seed",
    symbol: "NIFTYBEES",
    ticker: "NIFTYBEES.NS",
  },
];

export function resolveVisualQaQuote(asset: Asset): QuoteResult {
  const fixtureAsset = visualQaAssets.find(
    (candidate) => candidate.quoteSourceId === asset.quoteSourceId,
  );
  const fixtureQuote =
    visualQaQuotes.find((candidate) => candidate.assetId === fixtureAsset?.id) ??
    (asset.quoteSourceId === "TCS.NS"
      ? {
          asOf: "2026-05-29T10:15:00.000Z",
          assetId: asset.id,
          currency: "INR" as const,
          dayChangeAbs: 18.5,
          dayChangePct: 0.59,
          price: 3150.25,
          source: "yahoo" as const,
        }
      : undefined);

  if (!fixtureQuote) {
    return { error: "No deterministic quote fixture.", ok: false };
  }

  return {
    ok: true,
    quote: { ...fixtureQuote, assetId: asset.id },
  };
}

function resetPortfolioStoreForVisualQa(
  store: StoreApi<PortfolioStoreState>,
) {
  const state = store.getState();

  store.setState({
    assets: [],
    cashEntries: [],
    monthlySnapshots: [],
    openingPositions: [],
    trades: [],
  });
  state.clearHistoricalQuoteCache();
  state.clearQuoteCache();
  state.updatePreferences({
    hasCompletedOnboarding: true,
    maskWealthValues: false,
    nudgeVersions: {},
  });
}

export function seedVisualQaPortfolio(
  store: StoreApi<PortfolioStoreState>,
  {
    dates = "fixed",
    holdingCount,
    historyMonths,
    longHistory = false,
    now = new Date(),
    sparseHistory = false,
  }: {
    /**
     * "fixed" keeps the May 2026 fixture that existing flows assert against.
     * "relative" (#946) moves every date to the load day and works the
     * month-ends out from the seeded records with the app's own builder.
     */
    dates?: VisualQaDates;
    holdingCount?: number;
    historyMonths?: number;
    longHistory?: boolean;
    now?: Date;
    sparseHistory?: boolean;
  } = {},
) {
  if (dates === "relative" && (longHistory || (historyMonths ?? 0) > maxRelativeHistoryMonths)) {
    throw new Error(`Relative dates cover up to ${maxRelativeHistoryMonths} months; use the fixed fixture for longer history.`);
  }
  visualQaSessionActive = true;
  resetPortfolioStoreForVisualQa(store);

  const state = store.getState();
  const additionalHoldingCount = Math.max(
    0,
    (holdingCount ?? visualQaOpeningPositions.length) -
      visualQaOpeningPositions.length,
  );
  const scaleAssets: Asset[] = Array.from(
    { length: additionalHoldingCount },
    (_, index) => {
      const sequence = index + 1;
      const isFund = sequence % 7 === 0;
      const isEtf = !isFund && sequence % 5 === 0;
      const symbol = isFund
        ? `INF000000${String(sequence).padStart(3, "0")}`
        : `QA${String(sequence).padStart(2, "0")}`;

      return {
        assetClass: isEtf ? "etf" : "stock",
        currency: "INR",
        exchange: "NSE",
        id: `visual-qa-scale-asset-${sequence}`,
        instrumentType: isFund ? "mutualFund" : isEtf ? "etf" : "stock",
        name:
          sequence % 6 === 0
            ? `Long Horizon Quality Compounders Portfolio Holding ${sequence}`
            : isFund
              ? `Visual QA Equity Index Fund ${sequence} - Direct Growth`
              : `Visual QA Holding ${sequence}`,
        sectorType: isFund || isEtf ? "diversified" : "other",
        symbol,
        ticker: symbol,
      };
    },
  );
  const scalePositions: OpeningPosition[] = scaleAssets.map((asset, index) => ({
    assetId: asset.id,
    averageCostPrice: 100 + index * 5,
    currentPrice:
      index % 3 === 0 ? 88 + index * 5 : 116 + index * 5,
    date: "2025-04-15T00:00:00.000Z",
    id: `visual-qa-scale-opening-${index + 1}`,
    quantity: 10 + index,
  }));

  if (dates === "relative") {
    seedRelativeDates(store, {
      historyMonths: historyMonths ?? visualQaMonthlySnapshots.length,
      now,
      scaleAssets,
      scalePositions,
      sparseHistory,
    });
    return;
  }

  [...visualQaAssets, ...scaleAssets].forEach((asset) => state.addAsset(asset));
  [...visualQaOpeningPositions, ...scalePositions].forEach((position) =>
    state.addOpeningPosition(position),
  );
  visualQaCashEntries.forEach((entry) => state.addCashEntry(entry));
  // Preserve the standard baseline and the established 60-month performance fixture.
  const totalHistoryMonths = historyMonths ?? (longHistory ? 60 : visualQaMonthlySnapshots.length);
  const olderSnapshotCount = Math.max(0, totalHistoryMonths - visualQaMonthlySnapshots.length);
  const olderSnapshots: MonthlySnapshot[] = olderSnapshotCount > 0
    ? Array.from({ length: olderSnapshotCount }, (_, index) => {
        const month = new Date(Date.UTC(2025, 10 - olderSnapshotCount + index, 1))
          .toISOString().slice(0, 7);
        const equityValue = 300000 + index * 10000 + (index % 4) * 1500;
        const debtValue = 100000 + index * 2500;
        const cryptoValue = 30000 + index * 1300 + (index % 3) * 2000;
        const cashValue = 100000 + index * 2000;
        return {
          id: `visual-qa-snapshot-${month}`,
          month,
          equityValue,
          debtValue,
          cryptoValue,
          cashValue,
          portfolioValue: equityValue + debtValue + cryptoValue + cashValue,
          investedValue: 500000 + index * 13000,
          monthlyInvestment: 13000,
          notes: "Synthetic long-history QA fixture, not investment records",
        };
      })
    : [];
  [...olderSnapshots, ...visualQaMonthlySnapshots]
    .slice(-totalHistoryMonths)
    .filter((snapshot) => !sparseHistory || snapshot.month !== "2026-04")
    .forEach((snapshot) => state.addMonthlySnapshot(
      sparseHistory && snapshot.month === "2026-05"
        ? { ...snapshot, generated: {
            source: "auto", confidence: "provisional", priceBasis: "manual-fallback",
            generatedAt: "2026-06-01T00:00:00.000Z", warnings: [],
          } }
        : snapshot,
    ));
  state.upsertQuotes(visualQaQuotes);
}

export type VisualQaDates = "fixed" | "relative";

/** The fixed fixture's latest quote time: every relative date keeps its distance from it. */
export const visualQaFixedAnchor = "2026-05-29T10:15:00.000Z";
const maxRelativeHistoryMonths = 24;

function monthIndex(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  return year * 12 + monthNumber - 1;
}

/** The same day and time `months` later; the fixture's days are all 28 or less. */
function shiftMonths(iso: string, months: number) {
  const index = monthIndex(iso.slice(0, 7)) + months;
  const month = `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
  return `${month}${iso.slice(7)}`;
}

function localDay(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function previousMonths(latest: string, count: number) {
  const [year, month] = latest.split("-").map(Number);
  return Array.from({ length: count }, (_, index) => {
    const date = new Date(Date.UTC(year, month - 1 - (count - 1 - index), 1));
    return date.toISOString().slice(0, 7);
  });
}

/**
 * A synthetic month-end close: today's price eased back about 1% a month, with
 * a small repeating wobble per asset so the lines are not perfectly straight.
 */
function syntheticClose(price: number, monthsBack: number, assetIndex: number) {
  const wobble = 1 + 0.01 * (((monthsBack + assetIndex) % 3) - 1);
  return Math.round((price / Math.pow(1.01, monthsBack)) * wobble * 100) / 100;
}

/**
 * The relative-date seed (#946): the fixed fixture's records moved by whole
 * months so its May Cash entries fall in the load month (none after today),
 * quotes priced today, and month-ends worked out from those records with the
 * app's own builder and synthetic month-end closes. Values stay synthetic;
 * only the dates follow the load day.
 */
function seedRelativeDates(
  store: StoreApi<PortfolioStoreState>,
  { historyMonths, now, scaleAssets, scalePositions, sparseHistory }: {
    historyMonths: number;
    now: Date;
    scaleAssets: Asset[];
    scalePositions: OpeningPosition[];
    sparseHistory: boolean;
  },
) {
  const state = store.getState();
  const today = localDay(now);
  const shift = monthIndex(today.slice(0, 7)) - monthIndex(visualQaFixedAnchor.slice(0, 7));
  const todayStart = `${today}T00:00:00.000Z`;
  const assets = [...visualQaAssets, ...scaleAssets];
  assets.forEach((asset) => state.addAsset(asset));
  [...visualQaOpeningPositions, ...scalePositions].forEach((position) =>
    state.addOpeningPosition({ ...position, date: position.date ? shiftMonths(position.date, shift) : position.date }),
  );
  visualQaCashEntries.forEach((entry) => {
    const date = shiftMonths(entry.date, shift);
    state.addCashEntry({ ...entry, date: date > todayStart ? todayStart : date });
  });
  // Priced a few minutes ago, so the Dashboard reads them as today's prices.
  const quotedAt = new Date(now.getTime() - 5 * 60_000).toISOString();
  state.upsertQuotes(visualQaQuotes.map((quote) => ({ ...quote, asOf: quotedAt })));

  const months = previousMonths(getPreviousCompletedMonth(now), historyMonths);
  const quotes = visualQaQuotes;
  const historicalQuotes: HistoricalQuoteCache = {};
  months.forEach((month, monthIndex) => {
    const monthsBack = months.length - monthIndex;
    quotes.forEach((quote, assetIndex) => {
      const close: HistoricalQuote = {
        asOfMonth: month,
        assetId: quote.assetId,
        basis: "historical-close",
        currency: quote.currency,
        fetchedAt: quotedAt,
        price: syntheticClose(quote.price, monthsBack, assetIndex),
        source: quote.source,
      };
      historicalQuotes[historicalQuoteCacheKey(quote.assetId, month)] = close;
    });
  });
  Object.values(historicalQuotes).forEach((close) => state.upsertHistoricalQuote(close));

  const built: MonthlySnapshot[] = [];
  for (const month of months) {
    const current = store.getState();
    const result = buildGeneratedMonthEndSnapshot({
      assets: current.assets,
      cashEntries: current.cashEntries,
      existingSnapshots: built,
      historicalQuotes,
      now,
      openingPositions: current.openingPositions,
      quoteCache: current.quoteCache,
      targetMonth: month,
      trades: current.trades,
    });
    if (!result.snapshot) {
      throw new Error(`Visual QA month-end ${month} could not be built: ${result.warnings.join(" ")}`);
    }
    built.push(result.snapshot);
  }
  const skipped = sparseHistory && months.length >= 2 ? months.at(-2) : undefined;
  const latest = months.at(-1);
  built
    .filter((snapshot) => snapshot.month !== skipped)
    .forEach((snapshot) => state.addMonthlySnapshot(
      sparseHistory && snapshot.month === latest && snapshot.generated
        ? { ...snapshot, generated: { ...snapshot.generated, confidence: "provisional", priceBasis: "manual-fallback" } }
        : snapshot,
    ));
}
