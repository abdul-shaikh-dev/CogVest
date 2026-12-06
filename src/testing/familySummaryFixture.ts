import { emptyEpfState, type EpfState } from "@/src/domain/epf/persistence";
import type { FamilySummaryInput } from "@/src/domain/familySummary";
import type { Asset, CashEntry, FixedDeposit, PpfAccount, Quote, Trade } from "@/src/types";

/**
 * The synthetic seed behind src/testing/familySummaryFixture.v1.json (#966).
 * Every name, number and ISIN is made up. It covers every group and every
 * branch the contract names, so the Kinfile import tests can run on one file.
 */

const asset = (fields: Partial<Asset> & Pick<Asset, "id" | "name" | "symbol" | "assetClass">): Asset => ({
  currency: "INR", ticker: fields.symbol, ...fields,
});

export const familySummarySeedAssets: Asset[] = [
  asset({ id: "a-bank", name: "Sample Bank Ltd", symbol: "SMPLBANK", assetClass: "stock", instrumentType: "stock",
    exchange: "NSE", isin: "INE000A01011" }),
  asset({ id: "a-etf", name: "Sample Nifty Index ETF", symbol: "SMPLNIFTY", assetClass: "etf", instrumentType: "etf",
    exchange: "NSE", isin: "INE000B01012" }),
  // Same name as another row on purpose: names aren't unique.
  asset({ id: "a-bank-bse", name: "Sample Bank Ltd", symbol: "500001", assetClass: "stock", instrumentType: "stock",
    exchange: "BSE", isin: "INE000A01011" }),
  asset({ id: "a-fund", name: "Sample Flexi Cap Fund - Direct Growth", symbol: "100001", assetClass: "etf",
    instrumentType: "mutualFund", isin: "INF000C01013" }),
  asset({ id: "a-liquid", name: "Sample Liquid Fund - Direct Growth", symbol: "100002", assetClass: "debt",
    instrumentType: "liquidFund", isin: "INF000D01014" }),
  // No price yet.
  asset({ id: "a-new", name: "Sample New Listing Ltd", symbol: "SMPLNEW", assetClass: "stock", instrumentType: "stock",
    exchange: "NSE", isin: "INE000E01015" }),
  // A price the user entered months ago.
  asset({ id: "a-bond", name: "Sample 7.5% Bond 2030", symbol: "SMPLBOND", assetClass: "debt", instrumentType: "bond",
    isin: "INE000F01016" }),
  asset({ id: "a-usd", name: "Sample US Index Fund", symbol: "SUSX", assetClass: "etf", instrumentType: "etf",
    currency: "USD" }),
  // A share not linked to NSE or BSE, which Holdings can't value.
  asset({ id: "a-unlinked", name: "Sample Unlinked Ltd", symbol: "SMPLUNL", assetClass: "stock", instrumentType: "stock",
    isin: "INE000H01018" }),
  // Excluded: crypto, a fully sold holding, and the legacy PPF and EPF assets linked to accounts.
  asset({ id: "a-coin", name: "Sample Coin", symbol: "SCOIN", assetClass: "crypto" }),
  asset({ id: "a-sold", name: "Sample Sold Ltd", symbol: "SMPLSOLD", assetClass: "stock", instrumentType: "stock",
    exchange: "NSE", isin: "INE000G01017" }),
  asset({ id: "a-ppf-legacy", name: "Sample PPF (old record)", symbol: "PPF", assetClass: "debt", instrumentType: "ppf" }),
];

let tradeNumber = 0;
const buy = (assetId: string, date: string, quantity: number, pricePerUnit: number): Trade => ({
  assetId, date, id: `t-${tradeNumber += 1}`, pricePerUnit, quantity, totalValue: quantity * pricePerUnit, type: "buy",
});
const sell = (assetId: string, date: string, quantity: number, pricePerUnit: number): Trade => ({
  assetId, date, id: `t-${tradeNumber += 1}`, pricePerUnit, quantity, totalValue: quantity * pricePerUnit, type: "sell",
});

export const familySummarySeedTrades: Trade[] = [
  buy("a-bank", "2024-04-10", 40, 1500),
  buy("a-etf", "2025-01-15", 300, 250),
  buy("a-bank-bse", "2025-06-02", 5, 1600),
  buy("a-fund", "2024-08-01", 1234.567, 80),
  buy("a-liquid", "2026-03-01", 12.345, 5000),
  buy("a-new", "2026-12-01", 10, 420),
  buy("a-bond", "2025-02-01", 3, 1000),
  buy("a-usd", "2025-09-10", 2.5, 500),
  buy("a-unlinked", "2025-05-05", 7, 300),
  buy("a-coin", "2025-01-01", 0.01, 4000000),
  buy("a-sold", "2024-01-01", 10, 100),
  sell("a-sold", "2025-01-01", 10, 120),
  buy("a-ppf-legacy", "2020-04-01", 1, 150000),
];

const quote = (assetId: string, price: number, asOf: string, source: Quote["source"], currency: Quote["currency"] = "INR"): Quote =>
  ({ asOf, assetId, currency, price, source });

export const familySummarySeedQuotes: Record<string, Quote> = {
  "a-bank": quote("a-bank", 1725.5, "2026-12-05T15:30:00+05:30", "nse"),
  "a-bank-bse": quote("a-bank-bse", 1724.95, "2026-12-05T15:30:00+05:30", "bse"),
  "a-bond": quote("a-bond", 1012.25, "2026-06-30T00:00:00+05:30", "manual"),
  "a-coin": quote("a-coin", 5000000, "2026-12-06T09:00:00+05:30", "coingecko"),
  "a-etf": quote("a-etf", 268.41, "2026-12-05T15:30:00+05:30", "yahoo"),
  "a-fund": quote("a-fund", 95.4321, "2026-12-05", "amfi"),
  "a-liquid": quote("a-liquid", 5123.4567, "2026-12-05", "amfi"),
  "a-usd": quote("a-usd", 540.12, "2026-12-05T16:00:00-05:00", "yahoo", "USD"),
};

const cash = (id: string, amount: number, type: CashEntry["type"], institution?: string): CashEntry => ({
  amount, date: "2026-11-01", id, label: "Synthetic cash", purpose: "capitalContribution", type,
  ...(institution === undefined ? {} : { institution }),
});

export const familySummarySeedCash: CashEntry[] = [
  cash("c-1", 85000, "addition", "Sample Bank"),
  cash("c-2", 15000, "withdrawal", " sample bank "),
  cash("c-3", 12345.67, "addition"),
  // Nets to zero, so it is left out.
  cash("c-4", 5000, "addition", "Sample Wallet"),
  cash("c-5", 5000, "withdrawal", "Sample Wallet"),
];

const deposit = (fields: Partial<FixedDeposit> & Pick<FixedDeposit, "id" | "nickname" | "startDate" | "maturityDate">): FixedDeposit => ({
  createdAt: "2026-01-01T00:00:00.000Z", fundedFromCash: false, institution: "Sample Co-operative Bank",
  maturityAmount: 112000, principal: 100000, ...fields,
});

export const familySummarySeedDeposits: FixedDeposit[] = [
  deposit({ id: "fd-accruing", nickname: "Sample FD one", startDate: "2026-01-01", maturityDate: "2027-01-01" }),
  deposit({ id: "fd-matured", nickname: "Sample FD two", startDate: "2025-01-01", maturityDate: "2026-01-01",
    maturityAmount: 107500 }),
  deposit({ id: "fd-later", nickname: "Sample FD three", startDate: "2026-12-20", maturityDate: "2027-12-20" }),
  deposit({ id: "fd-closed", nickname: "Sample FD closed", startDate: "2024-01-01", maturityDate: "2025-01-01",
    closure: { amountReceived: 107000, date: "2025-01-01", kind: "matured", toCash: false } }),
];

const ppf = (fields: Partial<PpfAccount> & Pick<PpfAccount, "id" | "nickname">): PpfAccount => ({
  balanceAsOf: "2026-04-01", confirmedBalance: 250000, createdAt: "2026-04-02T00:00:00.000Z",
  opening: { kind: "date", openedOn: "2020-04-01" }, provider: "Sample Post Office", status: "active", ...fields,
});

export const familySummarySeedPpfAccounts: PpfAccount[] = [
  ppf({ id: "ppf-main", nickname: "Sample PPF", accountNumberSuffix: "4321", legacyAssetId: "a-ppf-legacy" }),
  // A 2-digit suffix can't be matched as a last 4, so it is written as null.
  ppf({ id: "ppf-short", nickname: "Sample PPF minor", accountNumberSuffix: "21", confirmedBalance: 50000,
    provider: "Sample Bank" }),
];

export function familySummarySeedEpf(): EpfState {
  const checkpoint = (total: number) => ({
    balance: { components: null, total }, capital: null, date: "2026-09-30", recordedAt: "2026-10-01T00:00:00Z",
    source: "epfoStatement" as const,
  });
  return {
    ...emptyEpfState(),
    accounts: [
      { checkpoint: checkpoint(345678.9), currency: "INR", employerLabel: "Sample Employer Pvt Ltd",
        historyCompleteThrough: null, id: "epf-now", nickname: "Sample EPF", provider: "epfo", status: "active" },
      { checkpoint: checkpoint(98765.43), currency: "INR", historyCompleteThrough: null, id: "epf-trust",
        nickname: "Sample EPF trust", provider: "employerTrust", status: "inactive" },
      { checkpoint: checkpoint(0), currency: "INR", historyCompleteThrough: null, id: "epf-closed",
        nickname: "Sample EPF closed", provider: "epfo", status: "closed" },
    ],
  } as EpfState;
}

/** Saturday 6 December 2026, 10:00 in Asia/Kolkata (Jest's timezone). */
export const familySummarySeedNow = new Date("2026-12-06T10:00:00.000+05:30");

export function familySummarySeed(): FamilySummaryInput {
  return {
    appVersion: "1.0.48",
    assets: familySummarySeedAssets,
    cashEntries: familySummarySeedCash,
    epf: familySummarySeedEpf(),
    fixedDeposits: familySummarySeedDeposits,
    now: familySummarySeedNow,
    openingPositions: [],
    ppfAccounts: familySummarySeedPpfAccounts,
    ppfLedgerEntries: [],
    quoteCache: familySummarySeedQuotes,
    trades: familySummarySeedTrades,
  };
}
