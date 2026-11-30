# Fixed Deposits (#763)

Fixed deposits are the first of the #763 holding types. Owner decisions,
30 November 2026: value accrues toward the maturity amount on the bank receipt;
Cash links are optional; the first version supports cumulative FDs only.

## Record

One stored record per FD, in `fixedDeposits` (portfolio schema V22):

| Field | Rule |
| --- | --- |
| `id` | Unique, stable. |
| `nickname` | 1–60 characters, e.g. "Emergency FD". |
| `institution` | 1–80 characters, the bank or lender. |
| `principal` | INR, more than 0, at most ₹100 crore, paisa precision. |
| `maturityAmount` | INR from the receipt, at least the principal and at most 10 times it. |
| `startDate` | Calendar date the money was deposited; not in the future. |
| `maturityDate` | After `startDate`, at most 20 years later. |
| `ratePercent` | Optional, 0–25, shown only; never used to value the FD. |
| `fundedFromCash` | True when a Cash withdrawal on `startDate` paid for it. |
| `closure` | Optional: `{ kind: "matured" \| "early", date, amountReceived, toCash }`. |
| `notes` | Optional, at most 500 characters. |
| `createdAt` | When it was recorded. |

All amounts are INR; FDs in other currencies are out of scope. At most 200
FDs. Interest-payout FDs are a later addition: a `kind` field defaulting to
cumulative can be added then without changing existing records.

## Value

For a calendar date `d`:

- Before `startDate`: not held.
- From `startDate` until `maturityDate`: the value grows from principal to the
  maturity amount at a constant rate,
  `principal × (maturityAmount ÷ principal) ^ (days since start ÷ term days)`,
  rounded to paisa. Shown as "accrued per receipt". No interest rate or
  compounding is assumed: at quarter ends this matches quarterly compounding,
  and between them it is a close, labelled estimate.
- From `maturityDate` until it is closed: the maturity amount, with a prompt to
  record what was received.
- From the closure date: not held. The amount received is the final value.

Invested value is the principal. FDs belong to the Debt allocation class.

## Cash

- **Paid from Cash.** When `fundedFromCash` is true, the FD owns one Cash
  withdrawal on `startDate` for the principal: purpose `fixedDepositTransfer`,
  id `fd:<id>:open`, linked to the FD. FDs booked before CogVest leave it off.
- **Received into Cash.** When a closure has `toCash`, the FD owns one Cash
  addition on the closure date for `amountReceived`, id `fd:<id>:close`.
- Legs are created, changed and deleted with their FD, like PPF Cash legs
  (D11). A leg that no longer matches its FD makes the portfolio invalid.

## Returns

- Investments XIRR: −principal on `startDate`; +amount received on the closure
  date, or the value on the end date while held.
- Whole-portfolio XIRR: money moved between Cash and an FD stays inside the
  portfolio. An FD not paid from Cash is new money in on `startDate`; a closure
  not paid into Cash is money out on its date.

## Delivery

Each step is one PR, "Related to #763" and "Related to #907":

1. Record, V22 storage and migration, backup/restore, Cash links, store actions.
2. Screens (add, edit, close, delete), Holdings, Dashboard totals and allocation.
3. XIRR, month-end snapshots and Progress, savings-goal sources.

Step 2 shows held FDs in Dashboard totals, invested capital and Debt
allocation, and counts an FD's principal as that month's investment.

Step 3 adds them everywhere else the portfolio is measured:

- **Returns** as above, with a note while a held FD's value is accrued per the
  receipt.
- **Month-end snapshots and Progress.** A held FD is Debt at its value on the
  month end, and its principal is invested. Its principal counts as that
  month's investment. For monthly performance, FD Cash legs are internal; an
  FD not paid from Cash is new money, and a closure not paid into Cash leaves.
  Saving, changing or deleting an FD refreshes saved automatic snapshots from
  its start month, as backdated Cash entries do (#714).
- **Savings goals.** A whole-portfolio goal counts held FDs, matching the
  Dashboard. A goal can also count chosen FDs: an optional `fixedDepositIds`
  on the chosen scope, absent on goals saved before. A paid-out FD counts as
  nothing, and a deleted one as missing.

## Verification

- Domain: value at the start, part-way, at maturity and after closure; the
  limits above; a principal equal to the maturity amount; leap years.
- Storage: V21 data migrates with no FDs; damaged FD records fail loading like
  other records; backups round-trip; Cash legs that disagree are rejected.
- Maestro per step, asserting stored values through e2e-evidence.
