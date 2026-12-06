import { calculateCashBalance, calculateHoldings, calculatePositionAccounting } from "@/src/domain/calculations/holdings";
import { isOpeningPositionEffective, isTransactionAfterOpeningCutover } from "@/src/domain/openingPositions";
import { getV1QuoteCurrencyIssue } from "@/src/domain/portfolioCurrency";
import { formatLocalCalendarDate, getCalendarDatePart, isEffectiveCalendarDate } from "@/src/domain/dates";
import { summarizeEpfForReporting } from "@/src/domain/epf/reporting";
import type { EpfState } from "@/src/domain/epf/persistence";
import { getLinkedLegacyEpfAssetIds } from "@/src/domain/epf/legacyLinks";
import { fixedDepositValue } from "@/src/domain/fixedDeposits";
import {
  calculatePpfPortfolioSummary, getLinkedLegacyPpfAssetIds, getPpfAccountOpeningDate,
} from "@/src/domain/ppf/portfolio";
import { compareCodeUnits } from "@/src/domain/ordering";
import { normalizeMoney, sumFinancialValues } from "@/src/domain/precision";
import type {
  Asset, CashEntry, Currency, FixedDeposit, Holding, InstrumentType, OpeningPosition, PpfAccount, PpfLedgerEntry, Quote,
  QuoteSource, Trade,
} from "@/src/types";

/**
 * The "Summary for family" export (#966, docs/roadmap/family-summary-contract.md):
 * where the money is and roughly how much, for a separate family records app.
 * Values come from the same functions the screens use. Pure: no UI or storage.
 */

export const FAMILY_SUMMARY_FORMAT = "cogvest-family-summary";
export const FAMILY_SUMMARY_FORMAT_VERSION = 1;

export type FamilySummaryGroup =
  | "listedSharesAndEtfs"
  | "mutualFunds"
  | "usdHoldings"
  | "otherHoldings"
  | "cash"
  | "fixedDeposits"
  | "ppf"
  | "epf";

export const familySummaryGroups: readonly FamilySummaryGroup[] = [
  "listedSharesAndEtfs", "mutualFunds", "usdHoldings", "otherHoldings", "cash", "fixedDeposits", "ppf", "epf",
];

export const familySummaryExcludedGroups = ["crypto", "futuresAccounts"] as const;

export type FamilySummaryFx = { pair: "USDINR"; rate: number; asOf: string; source: string };

export type FamilySummaryRow = {
  key: string;
  group: FamilySummaryGroup;
  name: string;
  identifiers: Record<string, string | null>;
  institution: string | null;
  units: number | null;
  nativeCurrency: Currency;
  nativeValue: number | null;
  inrValue: number | null;
  valueAsOf: string | null;
  valueSource: string | null;
  fx: FamilySummaryFx | null;
  notes: string | null;
};

export type FamilySummary = {
  format: typeof FAMILY_SUMMARY_FORMAT;
  formatVersion: typeof FAMILY_SUMMARY_FORMAT_VERSION;
  createdAt: string;
  appVersion: string;
  asOf: string;
  baseCurrency: "INR";
  totals: { inrValue: number; rowsWithoutInrValue: number; excludedGroups: string[] };
  rows: FamilySummaryRow[];
};

export type FamilySummaryInput = {
  assets: readonly Asset[];
  trades: readonly Trade[];
  openingPositions: readonly OpeningPosition[];
  quoteCache: Readonly<Record<string, Quote>>;
  cashEntries: readonly CashEntry[];
  fixedDeposits: readonly FixedDeposit[];
  ppfAccounts: readonly PpfAccount[];
  ppfLedgerEntries: readonly PpfLedgerEntry[];
  epf: EpfState;
  now: Date;
  appVersion: string;
};

/** The group an asset belongs in, or "excluded" for crypto. Every instrument type maps to one. */
export function familySummaryAssetGroup(asset: Pick<Asset, "assetClass" | "currency" | "instrumentType">): FamilySummaryGroup | "excluded" {
  if (asset.assetClass === "crypto" || asset.instrumentType === "crypto") return "excluded";
  if (asset.currency !== "INR") return "usdHoldings";
  const type: InstrumentType = asset.instrumentType ?? defaultInstrumentType[asset.assetClass];
  return instrumentGroups[type];
}

const defaultInstrumentType: Record<Asset["assetClass"], InstrumentType> = {
  cash: "cash", crypto: "crypto", debt: "debt", etf: "etf", stock: "stock",
};

const instrumentGroups: Record<InstrumentType, FamilySummaryGroup | "excluded"> = {
  arbitrageFund: "mutualFunds",
  bond: "otherHoldings",
  cash: "otherHoldings",
  crypto: "excluded",
  debt: "mutualFunds",
  etf: "listedSharesAndEtfs",
  fixedDeposit: "otherHoldings",
  liquidFund: "mutualFunds",
  mutualFund: "mutualFunds",
  other: "otherHoldings",
  ppf: "otherHoldings",
  stock: "listedSharesAndEtfs",
};

const sourceLabels: Record<QuoteSource, string> = {
  amfi: "AMFI NAV",
  bse: "BSE close",
  coingecko: "CoinGecko",
  manual: "Price you entered",
  nse: "NSE close",
  yahoo: "Yahoo Finance",
};

const noRate = "No USD to INR rate in CogVest yet.";

const money = (value: number) => normalizeMoney(value);

/** Local time with its UTC offset, as "2026-12-06T10:00:00.000+05:30". */
export function localTimestamp(date: Date) {
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? "+" : "-";
  const pad = (value: number, length = 2) => String(Math.abs(value)).padStart(length, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:`
    + `${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}${sign}${pad(Math.trunc(offset / 60))}:${pad(offset % 60)}`;
}

function row(fields: Omit<FamilySummaryRow, "fx" | "inrValue" | "notes"> & { notes?: string | null }): FamilySummaryRow {
  const inr = fields.nativeCurrency === "INR";
  const inrValue = inr && fields.nativeValue !== null ? money(fields.nativeValue) : null;
  const notes = fields.notes ?? (!inr && fields.nativeValue !== null ? noRate : null);
  return {
    ...fields,
    fx: null,
    inrValue,
    nativeValue: fields.nativeValue === null ? null : money(fields.nativeValue),
    notes,
  };
}

function holdingRow(holding: Holding, group: FamilySummaryGroup): FamilySummaryRow {
  const { asset, valuation } = holding;
  const priced = valuation.status !== "pending" && holding.currentValue !== null;
  return row({
    group,
    identifiers: { exchange: asset.exchange ?? null, isin: asset.isin ?? null, symbol: asset.symbol || null },
    institution: null,
    key: `cogvest:asset:${asset.id}`,
    name: asset.name,
    nativeCurrency: asset.currency,
    nativeValue: priced ? holding.currentValue : null,
    notes: priced ? null : "No price yet.",
    units: holding.totalUnits,
    valueAsOf: valuation.status === "pending" ? null : valuation.asOf ? getCalendarDatePart(valuation.asOf) : null,
    valueSource: valuation.status === "pending" ? null
      : valuation.status === "manual" ? sourceLabels.manual : sourceLabels[valuation.source],
  });
}

/**
 * Holdings leaves out an asset it can't value in V1: a USD asset, or a share
 * not linked to NSE or BSE. The summary still lists it, with its units and no
 * value, so a missing key always means "not held".
 */
function unvaluedAssetRow(asset: Asset, input: FamilySummaryInput, group: FamilySummaryGroup): FamilySummaryRow | null {
  const openingPositions = input.openingPositions.filter((position) =>
    position.assetId === asset.id && isOpeningPositionEffective(position, input.now));
  const trades = input.trades.filter((trade) => trade.assetId === asset.id &&
    isEffectiveCalendarDate(trade.date, input.now) && isTransactionAfterOpeningCutover(trade.date, openingPositions));
  if (!trades.length && !openingPositions.length) return null;
  const units = calculatePositionAccounting({
    openingPositions, stockSplits: asset.stockSplits, through: formatLocalCalendarDate(input.now), trades,
  }).totalUnits.toNumber();
  if (!(units > 0)) return null;
  return row({
    group,
    identifiers: { exchange: asset.exchange ?? null, isin: asset.isin ?? null, symbol: asset.symbol || null },
    institution: null,
    key: `cogvest:asset:${asset.id}`,
    name: asset.name,
    nativeCurrency: asset.currency,
    nativeValue: null,
    notes: asset.currency === "INR" ? "CogVest can't price this holding yet." : noRate,
    units,
    valueAsOf: null,
    valueSource: null,
  });
}

function cashRows(cashEntries: readonly CashEntry[], now: Date, asOf: string) {
  const byInstitution = new Map<string, { label: string | null; entries: CashEntry[] }>();
  for (const entry of cashEntries) {
    const label = entry.institution?.trim() || null;
    // Labels sit under "label:", so no label can produce the no-institution key.
    const id = label === null ? "none" : `label:${label.toLowerCase()}`;
    const group = byInstitution.get(id) ?? { entries: [], label };
    group.entries.push(entry);
    byInstitution.set(id, group);
  }
  return [...byInstitution].flatMap(([id, { entries, label }]) => {
    const balance = calculateCashBalance(entries, now);
    if (balance === 0) return [];
    return [row({
      group: "cash",
      identifiers: {},
      institution: label,
      key: `cogvest:cash:${id}`,
      name: label === null ? "Cash (no institution recorded)" : "Cash",
      nativeCurrency: "INR",
      nativeValue: balance,
      units: null,
      valueAsOf: asOf,
      valueSource: "Cash balance",
    })];
  });
}

function fixedDepositRows(deposits: readonly FixedDeposit[], asOf: string) {
  return deposits.flatMap((deposit) => {
    const value = fixedDepositValue(deposit, asOf);
    if (value.status === "closed") return [];
    if (value.status === "not-started") {
      return [row({
        group: "fixedDeposits",
        identifiers: {},
        institution: deposit.institution,
        key: `cogvest:fixedDeposit:${deposit.id}`,
        name: deposit.nickname,
        nativeCurrency: "INR",
        nativeValue: null,
        notes: `Starts on ${deposit.startDate}.`,
        units: null,
        valueAsOf: null,
        valueSource: null,
      })];
    }
    return [row({
      group: "fixedDeposits",
      identifiers: {},
      institution: deposit.institution,
      key: `cogvest:fixedDeposit:${deposit.id}`,
      name: deposit.nickname,
      nativeCurrency: "INR",
      nativeValue: value.value,
      notes: value.status === "matured" ? "Matured; the closure isn't recorded yet." : null,
      units: null,
      valueAsOf: asOf,
      valueSource: value.status === "matured" ? "Maturity amount" : "Accrued value",
    })];
  });
}

/** Exactly the last 4 digits, or null: CogVest also allows 2 or 3, which can't be matched as a last 4. */
const last4 = (account: PpfAccount) =>
  account.accountNumberSuffix && /^\d{4}$/u.test(account.accountNumberSuffix) ? account.accountNumberSuffix : null;

function ppfRows(accounts: readonly PpfAccount[], entries: readonly PpfLedgerEntry[], asOf: string) {
  const summary = calculatePpfPortfolioSummary({ accounts, asOf, entries });
  const valued = summary.accounts.map(({ account, confirmedBalance, ledgerAppliedThrough }) => row({
    group: "ppf",
    identifiers: { accountNumberSuffix: last4(account) },
    institution: account.provider,
    key: `cogvest:ppf:${account.id}`,
    name: account.nickname,
    nativeCurrency: "INR",
    nativeValue: confirmedBalance,
    units: null,
    valueAsOf: ledgerAppliedThrough,
    valueSource: "Confirmed balance",
  }));
  const unavailable = accounts
    .filter((account) => summary.unavailableAccountIds.includes(account.id))
    .map((account) => row({
      group: "ppf",
      identifiers: { accountNumberSuffix: last4(account) },
      institution: account.provider,
      key: `cogvest:ppf:${account.id}`,
      name: account.nickname,
      nativeCurrency: "INR",
      nativeValue: null,
      notes: "Its confirmed balance is dated after today.",
      units: null,
      valueAsOf: null,
      valueSource: null,
    }));
  const notOpened = accounts
    .filter((account) => getPpfAccountOpeningDate(account) > asOf)
    .map((account) => row({
      group: "ppf",
      identifiers: { accountNumberSuffix: last4(account) },
      institution: account.provider,
      key: `cogvest:ppf:${account.id}`,
      name: account.nickname,
      nativeCurrency: "INR",
      nativeValue: null,
      notes: `Opens on ${getPpfAccountOpeningDate(account)}.`,
      units: null,
      valueAsOf: null,
      valueSource: null,
    }));
  return [...valued, ...unavailable, ...notOpened];
}

function epfRows(epf: EpfState, asOf: string) {
  const summary = summarizeEpfForReporting(epf, asOf);
  const values = new Map(summary.accounts.map((value) => [value.accountId, value]));
  return epf.accounts
    .filter((account) => account.status !== "closed" && account.status !== "transferred")
    .map((account) => {
      const value = values.get(account.id);
      return row({
        group: "epf",
        identifiers: { employerLabel: account.employerLabel ?? null },
        institution: account.provider === "epfo" ? "EPFO" : "Employer trust",
        key: `cogvest:epf:${account.id}`,
        name: account.nickname,
        nativeCurrency: "INR",
        nativeValue: value ? value.balance.total : null,
        notes: value ? null : "Its EPF history needs attention in CogVest.",
        units: null,
        valueAsOf: value ? value.lastEvidenceDate : null,
        valueSource: value ? "Recorded balance" : null,
      });
    });
}

export function createFamilySummary(input: FamilySummaryInput): FamilySummary {
  const asOf = formatLocalCalendarDate(input.now);
  // Legacy PPF and EPF assets linked to an account are replaced by the account row, as on the Dashboard.
  const linked = new Set([
    ...getLinkedLegacyPpfAssetIds(input.ppfAccounts, asOf),
    ...getLinkedLegacyEpfAssetIds(input.epf.accounts, asOf),
  ]);
  const holdings = calculateHoldings({
    assets: input.assets as Asset[],
    now: input.now,
    openingPositions: input.openingPositions as OpeningPosition[],
    quoteCache: input.quoteCache as Record<string, Quote>,
    trades: input.trades as Trade[],
  });
  const holdingRows = holdings.flatMap((holding) => {
    if (linked.has(holding.asset.id) || !(holding.totalUnits > 0)) return [];
    const group = familySummaryAssetGroup(holding.asset);
    return group === "excluded" ? [] : [holdingRow(holding, group)];
  });
  const valuedIds = new Set(holdings.map((holding) => holding.asset.id));
  for (const asset of input.assets) {
    if (valuedIds.has(asset.id) || linked.has(asset.id)) continue;
    const group = familySummaryAssetGroup(asset);
    if (group === "excluded" || !getV1QuoteCurrencyIssue(asset, input.quoteCache[asset.id])) continue;
    const extra = unvaluedAssetRow(asset, input, group);
    if (extra) holdingRows.push(extra);
  }
  const rows = [
    ...holdingRows,
    ...cashRows(input.cashEntries, input.now, asOf),
    ...fixedDepositRows(input.fixedDeposits, asOf),
    ...ppfRows(input.ppfAccounts, input.ppfLedgerEntries, asOf),
    ...epfRows(input.epf, asOf),
  ];
  const order = new Map(familySummaryGroups.map((group, index) => [group, index]));
  rows.sort((a, b) =>
    (order.get(a.group) ?? 0) - (order.get(b.group) ?? 0) || compareCodeUnits(a.name, b.name) || compareCodeUnits(a.key, b.key));
  const withInr = rows.filter((item) => item.inrValue !== null);
  return {
    appVersion: input.appVersion,
    asOf,
    baseCurrency: "INR",
    createdAt: localTimestamp(input.now),
    format: FAMILY_SUMMARY_FORMAT,
    formatVersion: FAMILY_SUMMARY_FORMAT_VERSION,
    rows,
    totals: {
      excludedGroups: [...familySummaryExcludedGroups],
      inrValue: normalizeMoney(sumFinancialValues(withInr.map((item) => item.inrValue as number))),
      rowsWithoutInrValue: rows.length - withInr.length,
    },
  };
}

/** The UTF-8 JSON written inside the encrypted file. */
export function familySummaryJson(summary: FamilySummary) {
  return `${JSON.stringify(summary, null, 2)}\n`;
}

/** Counts by group and the INR total, for the preview before saving. */
export function familySummaryPreview(summary: FamilySummary) {
  const counts = new Map<FamilySummaryGroup, number>();
  for (const item of summary.rows) counts.set(item.group, (counts.get(item.group) ?? 0) + 1);
  return {
    counts: familySummaryGroups.filter((group) => counts.has(group)).map((group) => ({ count: counts.get(group) ?? 0, group })),
    inrValue: summary.totals.inrValue,
    rowsWithoutInrValue: summary.totals.rowsWithoutInrValue,
  };
}

export function familySummaryFileName(asOf: string) {
  return `cogvest-family-summary-${asOf}.json.age`;
}
