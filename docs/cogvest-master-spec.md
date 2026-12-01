# CogVest Product Spec

CogVest is an Android-first, local-first portfolio tracker for replacing the
user's Excel investment tracker with a calmer mobile workflow.

The product principle is:

> Premium UI outside. Excel-grade tracking logic inside.

CogVest should store user-entered records and derive portfolio views from pure
domain functions. It must not recreate Excel as a spreadsheet UI.

## Current Source Of Truth

For implementation, use `AGENTS.md`, this product spec, and the active GitHub
issue. Add `DESIGN.md` and `docs/design/v1-screen-baseline.md` for UI work, the
testing matrix for verification work, and roadmap/release documents only when
those boundaries are affected. Historical previews and completed plans are
supporting evidence, not sources of truth.

Cross-screen financial scope, comparison wording, and value/date formatting
follow `docs/design/financial-label-format-contract.md`.

### Active Version

V1, V2 (#137, verified in `docs/testing/v2-closeout-evidence.md`) and V3
(#138, closed 19 November 2026; re-check in
`docs/testing/2026-11-20-v3-closeout-rerun.md`) are complete. Stabilization
(#846) and the design pass (#862) closed on 29 November 2026. The current list
of work is the parity tracker #907; each item starts only when the user picks
it.

Shipped after the V3 core, through preview 1.0.43:

- Backup: optional passphrase protection (#760) and a last-backup reminder (#759).
- Optional app lock (#761).
- Target allocation and drift (#764).
- Benchmark XIRR comparison (#765).
- SIP templates confirmed each month (#766).
- Savings goals (#767).
- AMFI price history for mutual funds (#799).
- Imports:
  - EPFO passbook PDF import (#740);
  - PPF CSV import (#748);
  - share-to-import (#771).
- Progress: stale-month review (#747, #751).
- Fund and ETF sectors with a sector breakdown and international share (#823).
- Interface work (#782–#787), including a masked home-screen widget (#786).

Settings provides manual backup export and replacement-only restore. Restore
includes validation, a count preview and an explicit confirmation. Its
compatibility and recovery contract is in `docs/roadmap/backup-restore-contract.md`.

Deferred or parked:

- Font-size relaunch bugs #529 and #737.
- USD→INR conversion #762.
- Fixed deposits, NPS, gold and bonds #763.
- Binance history #247, which waits for a sample export.
- Application-layer encryption #218.
Minimal Mode uses the same screens with a quieter default hierarchy (#507).
Dashboard leads with value and allocation; invested amounts and returns expand
on demand. Holdings rows keep identity, value and weight, with invested and P&L
in holding details. Progress shows one portfolio trend; comparisons and asset
breakdowns expand on demand. History, warnings, essential records/actions,
masking and minimum touch targets remain available. Calculations and stored
records are identical in both modes. The descriptive behavior engine (#18) powers
Dashboard investment-pattern entries and read-only insight details (#19).
Holding duration (#20) is an on-demand informational reference for unambiguous
Indian listed-stock records, not tax eligibility or a tax calculator. ETF
classification and multi-lot histories remain explicitly unavailable. Optional
planned holding periods accompany acquisitions. Optional, locally dismissed
guidance (#21) explains these fields, Minimal Mode, and insight context only in
their relevant screens; it never blocks tracking and is hidden in Minimal Mode.
V1 exclusions below define the
V1 boundary, not a prohibition on approved V2 work. See
`docs/roadmap/v2-behaviour-spec.md` for that version's behavior contract.

## V1 Product Goal

V1 should let the user continue daily investment tracking without opening the
Excel tracker.

V1 answers:

- What do I own?
- How much did I invest?
- What is it worth now?
- What is my P&L and P&L %?
- How is my portfolio allocated?
- How much is in equity, debt, crypto, and cash?
- What changed this month?
- How much did I invest this month?
- How much did I add to and invest from my portfolio this month?
- Can I track cash and holdings locally on Android?

## V1 Scope

V1 includes:

- local-first Android app with Expo Router
- MMKV-backed Zustand store
- Add Holding assisted capture
- explicit asset lookup selection before autofill
- manual asset/price fallback
- live current quote fetching
- opening positions and holding records
- versioned aggregate-holdings CSV onboarding with preview, explicit identity
  resolution, and one atomic commit
- constrained, versioned, broker-neutral transaction CSV onboarding with
  preview, explicit identity resolution, reconciliation, and one atomic commit
- approved source adapters for Zerodha Equity Tradebook CSV and supported
  CAMS/KFintech detailed mutual-fund CAS PDFs, with explicit review/reconciliation
- derived Holdings, Dashboard, Cash Ledger, and Monthly Progress views
- cash ledger entries for typed additions and withdrawals; investment funding
  and sale proceeds must use explicit linked accounting rather than a confusing
  manual transfer mode
- monthly snapshots
- dedicated PPF accounts with confirmed balances and a contribution, official
  interest, withdrawal, and reconciliation ledger
- value masking
- optional conviction capture and not-enough-data state
- PC-only Android emulator verification
- local APK build/install verification

V1 does not include:

- Minimal Mode
- LTCG/tax UI
- advanced historical market charts
- arbitrary Excel or unsupported broker-specific statement import, full-record export, or
  restore
- backend, auth, cloud sync, analytics, or push notifications
- Play Store auto-submit
- PPF loans or loan repayment tracking

### V1 Local Privacy Contract

- Portfolio records are stored in CogVest's app-private Android storage.
- Android cloud backup, device-to-device transfer, and cross-platform transfer
  are disabled for app data.
- CogVest has no backend, account, cloud sync, or product analytics in V1.
- V1 relies on Android app isolation and the user's device security. CogVest
  does not add separate application-layer encryption to MMKV and must not claim
  that it does.
- Uninstalling CogVest, clearing its storage, or losing the device can
  permanently remove portfolio records without a separately saved backup.
  V3 adds explicit user-controlled backup files; it does not enable Android
  automatic backup, encryption, cloud sync, or scheduled exports. A chosen
  document provider may sync the file independently of CogVest; a backup is
  unencrypted unless the user protects it with a passphrase (#760).
- This policy applies to debug, preview, and production variants. Configuration
  generated by Expo prebuild must preserve the same exclusions.

## Data Model Principle

Persist raw records:

- holdings/opening positions
- buy, sell, transfer-in, and transfer-out transactions where supported by the
  source record
- cash entries
- monthly snapshots
- quote/manual price records
- preferences
- PPF accounts and their confirmed ledger entries

Derive:

- invested value
- current value
- P&L
- P&L %
- allocation
- total investment
- total current value
- monthly progression summaries
- dashboard rollups

All domain calculations must be pure functions under `src/domain/`.

### V1 PPF Contract

- PPF is an INR-only account product and contributes to the Debt allocation.
- A confirmed balance and its `balance as of` date form the account baseline.
  CogVest does not invent earlier deposits, interest credits, units, prices, or
  market quotes.
- PPF account validation is shown beside the field it describes. Review reveals
  and focuses the first invalid field without clearing any entered values, and
  user-facing errors use the same labels as the form.
- Contributions increase confirmed value and invested capital. Official
  passbook or provider interest credits increase confirmed value but not
  invested capital. Withdrawals reduce confirmed value and invested capital,
  with invested capital floored at zero. Reconciliation sets an absolute
  confirmed balance and records the reason for the correction.
- Estimated interest is informational and visually separate. It uses published
  Government of India rate periods and the statutory fifth-day/month-end
  balance rule only when sufficient ledger history exists. It never enters
  Dashboard, Holdings, allocation, or monthly snapshots until recorded as an
  official interest credit. It accrues from the latest official checkpoint
  (starting balance, interest credit, or reconciliation), even mid-year, because
  earlier monthly balances are unknown. Past the latest notified rate it shows
  the estimate through that month and says the next rate is not yet notified.
- The annual contribution minimum, maximum, and multiples-of-₹50 rules are
  presented as tracked context. Existing valid records are not silently changed.
- Maturity follows the 15-year scheme lifecycle. Contribution extensions use
  confirmed five-year blocks; continuation without contributions is a distinct
  state.
- Stored entries are ordered deterministically by date, recorded time, and ID.
  Entries on or before the confirmed baseline date are rejected so the baseline
  cannot be counted twice.
- PPF CSV import (#323, #748) reads `date,type,amount` plus optional
  `balance` and `note` in any order, day-first dates, ₹ and Indian grouping,
  and common bank type words; every file error is listed with its row and
  column. By default it adds to existing entries: rows already recorded
  (same type and amount within 3 days) or before the opening balance are
  skipped, rows that differ keep the user's amount unless they choose the
  file's, and entries linked to Cash are never changed. Replacing instead uses a
  user-confirmed opening checkpoint and complete subsequent history through
  today. Preview and reconciliation precede an atomic account-history update;
  conflicting existing history requires explicit replacement confirmation.
  Interest uses its effective/value date, never an inferred posting date, and
  remains separate from contributions. Duplicate re-import is a no-op; equal
  rows need confirmation as distinct transactions. Earlier unknown months are
  not fabricated. The detailed contract is `docs/testing/ppf-csv-import.md`.
- Existing synthetic PPF holdings are never deleted during migration. An
  explicit link preserves the original record for audit while excluding it
  from current and later portfolio totals once the dedicated confirmed baseline
  takes effect.
- PPF loans are outside V1. CogVest does not expose loan eligibility, balances,
  repayments, or interest calculations.

### V1 Cash Accounting Contract

- Opening positions represent an external baseline and do not create cash
  movements.
- A new buy must be funded from deployable tracked cash. Saving the buy and its
  linked cash withdrawal is one atomic store transition, and a buy above the
  available balance is rejected before mutation.
- A sale must add its net proceeds to deployable cash in the same atomic store
  transition. Money leaving the tracked portfolio is recorded separately as a
  withdrawal.
- The sale price is the actual execution price recorded by the user. A cached
  provider or manual quote may be offered once as a clearly qualified suggestion,
  but it is not an execution price and later quote updates never replace user input.
- Cash is money allocated to investing, not household income. New manual
  additions are capital contributions. Purchase funding, sale proceeds,
  Futures transfers, and withdrawals retain their distinct movement purposes.
- Salary, household expenses, and income-based investment/savings/expense rates
  are not collected or displayed. Snapshots retain monthly investment, invested
  capital, external flows, market change, and all valuation evidence.
- Persisted pre-contract additions migrate to legacy uncategorized entries so
  historical cash remains visible without guessing external-flow semantics.
- Schema 15 maps previous `income` additions to `capitalContribution` without
  changing IDs, amounts, dates, links, labels, or notes. It removes only snapshot
  `salary` and `monthlyExpense` metadata. Migration is durable and restart-safe;
  failure preserves the original data and enters blocking recovery.
- Monthly portfolio performance separates total value change from external cash
  flow. Capital contributions are inflows, withdrawals are
  outflows, and cash-funded buys or retained sale proceeds are internal transfers.
- Opening positions are external baseline additions for performance and use
  their recorded cost. Monthly investment remains an activity metric; it is not
  subtracted from portfolio value change.
- Market change equals total value change minus net external flow. Its percentage
  uses the previous portfolio value plus date-weighted external flow as the
  denominator. Missing, legacy, ambiguous, or non-positive-denominator inputs
  must show performance as unavailable rather than zero or a guessed return.
- A saved month CogVest once generated from records (automatic, or reviewed and
  saved by the user) is compared with what current records give for its
  invested value, Cash and monthly investment, at neutral prices so price
  updates never matter (#747). When they differ, the month says it doesn't
  match the records, its market change and the next month's are unavailable,
  and the user may recalculate it from records after a side-by-side comparison.
  Nothing changes without confirmation; typed-in and estimated months are not
  checked. The check runs in short slices so a long history never blocks the
  screen. Month detail shows where values came from: saved by you, automatic or
  estimated.
  Neutral prices include a neutral month-end close, so a month held before a
  later bonus or split is still checked (#750). Monthly History counts the
  out-of-date months and offers one review of all of them: each is listed with
  its saved and recalculated value, ticked by default, and the ticked months are
  replaced in one write, all or none (#751).
- Historical Progress excludes Futures. Linked Cash-to-Futures withdrawals and
  Futures-to-Cash additions cross that report's boundary at their actual INR Cash
  amounts (including conversion costs). They remain internal movements for
  whole-portfolio contribution accounting. Editing those movements refreshes
  affected generated Cash values and flow evidence atomically, without replacing
  historical prices or manual valuation overrides. Existing affected snapshots
  are repaired durably on hydration and backup restore without provider refetch.
  Aggregate-only legacy snapshots retain their values because correction
  provenance is unavailable; only previously complete flow evidence is refreshed.
- Snapshot writes and backup validation share real calendar-month, financial
  bounds, paise precision and class-total checks. Corrections/deletions persist
  before publishing. Existing inconsistent values stay intact for explicit
  correction in Progress; backup remains blocked until they are consistent.
  Month correction keeps the record ID but invalidates old-month flow evidence.

### V1 Currency And Quote Contract

- INR is the only reporting, transaction-entry, cash, quote, and snapshot
  currency supported in V1.
- Yahoo-assisted capture accepts supported NSE and BSE securities only. Foreign
  securities must be rejected before persistence instead of being aggregated
  as INR.
- CoinGecko current and historical crypto prices are requested in INR. The
  value is CoinGecko's globally aggregated market estimate expressed in INR,
  not a direct INR trading pair or an exchange-specific execution price.
- Selected lookup identity, ticker, exchange, currency, quote source ID, and
  provider quote provenance must survive review and save.
- Mutual-fund current valuations use AMFI's official catalogue by exact ISIN.
  This applies to mutual, liquid, and arbitrage fund instruments in either the
  Equity or Debt allocation bucket. The saved quote retains AMFI provenance and
  the published NAV date; CogVest does not fabricate a Yahoo ticker or exchange.
- AMFI NAVs use daily rather than intraday freshness semantics. Normal weekend
  age remains current, while an older catalogue date is shown as stale. Provider
  failures retain a valid cached or manual value and never invent a NAV.
- Yahoo and CoinGecko quotes are dated by the provider's market time, not the
  fetch, and keep the fetch time separately. A price is current when it was
  fetched within 15 minutes and its market time is at most four days old, so a
  weekend refresh shows Friday's close as current and dated Friday. Provider
  prices must be finite and above zero, and a quote without a market time is
  not accepted.
- Listed shares and ETFs have a second source (#906): the exchange's own
  published closing prices. A `.NS` ticker reads NSE's full bhavcopy
  (`sec_bhavdata_full_DDMMYYYY.csv`, equity series, EQ first); a `.BO` ticker
  reads BSE's UDiFF bhavcopy by symbol, scrip code or ISIN. The order is:
  1. Yahoo, as above.
  2. If Yahoo fails, times out, or returns a price whose market time is past
     the four-day window, the exchange's newest file from the last seven days.
     Each file is downloaded at most once per refresh, waits at most 20
     seconds, and is requested as `CogVest/1.0 (Android)` with no account or
     key.
  3. Otherwise the saved price stays, and the refresh reports both errors.
  An exchange close is used only when it is newer than both Yahoo's answer and
  the saved price, so a later Yahoo price is never replaced by an earlier
  close. It is saved with source `nse` or `bse`, dated at 15:30 India time on
  its trading day, labelled "NSE closing price" or "BSE closing price", and
  follows the same freshness rule. A listing is never priced from the other
  exchange. Price refresh is the only path that falls back; Add Holding, CSV
  import and price history still use Yahoo alone. Settings › Price information
  shows each source's last success and, while it is the latest outcome, its
  last error, kept on the phone outside records and backups.
- Asset and quote currency compatibility must be proven before a record enters
  INR totals, allocation, P&L, or monthly snapshots.
- Unsupported persisted records remain local and visible as excluded data; they
  must never be silently converted, deleted, or included in INR calculations.
- General foreign-asset portfolios, FX conversion, and user-selectable reporting
  currency remain outside V1.

V3 per-asset daily history (#22) is a separate native-currency display governed
by `docs/roadmap/asset-history-contract.md`. It does not change these V1 quote,
transaction, aggregation or snapshot rules. No historical USD value is relabelled
as INR using a current exchange rate.

### Core Tracking Accounting (#317)

- Holdings use moving weighted-average cost, not FIFO tax lots. Purchase fees
  increase acquisition basis; sale fees reduce net proceeds. An imported trade
  keeps its fees and taxes in its import record; a correction shows them
  read-only and counts them once, so fees cannot be typed on top. Partial
  disposals retain the same average cost for remaining units; a full exit
  clears basis.
- "Invested" in current holdings means the cost basis of remaining units, not
  lifetime cash contributed. Unrealized gain compares current value with that
  remaining basis. Transaction history shows realized gain per recorded sale:
  net proceeds minus the weighted-average basis removed at that sale.
- Realized gains are tracking figures, not tax gains or broker-matching claims.
  They remain available in Transactions after a full exit and are masked with
  other sensitive values. No historical FX or missing acquisition lots are guessed.
- Measured opening balances provide aggregate basis only after their cutover.
  Earlier transactions cannot create new linked cash movements against that
  balance. Unknown basis/history yields an unavailable realized gain, not zero.
- A linked sale must preserve nonnegative inventory throughout the dated record
  timeline, not merely leave a positive balance today. Corrections and deletions
  continue to rebuild from raw records under the same policy.
- Cash follows the same rule: every Cash change, manual or linked, must keep the
  dated Cash balance at or above zero on every date, not only today. A manual
  withdrawal, correction or deletion that would push any date below zero is
  refused, and the message names the first date that goes negative. A timeline
  that is already negative (recorded before this rule) stays loadable: a manual
  change is allowed when it does not move the first negative date earlier, so
  the person can repair the gap by recording the missing funding. Cash-funded
  purchases stay strict and name the shortfall date when they are refused.
- Basic duration keeps its existing supported single-known-acquisition scope;
  multiple acquisitions, aggregate acquisition dates, or dispositions do not
  imply a guessed age for the remaining units. Advanced tax reporting (#25) is
  not planned.

### V1 Financial Precision Contract

- Persisted financial fields remain finite JavaScript numbers under schema v7.
  V1 does not rewrite legacy records or migrate their representation.
- New and edited quantities are normalized to 8 decimal places. Unit prices,
  quote prices, and weighted average cost use 8 decimal places.
- INR cash amounts, fees, linked trade totals, and monthly snapshot values are
  normalized to 2 decimal places.
- Domain calculations use base-10 decimal arithmetic and do not round
  intermediate values. `ROUND_HALF_UP` applies only at defined record or output
  boundaries.
- Percentages are calculated from unrounded values and normalized to 2 decimal
  places at their output boundary.
- Sell and oversell comparisons use a `0.00000001` unit quantum. Cash and linked
  total comparisons use a `₹0.01` quantum.
- Legacy schema-v5 numbers remain readable as stored and are normalized only
  when the user creates or edits the owning record.
- Invariant tests must cover fractional crypto operations, fees, weighted
  average cost, complete sell/redeem cycles, positive and negative half
  boundaries, and representative Excel-parity totals.

## Screen Contract

Primary tabs:

- Dashboard
- Holdings
- Progress
- Cash
- Settings

Add Holding is a secondary flow launched from Dashboard/Holdings actions.
Quick Portfolio Setup is the first-run and multi-holding variant for entering an
existing portfolio without repeatedly returning to Holdings.

The V1 holdings CSV importer is a constrained Quick Setup entry path. It accepts
only the published versioned aggregate-opening-position template, requires
explicit correction of ambiguous/manual/existing rows, derives preview totals
through the same domain functions as manual setup, and commits all rows or none.
It is not arbitrary Excel import, broker statement ingestion, or backup/restore.
Transaction history uses the separate versioned transaction CSV contract below.

### V1 Transaction History CSV Import

The generic CSV contract accepts the published `cogvest-transactions-v1.csv`
format. Approved source-specific adapters additionally support the documented
Zerodha Equity Tradebook CSV and CAMS/KFintech detailed mutual-fund CAS PDF
layouts. These do not authorize arbitrary Excel files, other broker statements,
arbitrary PDFs, tax-lot files, or inferred corporate actions. See
`docs/onboarding/transaction-csv-import.md` for source limits and reconciliation.

CAS review retains an exact value-free cancellation notice without inventing a
trade or requiring the user's recollection. Exact dated, value-free address-update
and nominee-registration notices are counted as administrative notices, not
investment transactions. Import summaries show demergers only for holdings
affected by the current import, not unrelated saved equity holdings.
For a valid detailed CAS, the statement's normalized ISIN and scheme name form
the verified local mutual-fund identity. A fresh portfolio creates one local
holding per unique ISIN and groups every folio and transaction under it without
requiring provider search or per-transaction confirmation. Existing same-ISIN
assets are reused. Mutual fund is the instrument type, not an allocation class.
CogVest resolves the ISIN against AMFI's current scheme catalogue and uses its
structured category to place an unambiguous equity scheme in Equity or debt
scheme in Debt. For AMFI `Other` categories, only explicit canonical scheme-name
evidence may supply that allocation. Hybrid, arbitrage, commodity, contradictory,
and unavailable classifications require one Equity/Debt allocation choice for
the fund; that choice applies to all its transactions. CogVest must not invent an
exchange or quote-provider listing. AMFI failure never blocks statement parsing
or weakens reconciliation; it only moves uncertain funds to this classification
step. The final atomic batch confirmation and all reconciliation gates remain required.
Numeric/unknown financial events and
balance mismatches still block import. Nonzero statement-opening units must not
disappear: full-history rebuilds require a statement from before the first
investment; later-activity imports require a matching saved opening balance and
statement-boundary date. See the source contract for conservative coverage limits.

Tradebook review groups transactions by holding and preserves confirmed matches
while annual files are added/reordered. Exact symbol/exchange/currency matches
can be explicitly accepted as a batch; ambiguous identities still require a
choice. Different historical ISINs sharing a quote/canonical listing require
corporate-action review before acceptance; quote identity is not proof of equal
historical units. Review accounts for all parsed rows, including unresolved rows.
Supported NSE BE and BSE B equity executions must not be dropped from
cost/quantity history. Unknown series and missing corporate actions remain
blocked or explicitly surfaced, never inferred.

Each row must provide:

- `cogvest_version` equal to `1`
- `transaction_type`: `buy`, `sell`, `transferIn`, or `transferOut`
- `trade_date` as an exact ISO calendar date in `YYYY-MM-DD` form
- the asset identity as either `isin`, or both `exchange` and `symbol`
- the asset's native `currency`
- a positive `quantity`

`unit_price` is required for `buy` and `sell`. `acquisition_cost` is optional
for `transferIn` and, when present, is the per-unit acquisition cost used for
weighted-average reconciliation. `settlement_date`, `external_id`, `account`,
`fees`, `taxes`, `description`, and `notes` are optional metadata. Fees and
taxes are preserved as transaction metadata only in V1; they do not claim to
implement tax lots, FIFO, or cash reconstruction.

Recognized but unsupported event types, such as dividends, splits, bonuses,
interest, cash movements, and corporate actions, are surfaced by row and skipped
only after explicit dry-run review. CogVest never guesses an equivalent supported event. Current prices
from the quote service or an explicit manual valuation are used for current
value; transaction CSV data never overwrites current prices. When both exist,
the one with the later as-of time is used: a manual price saved after the cached
quote wins, and a newer fetched quote wins over an older manual price. The holding
shows which price it uses and its date. A quote refresh saves only the quotes it
fetched, skips an asset whose record or cached quote changed during the request,
and reports a failed save instead of failing silently.

Verified stock-split events from a bounded reviewed catalog apply during import
with a change summary and final batch confirmation, not per-event confirmation.
Coverage includes IRCTC's 2021 subdivision and Easy Trip's ordered November 2022
subdivision/bonus chain. Arbitrary CSV action rows and unknown events remain unsupported. Historical
Yahoo closes are treated as present-unit adjusted. For a complete verified event
chain, CogVest converts them back to the target month's units using catalog terms;
Yahoo event dates must cover the same adjustment dates, while Yahoo's lossy ratio
metadata is not authoritative. Converted cache records use the explicit
`reconciled-historical-close` basis. Unknown or missing event dates, legacy cached closes,
and current/manual price fallbacks across a later action stay unavailable. See the scope and
remaining gates in [the stock-split contract](onboarding/stock-split-contract.md).

Berger Paints' 2023, HDFC Bank's 2025, Reliance's 2024 and Easy Trip's November
2022/2024 verified bonuses are distinct non-purchase events with unchanged
tracking cost. Bounded coverage and delayed-availability
guard are documented in [the bonus-share contract](onboarding/bonus-share-contract.md).
This is not support for arbitrary zero-priced rows or unverified event chains.
Easy Trip histories through 2 March 2022 remain gated pending earlier-event
verification.

The bounded demerger catalog supports Reliance/Jio Financial (2023) and Tata
Motors/TMPV/TMCV (2025). Import derives the child entitlement and allocates the
parent's existing tracking cost using verified issuer percentages, without new
purchases or cash entries. Both holdings commit atomically; a measured opening
must reconcile with the shared history before a link is accepted. Reimports
cannot duplicate entitlements. Missing child prices, pre-listing values and
unresolved cross-event historical price units stay unavailable. Schema 13 stores
only the verified event/child link; cost and quantity remain derived. Arbitrary
demergers, fractional entitlements and tax-lot accounting remain unsupported.
See [the demerger contract and verification gates](onboarding/demerger-contract.md).

The import has two explicit modes:

- **Supplemental:** keep the existing opening position and add only rows after
  its confirmed cutover. The user must confirm `Holdings measured as of` for
  each affected opening position, using one shared date by default with
  per-holding correction. Rows on or before the cutover are rejected for this
  mode so the opening baseline is not counted twice.
- **Full history:** treat the imported rows as the complete event history for
  an affected holding. CogVest derives final quantity and moving weighted
  average cost, then compares the quantity and average cost through the
  cutover exactly with the existing opening position. The opening position is
  replaced only after an explicit confirmation and an exact match. Mismatches,
  oversells, multiple baselines, and unknown-cost `transferIn` rows remain a
  dry-run error and cannot be committed.

Quick Setup and Holdings share one guided source-import entry. It prioritizes
Zerodha Equity Tradebook CSV and detailed CAMS + KFintech CAS, keeps CogVest CSV
and the dedicated PPF path available, and explains how to obtain each supported
input before file selection. A portfolio with no opening positions or trades,
including a cash-only portfolio, does not choose an import mode up front; after
successful inspection CogVest rebuilds from the verified history. Existing
investment records receive a conservative supplemental recommendation only
after the file's source, coverage, transactions, and affected holdings are
known. Full-history replacement remains explicit and subject to exact
reconciliation and confirmation. External provider links are user initiated;
files and passwords remain local, and passwords are never saved. Maintained
source details live in [the guided source import contract](onboarding/guided-source-import.md).

Reconciliation adds quantity and cost basis for buys and costed `transferIn`
rows, reduces quantity for sells and `transferOut` rows, and keeps the moving
average cost unchanged when units are disposed. A `transferIn` without
`acquisition_cost` remains unresolved and cannot be committed in V1 because
CogVest cannot derive a trustworthy average cost.
V1 makes no FIFO, tax-lot, or realized-tax claim.

Every imported row carries source/version, batch, row, fingerprint, and supplied
external/account/description/fees/taxes metadata where present. Exact repeats
are idempotent. A repeated external ID or fingerprint with different business
data is a conflict and blocks the complete batch. Persistence is atomic and
recoverable: a failed or rejected batch changes neither transactions nor
opening positions. Historical transaction imports never create, update, or
reconstruct Cash Ledger entries.

Dashboard owns portfolio-level answers.

Holdings owns finding and reviewing positions: search, filters and compact
holding rows first, with allocation/concentration and position insights on
demand. Quote provenance and incomplete valuations remain explicit; management
actions are secondary. Real PPF accounts have a separate reachable destination,
not a setup promotion above market holdings.

Add Holding owns assisted capture: search, explicit result selection, provider
metadata review, position details, derived preview, and manual fallback.
An opening position can be saved without a current price when lookup is
unavailable. CogVest must preserve invested value, mark current valuation as
pending, and avoid presenting partial current value, P&L, allocation, or
month-end totals as complete. A later fetched quote or explicit manual price
resolves the pending state with source, currency, and as-of provenance.

Quick Portfolio Setup reuses the same lookup, quote provenance, validation, and
opening-position command, but removes conviction, notes, and detailed metadata
review from the primary path. Each confirmed holding is persisted immediately.
The resumable setup session stores only references to confirmed records; an
unfinished on-screen entry is discarded only after a clear exit warning.
Selecting an existing asset may update one unambiguous aggregate opening
position, but transaction history or multiple opening records must block any
silent merge or overwrite. The final review shows aggregate invested value,
current value, P&L, pending valuations, and a direct path to Dashboard.

Monthly Progress owns statement-style progress: `Portfolio Growth`,
`Asset Momentum`, a dated monthly answer, and compact snapshot status with
optional correction. `Monthly History` opens a newest-first yearly overview;
each month opens a dedicated breakdown, with Back restoring the history
position. A multi-month automatic backfill reports the month being checked,
checked/total progress, and the latest stored month while partial history grows;
it asks the user to keep CogVest open and does not offer correction until the
run finishes. Snapshot status distinguishes an empty portfolio, first-month
waiting, active generation, complete history, estimated prices, unavailable
historical prices, incomplete PPF history, other incomplete records, and
market-and-cash history reconstructed without PPF. Empty portfolios lead to
setup, provider price failures offer retry rather than correction, and PPF or
record gaps lead to Holdings. Detailed interaction and accessibility rules live
in the screen baseline (#275/#277/#351).

Cash Ledger owns deployable capital and cash movement.

Settings owns local-first trust, value masking, quote status, app metadata, and
clearly separated destructive/deferred actions. An optional "Block screenshots"
setting, off by default, sets Android FLAG_SECURE so screenshots, screen
recording and the recent-apps preview cannot capture the app.

## Design Direction

CogVest should feel:

- calm
- premium
- disciplined
- local-first
- low-noise
- Android-native
- long-term investing focused

Use true-dark surfaces, spacious cards, clear numeric hierarchy, restrained
green accents, and mobile-first grouped layouts. Do not create trading-app,
crypto-exchange, spreadsheet, or generic Material-template energy.

## Chart Direction

V1 Monthly Progress normally uses complete stored monthly snapshots. Under #324,
missing historical PPF checkpoints must not hide available market history:
reconstruct a separate chart-only market-and-cash series from dated records and
available price evidence, excluding all PPF consistently. Label the scope and
estimated prices explicitly, do not show gain comparisons, and never persist
partial chart values as full snapshots or mix them with stored full totals.
Full snapshot review and Monthly History remain complete-snapshot-only. Missing
valuations must not become zero points or silently bridged gaps.

The accepted charts are:

- `Portfolio Growth`: portfolio value against invested capital
- `Asset Momentum`: equity, debt, and crypto trends over months; cash excluded

Charts render with Victory Native on Skia.

Each chart owns independent `3M`, `6M`, `1Y`, `All`, and `Custom` range
controls. Custom ranges select inclusive start and end months from available
stored snapshots only. Selecting a chart month updates a CogVest-owned summary
panel with the exact values and change context; the chart library only draws.

## Verification

V1 dev-complete requires:

- `npm run test:v1:pc`
- Android Emulator launch
- local APK build/install on emulator
- core manual flows passing or defects logged
- seeded visual QA when validating screen parity

V1 release-candidate additionally requires:

- production AAB build success
- EAS build URL recorded
- Play Console internal testing upload ready/manual

