import type {
  CashEntry,
  Distribution,
  FixedDeposit,
  MonthlyPerformanceBasis,
  MonthlySnapshot,
  OpeningPosition,
  PpfLedgerEntry,
  Trade,
} from "@/src/types";
import {
  decimal,
  type FinancialDecimalInstance,
  normalizeMoney,
  normalizePercentage,
  sumFinancialValues,
} from "@/src/domain/precision";
import { getOpeningPositionHistoryDate } from "@/src/domain/openingPositions";
import { tradeFlow } from "@/src/domain/xirrInputs";

export type MonthlyPerformanceUnavailableReason =
  | "ambiguous-cash-flow"
  | "invalid-denominator"
  | "legacy-snapshot"
  | "manual-snapshot"
  | "ppf-reconciliation"
  | "unknown-opening-position-date"
  | "missing-previous-snapshot"
  | "non-consecutive-snapshot"
  /** This month or the month before no longer matches current records (#747). */
  | "out-of-date-snapshot";

export type MonthlyPerformanceResult = {
  denominator: number | null;
  marketMovement: number | null;
  marketMovementPct: number | null;
  netExternalFlow: number | null;
  reason: MonthlyPerformanceUnavailableReason | null;
  status: "available" | "partial" | "unavailable";
  totalValueChange: number | null;
};

type ExternalFlow = {
  amount: FinancialDecimalInstance;
  date: string;
};

function utcMonthKey(date: Date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(
    2,
    "0",
  )}`;
}

function isWithinMonth(isoDate: string, targetMonth: string) {
  return utcMonthKey(new Date(isoDate)) === targetMonth;
}

function flowWeight(isoDate: string, targetMonth: string) {
  const date = new Date(isoDate);
  const [yearValue, monthValue] = targetMonth.split("-");
  const daysInMonth = new Date(
    Date.UTC(Number(yearValue), Number(monthValue), 0),
  ).getUTCDate();

  return decimal(daysInMonth - date.getUTCDate() + 1).dividedBy(daysInMonth);
}

function classifyCashEntry(entry: CashEntry): ExternalFlow | "ambiguous" | null {
  if (
    entry.type === "addition" &&
    entry.purpose === "capitalContribution"
  ) {
    return { amount: decimal(entry.amount), date: entry.date };
  }

  if (entry.type === "withdrawal" && entry.purpose === "withdrawal") {
    return { amount: decimal(entry.amount).negated(), date: entry.date };
  }

  // Historical Progress excludes Futures, so its Cash leg crosses this report's
  // boundary even though the paired movement is internal to the whole portfolio.
  // EPF account history is also outside this report until its scoped integration.
  if ((entry.purpose === "futuresTransfer" && entry.linkedFutures) ||
      (entry.purpose === "epfTransfer" && entry.linkedEpf)) {
    return {
      amount: entry.type === "addition" ? decimal(entry.amount) : decimal(entry.amount).negated(),
      date: entry.date,
    };
  }

  // An unlinked trade payment counts as money crossing the edge, matching
  // whole-portfolio XIRR: it cancels its unlinked trade, which counts as money
  // from outside, so nothing is doubled (#647).
  if (!entry.linkedTradeId &&
      ((entry.type === "withdrawal" && entry.purpose === "purchaseFunding") ||
       (entry.type === "addition" && entry.purpose === "saleProceeds"))) {
    return {
      amount: entry.type === "addition" ? decimal(entry.amount) : decimal(entry.amount).negated(),
      date: entry.date,
    };
  }

  // A payout into Cash is return earned inside the portfolio, not new money.
  if (
    (entry.type === "withdrawal" && entry.purpose === "purchaseFunding") ||
    (entry.type === "addition" && entry.purpose === "saleProceeds") ||
    (entry.type === "addition" && entry.purpose === "distribution" && entry.linkedDistributionId) ||
    (entry.purpose === "ppfTransfer" && entry.linkedPpf) ||
    // Fixed deposits are inside month-end snapshots (#763): money moved between them and Cash stays inside.
    (entry.purpose === "fixedDepositTransfer" && entry.linkedFixedDeposit)
  ) {
    return null;
  }

  return "ambiguous";
}

export function buildMonthlyPerformanceBasis({
  cashEntries,
  distributions,
  fixedDeposits = [],
  openingPositions,
  ppfLedgerEntries = [],
  targetMonth,
  trades,
}: {
  cashEntries: CashEntry[];
  /** Reinvested payouts fund their linked buy from inside the portfolio. */
  distributions: Distribution[];
  fixedDeposits?: readonly FixedDeposit[];
  openingPositions: OpeningPosition[];
  ppfLedgerEntries?: PpfLedgerEntry[];
  targetMonth: string;
  /** Trades in this report's scope: supported assets after any opening cutover. */
  trades: Trade[];
}): MonthlyPerformanceBasis {
  const externalFlows: ExternalFlow[] = [];
  let hasAmbiguousCashFlow = false;

  for (const entry of cashEntries.filter((item) =>
    isWithinMonth(item.date, targetMonth),
  )) {
    const classified = classifyCashEntry(entry);

    if (classified === "ambiguous") {
      hasAmbiguousCashFlow = true;
    } else if (classified) {
      externalFlows.push(classified);
    }
  }

  if (hasAmbiguousCashFlow) {
    return {
      reason: "ambiguous-cash-flow",
      status: "unavailable",
      warnings: [
        "Monthly performance is unavailable because at least one cash flow has unknown semantics.",
      ],
    };
  }

  const monthTrades = trades.filter((trade) => isWithinMonth(trade.date, targetMonth));
  if (monthTrades.some((trade) => trade.type === "transferIn" || trade.type === "transferOut")) {
    return {
      reason: "ambiguous-cash-flow",
      status: "unavailable",
      warnings: [
        "Monthly performance is unavailable because a holding was transferred in or out without a market value.",
      ],
    };
  }

  // A trade without a Cash leg was paid from, or paid into, money outside
  // CogVest, as whole-portfolio XIRR treats it (#647).
  const cashLinkedTradeIds = new Set(cashEntries.map((entry) => entry.linkedTradeId).filter(Boolean));
  const reinvestedBuyIds = new Set(distributions
    .filter((distribution) => distribution.treatment === "reinvested")
    .map((distribution) => distribution.linkedTradeId));
  for (const trade of monthTrades) {
    if (trade.type !== "buy" && trade.type !== "sell") continue;
    if (cashLinkedTradeIds.has(trade.id) || reinvestedBuyIds.has(trade.id)) continue;
    externalFlows.push({ amount: tradeFlow(trade).negated(), date: trade.date });
  }

  const monthPpfEntries = ppfLedgerEntries.filter((entry) =>
    isWithinMonth(entry.date, targetMonth),
  );
  if (monthPpfEntries.some((entry) => entry.type === "reconciliation")) {
    return {
      reason: "ppf-reconciliation",
      status: "unavailable",
      warnings: [
        "Monthly performance is unavailable because a PPF balance was reconciled during this month.",
      ],
    };
  }

  for (const entry of monthPpfEntries) {
    // A PPF entry paid from or into Cash moved money inside this boundary.
    if ((entry.type === "contribution" || entry.type === "withdrawal") && entry.fundingSource !== "cash") {
      externalFlows.push({
        amount:
          entry.type === "contribution"
            ? decimal(entry.amount)
            : decimal(entry.amount).negated(),
        date: entry.date,
      });
    }
  }

  // A fixed deposit not paid from Cash is new money; a payout not into Cash leaves the portfolio.
  for (const deposit of fixedDeposits) {
    if (!deposit.fundedFromCash && isWithinMonth(deposit.startDate, targetMonth)) {
      externalFlows.push({ amount: decimal(deposit.principal), date: deposit.startDate });
    }
    const closure = deposit.closure;
    if (closure && !closure.toCash && isWithinMonth(closure.date, targetMonth)) {
      externalFlows.push({ amount: decimal(closure.amountReceived).negated(), date: closure.date });
    }
  }

  const unknownDatePositionRecordedThisMonth = openingPositions.some(
    (position) =>
      position.date === null &&
      !position.measuredAsOf &&
      getOpeningPositionHistoryDate(position)?.slice(0, 7) === targetMonth,
  );

  if (unknownDatePositionRecordedThisMonth) {
    return {
      reason: "unknown-opening-position-date",
      status: "unavailable",
      warnings: [
        "Monthly performance is unavailable because an opening position has an unknown first-purchase date.",
      ],
    };
  }

  for (const position of openingPositions) {
    const effectiveDate = getOpeningPositionHistoryDate(position);
    if (!effectiveDate || !isWithinMonth(effectiveDate, targetMonth)) continue;
    externalFlows.push({
      amount: decimal(position.quantity).times(position.averageCostPrice),
      date: effectiveDate,
    });
  }

  return {
    netExternalFlow: normalizeMoney(
      sumFinancialValues(externalFlows.map((flow) => flow.amount)),
    ),
    status: "complete",
    warnings: [],
    weightedExternalFlow: normalizeMoney(
      externalFlows.reduce(
        (total, flow) =>
          total.plus(
            flow.amount.times(flowWeight(flow.date, targetMonth)),
          ),
        decimal(0),
      ),
    ),
  };
}

/** The calendar month before a `YYYY-MM` month. */
function previousCalendarMonth(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  return monthNumber === 1
    ? `${year - 1}-12`
    : `${year}-${String(monthNumber - 1).padStart(2, "0")}`;
}

export function calculateMonthlyPerformance(
  previousSnapshot: MonthlySnapshot | undefined,
  snapshot: MonthlySnapshot,
): MonthlyPerformanceResult {
  if (!previousSnapshot) {
    return {
      denominator: null,
      marketMovement: null,
      marketMovementPct: null,
      netExternalFlow: null,
      reason: "missing-previous-snapshot",
      status: "unavailable",
      totalValueChange: null,
    };
  }

  const totalValueChangeDecimal = decimal(snapshot.portfolioValue).minus(
    previousSnapshot.portfolioValue,
  );
  const totalValueChange = normalizeMoney(totalValueChangeDecimal);
  const basis = snapshot.performanceBasis;

  // The flow basis covers only this month; across a gap, deposits in the
  // missing months would be counted as market movement (#714).
  if (previousSnapshot.month !== previousCalendarMonth(snapshot.month)) {
    return {
      denominator: null,
      marketMovement: null,
      marketMovementPct: null,
      netExternalFlow: null,
      reason: "non-consecutive-snapshot",
      status: "unavailable",
      totalValueChange,
    };
  }

  if (!basis) {
    return {
      denominator: null,
      marketMovement: null,
      marketMovementPct: null,
      netExternalFlow: null,
      reason: "legacy-snapshot",
      status: "unavailable",
      totalValueChange,
    };
  }

  if (basis.status === "unavailable") {
    return {
      denominator: null,
      marketMovement: null,
      marketMovementPct: null,
      netExternalFlow: null,
      reason: basis.reason,
      status: "unavailable",
      totalValueChange,
    };
  }

  const marketMovementDecimal = totalValueChangeDecimal.minus(
    basis.netExternalFlow,
  );
  const denominatorDecimal = decimal(previousSnapshot.portfolioValue).plus(
    basis.weightedExternalFlow,
  );
  const marketMovement = normalizeMoney(marketMovementDecimal);
  const denominator = normalizeMoney(denominatorDecimal);
  const hasValidDenominator = denominatorDecimal.greaterThan(0);

  return {
    denominator,
    marketMovement,
    marketMovementPct:
      hasValidDenominator
        ? normalizePercentage(
            marketMovementDecimal.dividedBy(denominatorDecimal).times(100),
          )
        : null,
    netExternalFlow: basis.netExternalFlow,
    reason: hasValidDenominator ? null : "invalid-denominator",
    status: hasValidDenominator ? "available" : "partial",
    totalValueChange,
  };
}
