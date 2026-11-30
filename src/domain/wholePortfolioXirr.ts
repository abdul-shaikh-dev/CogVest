import { calculateCashBalance, calculateHoldings } from "./calculations/holdings";
import { calendarDateToLocalDate, formatLocalCalendarDate, getCalendarDatePart, parseCalendarDate } from "./dates";
import { distributionNetAmount } from "./distributions";
import { calculateEpfLedger } from "./epf/calculations";
import { decimal, sumFinancialValues } from "./precision";
import { getOpeningPositionHistoryDate } from "./openingPositions";
import {
  epfXirrFlows, fixedDepositFlowId, fixedDepositXirrFlows, futuresXirrFlows, ppfXirrFlows, type AccountXirrOutcome,
} from "./xirrAccountFlows";
import {
  compareFlows, terminalQuoteIssue, tradeFlow,
  type InvestmentsXirrInput, type PayoutCoverageGap, type XirrAssetIssue, type XirrEarliestRecord, type XirrFlow, type XirrInputResult, type XirrLimitation,
} from "./xirrInputs";
import type { MeasurementBasis, MonthlySnapshot, OpeningPosition } from "@/src/types";
import { compareCodeUnits } from "@/src/domain/ordering";

/**
 * Whole-portfolio XIRR input (D9-D11 in docs/design/xirr-evidence-contract.md):
 * everything CogVest tracks, Cash included, measured from the user's
 * measurement basis. Only money crossing the portfolio's edge is a flow: Cash
 * deposits and withdrawals, payouts paid outside, trades and PPF entries paid
 * from outside, EPF contributions not paid from Cash, and external Futures
 * transfers. Anything linked to Cash moved inside the portfolio and is skipped.
 *
 * #610 (owner decision, 1 November 2026): gaps no longer block. A trade or PPF
 * entry with no Cash link is money from outside, missing payouts and stale or
 * missing prices are calculated around, and each assumption is returned as a
 * limitation for the user to see. Data that can't be valued at all still blocks.
 */
export type WholePortfolioReason =
  | "no-measurement-basis" | "basis-needs-reconfirming" | "records-before-start" | "opening-after-start"
  | "cash-uncategorized" | "trade-funding-unknown" | "ppf-funding-unknown" | "epf-withdrawal-destination"
  | "futures-before-automatic-start";

export type WholePortfolioXirrInput = InvestmentsXirrInput & {
  basis: MeasurementBasis | null;
  /** True for the automatic start from the earliest snapshot, which has no confirmation to check. */
  automaticBasis?: boolean;
  /** Every stored record, for the fingerprint, when the flows above leave some out. Defaults to the input itself. */
  evidence?: DigestRecords;
};

export type DigestRecords = Pick<InvestmentsXirrInput,
  "trades" | "openingPositions" | "cashEntries" | "ppfAccounts" | "ppfLedgerEntries" | "epf" | "futuresAccounts" | "distributions"
  | "fixedDeposits">;

type DatedRecord = { key: string; date: string | null; record: unknown; holdsValue: boolean };

/** Every record with the date it takes effect. A null date is before any start. */
function datedRecords(input: DigestRecords): DatedRecord[] {
  const day = (value: string) => getCalendarDatePart(value) ?? value;
  return [
    ...input.trades.map((item) => ({ key: `trade:${item.id}`, date: day(item.date), record: item, holdsValue: true })),
    ...input.openingPositions.map((item) => ({ key: `opening:${item.id}`, date: item.date === null ? null : day(item.date), record: item, holdsValue: true })),
    ...input.cashEntries.map((item) => ({ key: `cash:${item.id}`, date: day(item.date), record: item, holdsValue: true })),
    ...input.ppfAccounts.map((item) => ({ key: `ppf:${item.id}`, date: item.balanceAsOf, record: item, holdsValue: item.confirmedBalance > 0 })),
    ...input.ppfLedgerEntries.map((item) => ({ key: `ppf-entry:${item.id}`, date: item.date, record: item, holdsValue: true })),
    ...input.epf.accounts.map((item) => ({ key: `epf:${item.id}`, date: item.checkpoint.date, record: item, holdsValue: item.checkpoint.balance.total > 0 })),
    ...input.epf.events.map((item) => ({ key: `epf-event:${item.id}`, date: item.effectiveDate, record: item, holdsValue: true })),
    ...input.futuresAccounts.flatMap((account) => [
      { key: `futures:${account.id}`, date: day(account.openingAt),
        record: { openingAt: account.openingAt, openingWalletUsdt: account.openingWalletUsdt, openingRate: account.openingRate },
        holdsValue: !decimal(account.openingWalletUsdt).isZero() },
      ...account.events.map((event) => ({ key: `futures-event:${account.id}:${event.id}`, date: day(event.at), record: event, holdsValue: true })),
    ]),
    ...input.distributions.map((item) => ({ key: `payout:${item.id}`, date: item.paidOn, record: item, holdsValue: true })),
    ...input.fixedDeposits.map((item) => ({ key: `fd:${item.id}`, date: item.startDate, record: item, holdsValue: true })),
  ];
}

const epfEventLabels: Record<string, string> = {
  claimTransfer: "EPF claim transfer", contribution: "EPF contribution", externalTransferIn: "EPF transfer in",
  interest: "EPF interest credit", reconciliation: "EPF balance update", reversal: "EPF reversal",
  transfer: "EPF transfer", withdrawal: "EPF withdrawal", yearSummary: "EPF year summary",
};
const recordLabels: Record<string, string> = {
  cash: "Cash entry", epf: "EPF account's starting balance", fd: "fixed deposit", futures: "Futures account's starting balance",
  "futures-event": "Futures transfer", opening: "opening position", payout: "payout",
  ppf: "PPF account's opening balance", "ppf-entry": "PPF entry", trade: "trade",
};

/** What a stored record is, in the words the app uses for it. */
function recordLabel(item: DatedRecord) {
  const kind = item.key.slice(0, item.key.indexOf(":"));
  if (kind === "epf-event") return epfEventLabels[(item.record as { type: string }).type] ?? "EPF entry";
  return recordLabels[kind] ?? "record";
}

/**
 * The earliest record that holds value and is dated before the start, or has
 * no date (#757). A lifetime start must come on or before it. Undated records
 * come first, since no start date can come before them.
 */
export function earliestRecordBeforeStart(input: DigestRecords, start: string): XirrEarliestRecord | null {
  const blocking = datedRecords(input).filter((item) => item.holdsValue && (item.date === null || item.date < start))
    .sort((a, b) => (a.date === b.date ? 0 : a.date === null ? -1 : b.date === null ? 1 : compareCodeUnits(a.date, b.date))
      || compareCodeUnits(a.key, b.key));
  const first = blocking[0];
  return first ? { label: recordLabel(first), date: first.date } : null;
}

/** JSON with sorted keys, so a restored backup with reordered fields keeps its fingerprint. */
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort()
      .filter((key) => (value as Record<string, unknown>)[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function fnv1a(text: string, seed: number) {
  let hash = seed >>> 0;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

/**
 * Fingerprint of every record dated on or before the start date: the evidence
 * an opening value stands on. Editing, adding or deleting any of them changes
 * it, so the opening value must be confirmed again (D9).
 */
export function measurementEvidenceDigest(input: DigestRecords, startDate: string) {
  const text = datedRecords(input)
    .filter((item) => item.date === null || item.date <= startDate)
    .sort((a, b) => compareCodeUnits(a.key, b.key))
    .map((item) => `${item.key}=${canonical(item.record)}`)
    .join("\n");
  return `${fnv1a(text, 0x811c9dc5)}${fnv1a(text, 0x050c5d1f)}`;
}

/** Problems with a basis as entered; empty when it can be saved. */
export function measurementBasisProblems(basis: Pick<MeasurementBasis, "startDate" | "kind" | "openingBreakdown">, today: string) {
  const problems: string[] = [];
  if (basis.startDate.length !== 10 || !parseCalendarDate(basis.startDate)) problems.push("Start date is not a valid date.");
  else if (basis.startDate > today) problems.push("Start date can't be in the future.");
  if (basis.kind === "inception" && basis.openingBreakdown.length) problems.push("A lifetime start has no opening value.");
  if (basis.kind === "openingValue") {
    if (!basis.openingBreakdown.length) problems.push("Add at least one opening value.");
    if (basis.openingBreakdown.length > 100) problems.push("Use at most 100 opening values.");
    for (const line of basis.openingBreakdown) {
      if (!line.label.trim()) problems.push("Each opening value needs a name.");
      if (!Number.isFinite(line.valueInr) || line.valueInr < 0 || !decimal(line.valueInr).equals(decimal(line.valueInr).toDecimalPlaces(2))) {
        problems.push("Opening values must be zero or more, to the paisa.");
      }
    }
  }
  return [...new Set(problems)];
}

/**
 * The automatic start (#610): the earliest stored month-end snapshot whose
 * month has ended, at that month's last day and value. Null without one.
 * `confirmedAt` holds when the app generated that snapshot, if it did, which
 * says what records its value could include (#653).
 */
export function automaticMeasurementBasis(snapshots: readonly MonthlySnapshot[], today: string): MeasurementBasis | null {
  const starts = snapshots.flatMap((snapshot) => {
    const match = /^(\d{4})-(\d{2})$/.exec(snapshot.month);
    if (!match || !Number.isFinite(snapshot.portfolioValue) || snapshot.portfolioValue < 0) return [];
    const lastDay = new Date(Date.UTC(Number(match[1]), Number(match[2]), 0)).getUTCDate();
    const startDate = `${snapshot.month}-${String(lastDay).padStart(2, "0")}`;
    const generatedAt = snapshot.generated?.source === "auto" ? snapshot.generated.generatedAt : "";
    return startDate < today ? [{ startDate, generatedAt, value: decimal(snapshot.portfolioValue).toDecimalPlaces(2).toNumber() }] : [];
  }).sort((a, b) => compareCodeUnits(a.startDate, b.startDate));
  const first = starts[0];
  if (!first) return null;
  return { startDate: first.startDate, kind: "openingValue", openingValueInr: first.value,
    openingBreakdown: [{ label: "Month-end snapshot", valueInr: first.value }], confirmedAt: first.generatedAt, evidenceDigest: null };
}

/**
 * The date an opening outside the start value counts as bought, or null when
 * the start value includes it (#653).
 *
 * A confirmed start includes what was recorded by confirmation. The automatic
 * start's snapshot includes, like its generator, openings whose history date
 * (measured, bought, then recorded) is on or before the start, if they were
 * recorded by the time it was generated: at month end when that's unknown.
 * A legacy opening with no recording date is taken as included.
 */
function openingOutsideStartValue(opening: OpeningPosition, basis: MeasurementBasis, automatic: boolean) {
  const recordedAt = Date.parse(opening.recordedAt ?? "");
  const recordedOn = getCalendarDatePart(opening.recordedOn ?? "") ??
    (Number.isFinite(recordedAt) ? formatLocalCalendarDate(new Date(recordedAt)) : null);
  const setAt = Date.parse(basis.confirmedAt);
  const recordedAfter = (time: number) => Number.isFinite(recordedAt) ? recordedAt > time
    : recordedOn !== null && recordedOn > formatLocalCalendarDate(new Date(time));
  if (!automatic) return Number.isFinite(setAt) && recordedAfter(setAt) ? recordedOn : null;
  const history = getOpeningPositionHistoryDate(opening);
  const afterSnapshot = Number.isFinite(setAt) ? recordedAfter(setAt) : recordedOn !== null && recordedOn > basis.startDate;
  const dates = [afterSnapshot ? recordedOn : null, history !== null && history > basis.startDate ? history : null]
    .filter((date): date is string => date !== null).sort();
  return dates.at(-1) ?? null;
}

export function buildWholePortfolioXirrInput(input: WholePortfolioXirrInput): XirrInputResult {
  const portfolio = "portfolio";
  const basis = input.basis;
  if (!basis) return { status: "unavailable", reasons: [{ assetId: portfolio, reason: "no-measurement-basis" }] };
  if (input.endDate.length !== 10 || !parseCalendarDate(input.endDate)) {
    return { status: "unavailable", reasons: [{ assetId: portfolio, reason: "invalid-end-date" }] };
  }
  const start = basis.startDate;
  const end = input.endDate;
  const inception = basis.kind === "inception";
  // A lifetime period counts activity on the start date; an opening value already includes it.
  const inWindow = (date: string | null) => date !== null && (inception ? date >= start : date > start) && date <= end;
  const reasons: XirrAssetIssue[] = [];
  const issue = (assetId: string, reason: XirrAssetIssue["reason"], recordId?: string) =>
    reasons.push({ assetId, reason, ...(recordId ? { recordId } : {}) });
  const limitations: Array<{ assetId: string; limitation: XirrLimitation; recordId?: string }> = [];
  const flows: XirrFlow[] = [];
  // Account problems name the PPF entry, EPF event or Futures event behind them.
  const recordDates = new Map<string, string>([
    ...input.ppfLedgerEntries.map((entry) => [entry.id, entry.date] as const),
    ...input.epf.events.map((event) => [event.id, event.effectiveDate] as const),
    ...input.futuresAccounts.flatMap((account) => account.events.map((event) => [event.id, event.at.slice(0, 10)] as const)),
  ]);

  if (inception) {
    const earliest = earliestRecordBeforeStart(input, start);
    if (earliest) reasons.push({ assetId: portfolio, reason: "records-before-start", earliest });
  } else if (!input.automaticBasis && basis.evidenceDigest !== measurementEvidenceDigest(input.evidence ?? input, start)) {
    limitations.push({ assetId: portfolio, limitation: "basis-records-changed" });
  }
  if (!inception && basis.openingValueInr !== null && basis.openingValueInr > 0) {
    flows.push({ date: start, amountInr: decimal(basis.openingValueInr).negated().toString(), source: "opening", id: portfolio });
  }
  // The automatic start's month-end value leaves out EPF and Futures, which the
  // end value includes (#648). EPF adds its ledger value on the start date.
  // Futures has no recorded value on a past date, so an account already open
  // then needs a start value that includes it.
  if (input.automaticBasis && !inception) {
    if (input.epf.accounts.some((account) => account.checkpoint.date <= start)) {
      const epfAtStart = calculateEpfLedger({ accounts: input.epf.accounts, events: input.epf.events }, start, input.today);
      if (!epfAtStart.ok) issue("epf", "epf-ledger-invalid");
      else if (epfAtStart.coveredTotal > 0) {
        flows.push({ date: start, amountInr: decimal(epfAtStart.coveredTotal).negated().toString(), source: "opening", id: "epf" });
      }
    }
    for (const account of input.futuresAccounts) {
      if (account.openingAt.slice(0, 10) <= start) issue(`futures:${account.id}`, "futures-before-automatic-start");
    }
  }

  // Cash: deposits in, withdrawals out. Linked legs moved money inside the portfolio.
  for (const cash of input.cashEntries) {
    const date = getCalendarDatePart(cash.date);
    if (!inWindow(date)) continue;
    if (cash.purpose === "capitalContribution" && cash.type === "addition") {
      flows.push({ date: date!, amountInr: decimal(cash.amount).negated().toString(), source: "cash", id: cash.id });
    } else if (cash.purpose === "withdrawal" && cash.type === "withdrawal") {
      flows.push({ date: date!, amountInr: decimal(cash.amount).toString(), source: "cash", id: cash.id });
    } else if (cash.purpose === "legacyUncategorized" ||
      ((cash.purpose === "purchaseFunding" || cash.purpose === "saleProceeds") && !cash.linkedTradeId)) {
      // Unclear entries count as money crossing the edge. An unlinked purchase payment leaving Cash
      // then cancels its unlinked trade, which counts as money from outside, so nothing is doubled.
      const amount = decimal(cash.amount);
      flows.push({ date: date!, amountInr: (cash.type === "addition" ? amount.negated() : amount).toString(), source: "cash", id: cash.id });
      limitations.push({ assetId: "cash", limitation: "cash-purpose-assumed", recordId: cash.id });
    }
  }

  // Trades: only those paid from, or into, money outside CogVest Cash.
  const cashLinkedTrades = new Set(input.cashEntries.map((cash) => cash.linkedTradeId).filter(Boolean));
  const reinvestedBuys = new Set(input.distributions.filter((item) => item.treatment === "reinvested").map((item) => item.linkedTradeId));
  const tradeCounts = new Map<string, number>();
  input.trades.forEach((trade) => tradeCounts.set(trade.id, (tradeCounts.get(trade.id) ?? 0) + 1));
  for (const trade of input.trades) {
    const date = getCalendarDatePart(trade.date);
    if (!date) issue(trade.assetId, "invalid-trade", trade.id);
    if (!inWindow(date)) continue;
    if ((tradeCounts.get(trade.id) ?? 0) > 1) issue(trade.assetId, "duplicate-trade", trade.id);
    else if (trade.type === "transferIn" || trade.type === "transferOut") issue(trade.assetId, "transfer-without-value", trade.id);
    else if (!Number.isFinite(trade.totalValue) || trade.totalValue <= 0) issue(trade.assetId, "invalid-trade", trade.id);
    else if (cashLinkedTrades.has(trade.id) || reinvestedBuys.has(trade.id)) continue;
    else {
      if (trade.fundingSource !== "external") limitations.push({ assetId: trade.assetId, limitation: "funding-assumed-external", recordId: trade.id });
      const provenance = trade.importProvenance;
      if (provenance && provenance.fees === undefined && provenance.taxes === undefined) {
        limitations.push({ assetId: trade.assetId, limitation: "fees-not-in-source", recordId: trade.id });
      }
      flows.push({ date: date!, amountInr: tradeFlow(trade).toString(), source: "trade", id: trade.id });
    }
  }
  for (const opening of input.openingPositions) {
    const date = opening.date === null ? null : getCalendarDatePart(opening.date);
    if (date === null || date > end || !(inception ? date >= start : date > start)) continue;
    // Added after the start: counted as bought at its average cost on its date.
    const cost = decimal(opening.quantity).times(opening.averageCostPrice);
    if (!cost.isZero()) flows.push({ date, amountInr: cost.negated().toString(), source: "trade", id: opening.id });
    limitations.push({ assetId: opening.assetId, limitation: "opening-after-start-at-cost", recordId: opening.id });
  }
  // An opening dated at or before the start, or undated, that the start value
  // leaves out because it was recorded later (#653). Counted as bought at its
  // average cost on the day it was recorded, so it isn't taken as return.
  if (!inception) {
    for (const opening of input.openingPositions) {
      const date = opening.date === null ? null : getCalendarDatePart(opening.date);
      if (date !== null && date > start) continue;
      const boughtOn = openingOutsideStartValue(opening, basis, input.automaticBasis === true);
      if (!boughtOn || boughtOn < start || boughtOn > end) continue;
      const cost = decimal(opening.quantity).times(opening.averageCostPrice);
      if (!cost.isZero()) flows.push({ date: boughtOn, amountInr: cost.negated().toString(), source: "trade", id: opening.id });
      limitations.push({ assetId: opening.assetId, limitation: "opening-recorded-after-start", recordId: opening.id });
    }
  }

  // Payouts: only those paid outside leave the portfolio. Reinvested and Cash payouts stay inside.
  for (const payout of input.distributions) {
    if (inWindow(payout.paidOn) && payout.treatment === "paidOutside") {
      flows.push({ date: payout.paidOn, amountInr: distributionNetAmount(payout).toString(), source: "distribution", id: payout.id });
    }
  }

  // Market holdings at the end date, valued as the Dashboard values them. Pass the
  // records themselves, not copies: calculateHoldings reuses the Dashboard replay
  // only for identical inputs (#138).
  const tradesToEnd = input.trades.filter((trade) => (getCalendarDatePart(trade.date) ?? "") <= end);
  const holdings = calculateHoldings({
    assets: input.assets, openingPositions: input.openingPositions, quoteCache: input.quotes,
    trades: tradesToEnd.length === input.trades.length ? input.trades : tradesToEnd,
    now: calendarDateToLocalDate(end) ?? new Date(end),
  });
  const terminals: string[] = [];
  const valueDates: string[] = [];
  for (const holding of holdings) {
    const asset = holding.asset;
    if (asset.currency !== "INR") {
      issue(asset.id, "foreign-currency");
      continue;
    }
    const quote = input.quotes[asset.id];
    const quoteIssue = terminalQuoteIssue(quote, end);
    const units = decimal(holding.calculationBasis?.totalUnits ?? holding.totalUnits);
    if (quoteIssue === "missing-quote" || !quote) {
      // No usable price: valued at what was paid, so it neither adds nor hides a gain.
      terminals.push(decimal(holding.calculationBasis?.totalInvested ?? holding.totalInvested).toString());
      limitations.push({ assetId: asset.id, limitation: "price-missing-at-cost" });
      continue;
    }
    if (quoteIssue && quoteIssue !== "stale-quote") {
      issue(asset.id, quoteIssue);
      continue;
    }
    if (quoteIssue === "stale-quote") limitations.push({ assetId: asset.id, limitation: "stale-price" });
    if (quote.source === "manual") limitations.push({ assetId: asset.id, limitation: "manual-price" });
    terminals.push(units.times(quote.price).toString());
    valueDates.push(getCalendarDatePart(quote.asOf)!);
  }
  // Every asset that can pay out and was held in the period needs payouts recorded from then on.
  const heldAtEnd = new Set(holdings.map((holding) => holding.asset.id));
  const payoutCoverageGaps: PayoutCoverageGap[] = [];
  for (const asset of input.assets) {
    if (asset.assetClass === "crypto" || asset.assetClass === "cash") continue;
    const tradeDates = input.trades.filter((trade) => trade.assetId === asset.id)
      .map((trade) => getCalendarDatePart(trade.date)).filter((date): date is string => Boolean(date));
    if (!heldAtEnd.has(asset.id) && !tradeDates.some(inWindow)) continue;
    const openings = input.openingPositions.filter((item) => item.assetId === asset.id);
    const earliest = openings.some((item) => item.date === null) ? null
      : [...tradeDates, ...openings.map((item) => getCalendarDatePart(item.date!) ?? start)].sort()[0] ?? null;
    const required = earliest === null || earliest < start ? start : earliest;
    const coverage = input.distributionCoverage.find((item) => item.assetId === asset.id);
    if (!coverage || coverage.from > required) {
      limitations.push({ assetId: asset.id, limitation: "payouts-not-recorded" });
      payoutCoverageGaps.push({ assetId: asset.id, requiredFrom: required });
    }
  }

  // Accounts: their own flows, reclassified by where the money came from or went.
  const ppfEntries = new Map(input.ppfLedgerEntries.map((entry) => [entry.id, entry]));
  const epfEvents = new Map(input.epf.events.map((event) => [event.id, event]));
  const cashLinkedEpf = new Set(input.cashEntries.map((cash) => cash.linkedEpf?.eventId).filter(Boolean));
  const futuresInternal = new Set(input.futuresAccounts.flatMap((account) => account.events
    .filter((event) => event.type === "transfer" && event.transferBoundary === "internal").map((event) => event.id)));
  // A fixed deposit's move to or from Cash stays inside the portfolio (#763).
  const cashLinkedFixedDeposits = new Set(input.fixedDeposits.flatMap((deposit) => [
    ...(deposit.fundedFromCash ? [fixedDepositFlowId(deposit.id, "open")] : []),
    ...(deposit.closure?.toCash ? [fixedDepositFlowId(deposit.id, "close")] : []),
  ]));
  const accounts: AccountXirrOutcome[] = [
    ppfXirrFlows(input.ppfAccounts, input.ppfLedgerEntries, end),
    epfXirrFlows(input.epf, end, input.today),
    futuresXirrFlows(input.futuresAccounts, input.cashEntries, end),
    fixedDepositXirrFlows(input.fixedDeposits, end),
  ];
  for (const account of accounts) {
    // A problem tied to a record before the period is covered by the opening value.
    for (const item of account.reasons) {
      if (item.reason === "epf-history-incomplete") limitations.push({ assetId: item.assetId, limitation: "epf-history-incomplete" });
      else if (!item.recordId || inWindow(recordDates.get(item.recordId) ?? null)) reasons.push(item);
    }
    for (const item of account.limitations) {
      if (!item.recordId || inWindow(recordDates.get(item.recordId) ?? null)) limitations.push(item);
    }
    for (const flow of account.flows) {
      if (flow.opening) {
        if (flow.date > start && flow.date <= end) {
          // Opened after the start: its starting balance is money put in on that date.
          flows.push({ date: flow.date, amountInr: flow.amountInr, source: "account", id: flow.id });
          limitations.push({ assetId: flow.id, limitation: "account-opened-after-start" });
        } else if (inception && flow.date === start) flows.push({ date: flow.date, amountInr: flow.amountInr, source: "account", id: flow.id });
        continue;
      }
      if (!inWindow(flow.date)) continue;
      const ppf = ppfEntries.get(flow.id);
      const epf = epfEvents.get(flow.id);
      if (ppf && (ppf.type === "contribution" || ppf.type === "withdrawal")) {
        if (ppf.fundingSource === "cash") continue;
        if (ppf.fundingSource !== "external") limitations.push({ assetId: `ppf:${ppf.accountId}`, limitation: "ppf-funding-assumed", recordId: ppf.id });
      } else if (epf) {
        const original = epf.type === "reversal" ? epfEvents.get(epf.reversesId) : undefined;
        if (cashLinkedEpf.has(epf.id) || (original && cashLinkedEpf.has(original.id))) continue;
        if (epf.type === "withdrawal" && epf.destination === "unknown") {
          limitations.push({ assetId: `epf:${epf.accountId}`, limitation: "epf-withdrawal-assumed", recordId: epf.id });
        }
      } else if (futuresInternal.has(flow.id) || cashLinkedFixedDeposits.has(flow.id)) {
        continue;
      }
      flows.push({ date: flow.date, amountInr: flow.amountInr, source: "account", id: flow.id });
    }
    for (const terminal of account.terminals) {
      terminals.push(terminal.amountInr);
      valueDates.push(terminal.valueAsOf);
    }
  }

  const cashBalance = calculateCashBalance([...input.cashEntries], calendarDateToLocalDate(end) ?? new Date(end));
  if (cashBalance !== 0) terminals.push(decimal(cashBalance).toString());

  if (!reasons.length && !flows.length) issue(portfolio, "no-purchases");
  if (reasons.length) return { status: "unavailable", reasons };

  flows.sort(compareFlows);
  const terminalValue = sumFinancialValues(terminals);
  const allFlows = terminalValue.isZero() ? flows
    : [...flows, { date: end, amountInr: terminalValue.toString(), source: "terminal" as const, id: portfolio }];
  return {
    status: "ready",
    flows: allFlows,
    startDate: inception ? flows[0].date : start,
    endDate: end,
    valueAsOf: valueDates.length ? valueDates.sort()[0] : null,
    limitations,
    includedAssetIds: [...holdings.map((holding) => holding.asset.id), "cash",
      ...input.ppfAccounts.map((account) => `ppf:${account.id}`), ...input.epf.accounts.map((account) => `epf:${account.id}`),
      ...input.futuresAccounts.map((account) => `futures:${account.id}`),
      ...input.fixedDeposits.filter((deposit) => deposit.startDate <= end).map((deposit) => `fd:${deposit.id}`)],
    payoutCoverageGaps,
  };
}
