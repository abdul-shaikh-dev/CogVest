# V1 Screen Baseline

This is the accepted V1 screen contract for CogVest UI implementation work.
It remains the baseline, not a description of every shipped V2 capability:
approved V2 issues and `docs/roadmap/v2-behaviour-spec.md` supersede its V1-only
exclusions where applicable (including the implemented Minimal Mode).
Use it with `DESIGN.md` and these supporting sources:

- Financial labels and formats: `docs/design/financial-label-format-contract.md`
- UX research baseline: `docs/design/v1-ux-research-baseline.md`
- Current emulator evidence: `docs/testing/artifacts/visual-qa/latest/`

The external mockup used during review is not a future dependency. This file
and `DESIGN.md` define the contract; emulator screenshots are verification
evidence, not design instructions.

## Product Direction

CogVest V1 should feel like a premium private investment ledger:

- calm true-dark Android UI
- portfolio-first, not trading-first
- Excel-grade tracking concepts without spreadsheet density
- readable INR values with value masking support
- local-first trust visible in the UI
- green used only for active state, primary action, and positive financial state
- statement-summary screens that answer first, show evidence second, and place
  actions last

Do not add Minimal Mode, LTCG UI, advanced market-price history, arbitrary
spreadsheet import, full-record export/restore,
multi-portfolio behavior, auth, cloud sync, analytics, or trading-app visuals in
V1 design or implementation unless a later issue explicitly changes scope.

## Screen Set

V1 primary tabs:

- Dashboard
- Holdings
- Progress
- Cash
- Settings

Add Holding is a secondary flow launched from Dashboard/Holdings, not a main
bottom tab in the accepted V1 baseline.

Record purchase is a separate secondary flow, reachable from Holdings' Add menu
and focused holding details. `Add existing holding` records an opening balance;
`Record purchase` selects an identity, captures execution details and reviews a
linked Cash debit before atomic save. It does not use execution price as a
current quote. Back preserves phase values; leaving an unfinished draft requires
confirmation. Aggregate review amounts respect value masking.
Purchase review separates quantity, per-unit price, fees and date into labeled
values. Group cash debit and available Cash below a divider, with the debit
emphasized and cash values stacked at enlarged text sizes. Keep the linked
withdrawal explanation and explicit confirmation; do not imply the purchase
price is a current quote or change the established masking scope.

Holdings may also launch the constrained V1 CSV onboarding flow. Its screen must
use the same calm hierarchy as Quick Setup: select one file, resolve rows in
place, show currencies and valuation completeness, then expose one atomic import
action. It must never resemble an editable spreadsheet grid.

## Dashboard

Dashboard answers the first five-second questions:

- What is my portfolio worth?
- How much did I invest?
- What is my P&L?
- How is the portfolio allocated?
- Is quote data fresh?

Baseline structure:

- local portfolio header naming current valuation, with mask and refresh actions
- large `Portfolio Value` hero
- total gain/loss context, invested value, P&L, and return
- current-month investment, savings, and cash-change context before allocation
  and snapshot explanation in the standard display mode
- compact visual allocation card with an `Open Holdings` action
- compact price freshness beside the hero, not a separate status card; an
  accessible `Price details` disclosure contains coverage counts and saved-quote
  movement. Stale/manual/missing prices and failed refreshes remain apparent
  while collapsed. Holdings P&L, not daily movement, is the primary return.
- compact next useful review action, such as `Open Progress` for month-end
  snapshot review when applicable

Dashboard uses current records and available prices, including recorded cash and
PPF balances; it must not label these values as the latest snapshot. Progress
uses stored month-end values and may legitimately differ. Do not imply every
price is live or attach a fresh timestamp merely because the screen was opened.
Missing valuations remain pending and actionable even while masked. Cash-only
and PPF-only portfolios must not show a fake market movement or a missing-price
warning merely because no market holdings require quotes.

The dashboard must not become a trading terminal. Avoid ticker feeds, noisy
daily movers, dense mini-widgets, and fake market history.

Dashboard refinement:

- Portfolio rollups belong near the top-level answer, not buried below every
  secondary card.
- Allocation must be visual and compact rather than row-heavy.
- Put a proportional track directly below each asset-class row, with shared
  category icons, emphasized percentages and aligned INR values. Under the
  hero value, invested and P&L sit side by side as a labelled pair, each label
  above its figure (#875). Below it, the yearly return (XIRR) tile says it
  covers everything including Cash, and the month tile shows money put in this
  month (`Nothing yet` when quiet). When P&L and XIRR point different ways, one
  line says what each measures. Preserve value masking and
  signed-exposure explanations; omit allocation tracks for negative cash.
  At enlarged text sizes, stack row labels above values rather than compressing
  financial text.
- Vague actions such as `Open` are not allowed. Dashboard actions must be wired
  to a real destination or removed.
- `Open Holdings` opens Holdings. `Open Progress` opens Progress.
- Use 20px cards, restrained green, Android/system typography, and calm quote
  copy.

## Holdings

Holdings replaces Excel rows with a durable position-review screen. It should
not repeat Dashboard's portfolio-value hero.

The focused-detail direction approved on 8 September 2026 supersedes the #278
visual hierarchy. Its preview and interaction contract live in
`docs/design/previews/holdings-focused-detail/` (PR #308). Search and existing
filters precede a grouped list with hairline row separators. The Standard row
has two lines (#873): name and current value, then instrument identity, honest
Manual provenance and weight on the left with the signed P&L amount and
percentage on the right. Labels are not repeated on every row; invested value
lives in holding details. Weight uses market holdings only, excluding cash and PPF, and must not
imply whole-portfolio allocation. Raw identifiers such as an ISIN belong in
holding details rather than the list. Incomplete allocation is explained once
rather than repeated on every row.

Keep list rows compact using 12dp vertical padding and 8dp gaps between groups,
without reducing font sizes or truncating financial values. The 3dp weight bar
uses that shared gap rather than extra top spacing. Large text and long names
may grow the row naturally; do not impose a fixed height.

Holdings rows show the P&L amount and percentage as one signed pair without
labels; the list footnote explains they are since investment. On narrow or
enlarged-text layouts the pair wraps below identity and weight rather than
clipping. A row whose valuation is pending shows its invested value in place of
P&L. Holding details and the Dashboard show invested and P&L as one labelled
pair (the shared `ValuePair`, #875); Add Holding review keeps separate labelled
`Holding P&L` and `Holding P&L %` metrics. Progress labels its pair Difference and Difference %, not P&L, because
the stored investment comparison is not lifetime profit. Minimal Mode keeps
its existing disclosures; this pattern applies when metrics are shown.

A row opens a separate full-height detail panel, not an inline expansion.
Explicit Back and Android Back return to the same list/search/filter/scroll
state. The panel follows answer, evidence, actions (#877). The answer is current
value with its compact Fresh, Stale, Manual, or Unavailable quote provenance, the
invested in remaining units beside the unrealised P&L amount and percentage as
a labelled pair (#875), and the annualised (XIRR) rate on its own line. Evidence follows: price
history, then the position (quantity, exact per-unit prices, allocation and first
recorded purchase, Unknown when history is incomplete), then how the XIRR was
worked out. One Actions group comes last: Enter manual price when valuation is
pending, Record purchase, Dividends and payouts, Sell / redeem, and View records,
which opens the records in place below it. Classification and the share and
purchase-date caveats close the panel in one line. Quote source and as-of context
stays beside the value it qualifies rather than below price history. Recorded
purchase history is not a claim about the acquisition date of remaining lots. Opening those child routes hides the panel without discarding
its state. Back or Cancel returns to the same holding and detail scroll position;
the next Back returns to the preserved list/search/filter/scroll state. A
successful correction returns to the same context with recalculated values. If
the holding no longer exists after a mutation, return safely to the preserved
list instead of reopening stale details.

Opening-position correction separates balance fields from optional investment
context. Notes, planned holding period and conviction share one disclosure;
existing context starts expanded, empty context starts collapsed, and hiding it
retains edits. Context validation errors reopen the disclosure. Save and Cancel
use full-width actions. Removal remains separate, with its effect on the opening
record, later transactions and history stated in the confirmation. Manual fallback
price guidance, unknown-date handling and masked-value reveal remain unchanged.

Sell / redeem labels the editable amount as the actual execution price. A saved
quote may seed that field once, but nearby copy identifies its source, age, and
freshness and tells the user to confirm it against the broker record. A quote
refresh must never overwrite an execution price the user has entered or cleared.
The proceeds preview is separate from entry fields. Net proceeds to Cash leads
once, followed by gross proceeds and fees, then remaining units and value under
After this sale. Keep the automatic cash-credit and separate-withdrawal guidance.
Entry field pairs stack at larger text sizes. Aggregate preview amounts retain
the existing masking and temporary-reveal behavior.

V3 issue #22 extends this same panel with Price history / Your holding value,
not a competing detail route. Its behavior and limits are defined in
`docs/roadmap/asset-history-contract.md`. Native-currency daily observations are
distinct from INR portfolio summaries and stored Monthly Progress snapshots.
History masking hides the plot and values, and Minimal Mode suppresses change
percentages. Preserve the explicit Back and existing correction actions.

Portfolio insights is a clearly actionable secondary link. Management,
transactions and full valuation detail remain under More. Masking is available
in the header and detail panel as well as More. Keep Add in the header with
single entry, Quick Setup, imports and Add PPF. Normal saved-price status belongs
in valuation details; refresh outcomes and incomplete valuations remain visible.
Filters use one explicit disclosure beside the list heading so the first holding
is not delayed by a wrapped chip row. The active non-All filter remains named on
the disclosure; opening it preserves the existing counted All / Winners / Losers /
High allocation choices. Enlarged text may stack the list heading, filter, and
insights actions. Do not shrink text to preserve a single control row.

PPF accounts use a counted destination alongside Market when both exist;
both taps and deliberate horizontal swipes switch destinations. Keep the tabs
below the shared header and above search or quote notices so their position does
not jump. Vertical scrolling, short/diagonal swipes, multi-touch and open detail
panels must not accidentally switch destinations.
PPF-only portfolios open their accounts. Do not put an absent-account promotion
above the market list. Existing/legacy PPF access must survive the hierarchy
change. Each account row leads with nickname/provider and confirmed balance, then
shows balance date, invested basis, and lifecycle context. The account detail
places Add entry, Import CSV, and ledger history immediately after the confirmed
balance and financial-year contribution context. Official interest, its separately
labelled estimate, and maturity/extension state follow as supporting account
evidence. Add/edit and ledger actions require a review step before saving.

Import CSV is a secondary action in the account's Ledger section.
Its separate screen offers a saved sample template, file selection, opening
checkpoint/date, included FY contributions and optional closing-balance check.
Keep file errors beside the picker. Preview displays old/new balances, coverage,
typed transactions and explicit replacement/repeated-row confirmations before
saving. Successful import returns to the existing account details, not a second
copy of that route. See `docs/testing/ppf-csv-import.md` for the data contract.

Legacy PPF-like records remain stored non-destructively. Before linking, show a
clear action to set up the dedicated account. After linking, exclude the legacy
record from visible holdings and totals so the confirmed account replaces it
without double counting. Do not show synthetic ticker, units, average cost,
live quote, market P&L, or loan controls for PPF.

Fixed deposits (#763) use a counted `FD` destination after Market, PPF and EPF.
Its header shows the held FDs' value, labelled as Debt. Rows lead with nickname
and bank, then the value today and a status line: "Accrued per receipt ·
matures …", "Matured … · record the payout", or the closure and its date.
Held FDs come first by maturity, closed ones after, latest first. The FD detail
shows the value (or amount received), the receipt fields, and Record payout,
Edit details and Delete. Record payout is primary once an FD has matured and
prefills the maturity date and receipt amount; before maturity it prefills an
early closure today. Paid from Cash and Paid into Cash are explicit Yes/No
choices; deleting an FD with Cash entries says Cash will change. The value is a
constant-rate estimate between the principal and the receipt amount; never
show an interest calculation, market P&L or a live quote for an FD.

Holdings should answer:

- What do I own?
- Which positions dominate the portfolio?
- Which holdings need review?
- Which holdings moved most?
- Is the portfolio concentrated?

Each holding's list row and focused detail panel together expose:

- asset name and symbol
- asset class and useful metadata
- current value, or an explicit valuation-pending state
- invested value
- quantity
- average cost
- current price or last traded price when available
- P&L and P&L %
- allocation percentage
- live/manual/stale quote state where relevant

When current valuation is pending, keep invested value visible but show current
value, P&L, P&L %, and allocation as unavailable rather than zero. Portfolio
totals must clearly remain incomplete until all material holdings are valued.

Rules:

- use filter chips with counts where useful
- keep the Add Holding entry point in the Holdings header
- keep Search and value masking available
- do not use spreadsheet-style columns or editable grids
- keep allocation visible for valued market holdings; its denominator excludes
  cash and PPF, unlike the Dashboard's total-portfolio allocation
- keep each row/card visually durable; holdings should not look like a quick
  trade feed
- put the list first; retain dominant position, distinct best return, top-three
  concentration and asset mix in on-demand insights rather than a pre-list grid
- do not lead with total holdings value unless the issue explicitly asks for a
  portfolio-value variant
- keep row hierarchy compact: asset/current value/P&L first; invested value,
  allocation, and quote state second; quantity, average cost, current price,
  sector, and notes can live in detail/expanded states
- preserve the implemented `All`, `Winners`, `Losers`, and `High allocation`
  filter semantics and ordering; new filters require a separate contract
- normal freshness is compact, but pending valuations and failed refreshes must
  remain honest and actionable. Preserve incomplete-total semantics and explicit
  manual provenance; do not make missing prices look successful
- empty portfolios prioritize setup; interrupted setup has a compact Resume
  action. No-search-results is distinct from no holdings

## Add Holding

Entry selectors distinguish `Stocks` and `ETFs` with the same unique accessible
names (#280). Keep `Equity` as their grouped portfolio-summary label; do not use
that shared label for two mutually exclusive entry choices. Existing instrument
options and internal `stock` / `etf` records are unchanged.

Add Holding is assisted capture, not a trading ticket. It is lookup-first and
explicit-selection-first.

V3 issue #23 extends this shared discovery flow with exact-match ranking,
clearable local recent searches, exchange/type filters and 20-result pages
(100 public-result cap). Saved assets stay first; manual entry remains separate
and reachable above results. See `docs/testing/advanced-asset-search.md` for the
behavior and verification contract. Optional provider logos are not required.
Discovery rows use explicit instrument and venue text instead of repeating the
same category as an icon.

Discovery uses a compact `1 of 4` progress indicator (`1 of 3` in Quick Setup),
with the current action and total exposed to accessibility. Later phases retain
their backward phase navigation and review safeguards. Do not repeat an `Asset`
section heading. The filter's selected value appears once, in its compact picker
beside secondary actions, not again as `Showing`. Keep recent searches collapsed
behind a count by default and manual entry visible above the results.

Required flow:

1. Search for an asset by familiar name or symbol.
2. Show result choices.
3. Require the user to tap `Select` before fields are autofilled.
4. Confirm provider metadata.
5. Allow manual entry as fallback.
6. Capture classification.
7. Capture position details.
8. Show derived preview.
9. Review and save.

Single-holding Back navigation follows Review -> Position -> Confirm details ->
Asset, consistently for the toolbar, footer, and Android system Back. Preserve
input between phases. Leaving Asset with unfinished input requires explicit
discard confirmation; Keep editing or dismissing the confirmation retains input.
Pristine entry and completed saves exit without an unsaved-draft prompt. Ignore
Back while saving and unregister the hardware handler when the route is inactive.
Rapid portfolio setup retains its separate guarded-exit behavior.

The UI must not auto-pick the first search result. Manual ticker/current-price
entry is a fallback, not the primary perceived path.
Autofilled ticker, instrument type, sector, currency, and price source must be
reviewable before save.

Mixed-name discovery results must make identity legible before selection. Show
the complete name, immediately followed by instrument type and venue: distinguish NSE/BSE company shares, ETFs,
mutual funds without an exchange listing, and crypto that is not an NSE/BSE
share. Keep relevance order, show the active filter near search, preserve
provider/ticker metadata, and offer retry after total lookup failure. Retry does
not select an asset or save portfolio data. Use separated rows rather than nested
cards and filled badges; keep explicit Select/Use actions and wrap long names.
Identical symbol/ticker values appear once, but different identifiers, currency
and provider source remain visible.

The visual pattern should use progressive disclosure. Do not show the full
search-result list, all metadata, all position fields, derived preview, and
final review as one long expanded form. After selection, collapse search into a
selected-asset summary and continue through metadata review, position details,
derived preview, and `Review and save`.

The #282 entry/review hierarchy keeps quantity, cost and optional valuation
primary. Date entry stays available; notes, conviction and planned holding days
are collapsed under `Add notes or a holding plan`. Disclosures retain input,
and invalid optional values must reveal their errors rather than silently block.
Review leads with the asset, honest price-source status, invested/current/P&L
values, quantity/cost/price and explicit no-cash-movement meaning. Save precedes
`Holding details & edits`, which retains asset/classification editing and
populated optional details. Do not show duplicate identifiers or empty planning
rows. Changing phases dismisses the keyboard and starts at the top; keep
continuation reachable with the Android keyboard docked. Quick Setup retains
its existing save-next/save-finish semantics and omits planning fields.
The form owns keyboard avoidance; do not apply a global screen change merely
for this flow. Date uses the full available width, and phase labels grow/wrap
at enlarged text instead of overflowing a fixed-height step row.

Classification and position entry use open sections. Position entry keeps the
selected asset name and identifiers above the fields. Review pairs invested and
current values, then groups the signed P&L amount and percentage under one label.
Retain unavailable valuation states, the no-cash-movement explanation and edits.

Required concepts:

- asset name
- ticker/symbol
- currency
- asset class
- instrument type
- sector/type metadata
- quantity
- average cost
- current price when fetched, or an optional manual fallback
- live/manual price source
- acquisition date
- optional conviction
- optional note

Current price is not required to preserve ownership. If lookup and manual
fallback are both unavailable, save the holding with valuation pending and give
the user clear refresh and manual-price recovery actions later.

### Quick Portfolio Setup

Transaction history import presents formats as compact, named radio rows with
their descriptions visible. PPF is a separate navigation row with a forward
chevron, not a fourth selectable format. Keep the file picker as the primary
action and file-acquisition instructions as a text disclosure. Preserve local
file handling, format limits, password visibility and all review safeguards.
Review uses prominent transaction counts, with nonzero conflicts/unsupported
counts distinguished without hiding their labels or zero states. Resulting
holdings and CAS scheme balances use labeled value columns rather than a prose
line. Matched holdings, scheme balances and resulting balances use disclosure
rows with expanded state. Blocking errors and replacement/corporate-action
consequences remain visible outside those disclosures.

Use Quick Portfolio Setup when the user is entering several existing holdings.

Dashboard and Holdings `Set up portfolio` open the same entry chooser as
Holdings `+`: single entry, multiple-entry setup, PPF, EPF, fixed deposit, holdings CSV, and
transaction/statement import. A saved setup session remains resumable.

Saving or editing a PPF account shows its saved details, not the initial asset
entry form. Accounts created through Quick Setup are recorded once in that
session and offer an explicit `Continue portfolio setup` action. Back/cancel
remain available. Show credited and estimated interest honestly; a starting
balance that includes unknown historical interest cannot establish lifetime P&L.
It is a focused full-screen flow, not a modal and not a spreadsheet grid.
PPF ledger entry keeps its essential fields visible, collapses optional notes
without discarding their value, and summarizes contribution limits before an
optional explanatory disclosure. The form must remain usable above the docked
Android keyboard at enlarged text sizes.

- Empty Dashboard leads with `Set up your portfolio` and keeps `Add one holding`
  as a secondary action.
- The Holdings `+` action offers `Add one holding` and `Add multiple holdings`.
- An active session uses `Continue portfolio setup` and states how many
  confirmed holdings are already saved.
- Reuse explicit search-result selection, provider quote/metadata provenance,
  manual fallback, optional current price, and optional/unknown first purchase
  date from Add Holding.
- Keep the setup path to Asset, Position, and Review. Do not show conviction,
  notes, or detailed metadata controls unless correction is required elsewhere.
- `Save & add next` and `Save & finish` persist the confirmed financial record
  before moving on. Never keep confirmed holdings only in draft state.
- Exiting preserves confirmed records and clearly warns that the unfinished
  on-screen entry will be discarded.
- Final review leads with aggregate portfolio values, calls out pending current
  prices, lists records confirmed in this setup, and ends at Dashboard.

## Progress

The V1 screen title is `Monthly Progress`; the tab label can be `Progress`.

Accepted chart direction:

- first graph: `Portfolio Growth` - total portfolio value vs invested value by
  month, with the subtitle `Portfolio value compared with invested capital`
- `Portfolio Growth` color contract: Portfolio line is green; Invested line is
  white and dashed
- second graph: `Asset Momentum` - asset values vs months
- cash is excluded from the asset-trend graph and tracked separately in Cash
- charts normally use stored monthly snapshots. Exception (#324): when missing
  historical PPF checkpoints block full snapshots, reconstruct a separate
  market-and-cash series from dated records and existing price evidence. Exclude
  all PPF consistently across every month, including linked legacy positions;
  never splice full snapshots into this series or persist it as complete totals.
  Label the scope beside the charts and selected values, disclose estimated
  prices, and suppress comparative return percentages for this partial view.
  Full snapshot review and Monthly History remain complete-snapshot-only.
- chart y-axis labels and chart-native value labels must obey value masking
- Y-axis labels and horizontal guides share the chart-native zero/half/maximum
  scale (two sections). Do not add a separately positioned label column.
- plot spacing and guide lengths fit the measured container; reserve a
  font-scaled axis gutter so narrow screens and enlarged text retain readable ticks
- one `Trends` range (`3M`, `6M`, `1Y`, `All`, `Custom`) sits above both
  chart cards and applies to both (#878)
- custom ranges use inclusive start and end months chosen from available stored
  snapshot months; do not present unavailable or hard-coded months. Month choice
  is year-first: keep the pending selection visible, expose only years containing
  valid choices, then show only valid stored months in the selected year. End
  choices exclude months equal to or earlier than the pending start month
- selecting a month updates a compact summary above the plot. Portfolio Growth
  compares investments (portfolio value less Cash) with invested value, so the
  figures add up: `Investments` beside `Vs invested` (amount and percentage),
  then `Invested`, under the caption `Vs invested · excludes Cash` (#878). The
  legend draws Invested dashed, as the plot does. Asset Momentum shows Equity, Debt, and Crypto values
  with percentage movement from the previous visible month.
- press and hold on a plot, then drag, to inspect a month; it uses the same
  selection as the Previous/Next controls. A swipe that moves before the
  200 ms hold scrolls the page without changing the inspected month. Each
  chart keeps accessible Previous/Next stored-month controls with disabled
  boundaries and a politely announced selected summary
- only one line is ever filled, so fills never overlap. Portfolio Growth fills
  softly under Portfolio down to zero. Asset Momentum stays unfilled while
  several classes show; a focused class gets the same soft fill in its own
  colour
- grouped chart summaries include the visible signed percentages, not only
  amounts. Explain first-visible-month and zero-baseline unavailable changes;
  when masked, announce only the month and that values are hidden. Decorative
  plot descendants must not become separate screen-reader stops. Runtime
  verification and remaining TalkBack checks are recorded in
  `docs/testing/chart-talkback-evidence.md` (#292).
- one month drives the monthly answer and both charts (#878). Choosing it in
  the answer's month chip, a chart's Previous/Next controls, or press-and-hold
  moves all three. A range that still covers the month keeps it; one that no
  longer does moves it to the range's latest month. Choosing a stored month
  outside the range widens the range to `All`. Series-colored enlarged points
  mark that selection
- chart markers are density-aware: retain regular markers through 12 stored
  months, reduce them for medium ranges, and show only the enlarged inspected
  point beyond 24 months. Do not remove observations from the line
- Asset Momentum normally retains its shared zero-based comparison scale.
  Selecting a legend item may isolate that asset on its own zero-based scale so
  smaller Debt or Crypto movement remains inspectable; name the focused scale
  and state that the other lines are hidden
- latest-in-range asset insights retain explicit month and comparison dates,
  distinct from the inspected month; hide them when values are masked
- CogVest owns month selection, figures, legend, masking, and accessibility text
- charts render with Victory Native on Skia (user decision, November 2026,
  replacing `react-native-gifted-charts`)
- x-axis labels should be sparse and chart-native: show the first month, a
  useful midpoint, and the latest month for longer ranges
- Long histories must retain every point inside the measured plot. Native label
  components must not inherit a single point's tiny spacing as their text width;
  first/last labels align inward and multi-year ranges include the year. Renderer
  geometry refreshes after layout changes without resetting month selection.
  At enlarged font sizes, portfolio-summary groups stack instead of overlapping.
- holding price history uses a padded visible-price scale when all visible
  observations are above zero. Disclose the non-zero axis start with its exact
  currency value; preserve source values and missing-date gaps. Holding-value
  history remains zero-based because quantity changes are part of that view.
  Previous/Next navigation names the selected observed date rather than an
  internal observation index
- Monthly History details compare the selected month with the previous calendar month
- the main Progress screen includes only a compact month-end snapshot CTA; the
  full snapshot capture flow belongs outside the main review surface
- the reading order is the monthly answer (`Month-end value` with its month
  chip, the value, then `Market change` beside `Monthly investment`), the
  snapshot status, a `Monthly history` row, then the `Trends` range and the
  charts (#878)
- each chart shows one concise date range and selected month, without repeated
  `Displayed range`, `Comparison`, or `Inspecting month` headings. Portfolio
  differences are labelled `Vs invested`, never investment return. Scope stays
  in the chart subtitle
- `Value by asset class` uses signed monthly value changes, with exact comparison
  months and unavailable reasons in accessibility labels. Missing calendar months
  break the plotted lines and show no change percentage across the gap. Entirely
  zero series are omitted, but a series with any nonzero value remains available
- routine snapshot status (up to date, showing stored history, checking,
  building, waiting for the first month-end) is a quiet chip; a status that
  needs attention keeps its Details card (#878). Selected estimated values carry
  a local estimate label. Full provenance and recovery actions stay in Details
- narrow enlarged-text charts use endpoint-only axis labels when three labels
  would crowd. All stored observations and selected-month controls remain intact
- choosing `Custom` opens a focused, cancellable range panel. Draft dates do not
  change either chart or the headline month; `Apply range` commits to both
  charts, and Android Back behaves like Cancel
- Monthly History opens in a panel, newest stored year and months first. Rows
  show total portfolio value and `Vs invested`: the same month's portfolio value
  less cash, compared with its recorded remaining invested basis. This excludes
  sold holdings and is not monthly return or lifetime profit. PPF uses its
  recorded balance-checkpoint basis, not reconstructed lifetime contributions.
  Invalid/inconsistent values or a nonpositive basis show no percentage. Mask
  both the comparison and its accessibility label with wealth values; zero is
  neutral. The year selector stays on one horizontally scrollable line.
  Details retain the immediately previous calendar-month value comparison,
  including cross-year January comparisons, with gaps/zero baselines unavailable.
  That change includes contributions and is not labelled investment return.
  Estimated status in a row concerns that month's values; previous-month
  estimate warnings remain in its detail comparison.
- Monthly History includes neutral value bars on a shared selected-year scale.
  These represent portfolio value, not performance. Omit bars when masked,
  when any value in that year is negative, or when the whole year is zero.
- tapping a month opens its dedicated detail view at the top of the same panel,
  not an accordion or stacked modal. Back restores the history year and scroll
  position; Android Back goes detail -> history -> Progress
- details retain portfolio/invested values, current/previous class values,
  allocation, cash and contribution-adjusted performance;
  masking and Minimal Mode apply throughout
- remove duplicate latest-asset badges and the secondary asset breakdown from
  the main chart surface. Charts retain oldest-to-newest plots and their
  selected-month controls
- automatic status explanations, warnings and optional correction stay reachable
  on demand; do not turn automatic snapshots into a required monthly form
- a long automatic backfill must never retain the idle "has not run yet" state
  while stored months are appearing. Show checked/total months, the month being
  checked and the latest stored month, and explain that CogVest must remain open.
  Hide the correction action until generation finishes because it cannot resolve
  an active provider lookup.
- snapshot status uses one clear state and next action: setup for an empty
  portfolio, no action while checking or waiting for the first completed month,
  retry for unavailable historical prices, Holdings for PPF or record gaps, and
  optional review only for complete or estimated stored snapshots
- incomplete PPF status states how many months lack a confirmed checkpoint;
  reconstructed history names its market-and-cash scope and latest available
  month. Neither state may imply that a partial chart is a full portfolio history.
- status details summarize repeated month failures instead of rendering one
  near-identical provider or PPF warning for every missing month. Group repeated
  failures by holding and affected range; name a verified successor listing
  window when that is the reason a month cannot be valued
- while automatic history is actively appending months, show a stable chart
  placeholder and mount the charts only after the backfill settles

Do not fake production chart history. If neither full snapshots nor explicitly
scoped reconstructed history is available, show an honest empty state. Missing
PPF history gets one actionable explanation, not a repeated warning per month.

Monthly Progress must preserve Excel parity concepts:

- portfolio value
- monthly gain/change
- equity value
- debt value
- crypto value
- invested value
- monthly investment
- cash context
- selected-month asset-class change and allocation context

## Cash Ledger

Cash is part of portfolio tracking but should stay visually separate from
asset-trend history.
Cash should feel like deployable capital and cash movement, not a placeholder.

Baseline structure:

- title `Cash Ledger`
- cash balance hero
- cash added and invested activity
- Deposit and Withdraw actions immediately below the balance; each opens a
  focused full-screen entry panel rather than an inline form below summaries
- invested cash is derived only from trustworthy linked investment accounting;
  do not expose a generic manual `Investment transfer` action
- recent ledger rows or a useful empty state

Group the balance and its Deposit/Withdraw actions together. Keep monthly
activity in one compact section without repeating its invested figure in a
separate sentence. History groups entries by calendar month, newest first,
with a day/direction column, concise movement type and signed INR amount.
Retain the original user label and notes. Full dates remain in accessibility
labels and review screens. Linked investments and Futures transfers keep their
review hints and original owner routes. Enlarged text stacks amounts beneath
entry details instead of squeezing them beside long labels.

Linked investment funding should reduce available cash exactly once. Empty cash
state should be acceptable and should not imply missing setup.

The #284 entry panel groups amount, full-width calendar date, label and optional
notes with the correctly named Save action. Notes are collapsed by default and
retain their draft value when hidden, cancelled, or resumed. Deposits are
investing capital contributions with no household-source selector; withdrawal
never pretends to be an investment purchase. Cancel and
Android Back return to the ledger without saving and keep the same-type draft
in memory. Switching entry type requires explicit discard when a draft exists.
Do not promise durable draft recovery. Save failure retains the form and values;
successful save closes it and updates the ledger once. Keep actions reachable
with a docked keyboard and enlarged text. Do not collect salary/household expenses
or add missing-income prompts. Preserve ambiguous legacy deposits until reviewed.

Manual Cash entry correction uses the saved label as context. Existing notes
start expanded; empty notes use Add note and retain edits when hidden. Save and
Cancel are full-width actions. Keep deletion separate from editing, and show its
balance/monthly-metric impact and irreversible warning in a contained confirmation
with Keep entry and Delete entry. Linked records and masked-entry reveal gates
retain their existing owner routes and restrictions.

## Settings

Settings should build trust.

Baseline groups:

- Keep the header free of repeated local-only claims; privacy details remain
  available under App information.
- Working preferences first: value masking with honest amount-only scope and
  Standard/Minimal display choices. Checked states must be accessible.
- Settings holds preferences, backup and app information only (#880). Tools are
  reached from the screen they act on: Futures, SIPs and Import from Holdings ›
  Add, and target allocation from the Dashboard allocation card, which shows a
  Set or Edit target mix row in Standard and Minimal.
- Appearance (System, Light, Dark) and Display (Standard, Minimal) are segmented
  controls exposed as named radio groups, with the selected Display description
  below. Both display choices retain their full accessibility hints. Segments
  wrap at enlarged text sizes rather than truncating. Keep masking as an open
  switch row with its amount-only scope visible, not a separate oversized card.
- The backup reminder is one row showing the current interval; it opens a short
  sheet with the four choices.
- Automatic backup (#899) is one row in the backup card: Off, On with the last
  backup time, or Needs attention. It opens its own screen: set-up (folder,
  passphrase twice) while off; status, Back up now, kept days, another folder
  and an inline-confirmed Turn off while on. A failure shows its message in the
  loss color with exactly one fix button, and a Dashboard note until a backup
  succeeds.
- Put backup/restore ahead of the App information group. Keep the
  unencrypted-backup and replacement warnings on their rows. Privacy, price
  disclosures and noninteractive About values follow together.
- Disclosures use up/down chevrons with expanded/collapsed accessibility state;
  backup destinations use forward chevrons. Passive information has neither a
  navigation indicator nor a button role. Decorative icons are not focus stops.
- Masked INR amounts use the fixed `₹••••` token, independent of magnitude or
  precision, and expose `Amount hidden` rather than the underlying amount to
  accessibility services. Quantities, percentages and per-unit prices remain
  visible under the established amount-only scope.
- Standard/Minimal option descriptions are the complete explanation; do not add
  a separate Minimal-mode nudge that repeats the same guidance.
- Minimal uses the same screens with a distinct default hierarchy (#507): value
  and allocation on Dashboard; identity, value and weight bars in Holdings; one
  portfolio trend in Progress. Invested/returns and comparisons/breakdowns have
  labelled disclosures; holding details retain performance. Keep warnings,
  history, essential actions, masking and minimum touch targets. Optional
  insights and guidance remain suppressed. Do not change calculations or
  compress text/touch targets to shorten the screen.
- Compact Privacy & storage disclosure: no account/cloud sync/analytics summary;
  app-private storage, separate-encryption limitation and disabled Android backup/
  transfer remain available in details, not implied to be encryption or recovery.
- Price information disclosure: separate price-update dates, sources and manual
  update counts. Explain that prices entered with initial holdings may also be in
  use and are not counted here; Dashboard remains the valuation-coverage surface.
  A provider-sourced saved price is not proof of current live availability; its
  date is not a last-refresh timestamp. Use plain language, not cache/API jargon.
- About: non-interactive INR reporting currency and actual configured app version
  (or explicit unavailable state), not a hard-coded Preview label.
- Hide unimplemented Clear local data rather than giving it a section or control.
  Do not introduce clearing/export/backup or change data storage in a hierarchy fix.

Do not show unsupported settings as if they work. V2/V3 features may be marked
as locked or future only if they appear at all.
Future controls should be hidden when they add clutter without helping local-
first trust.

## Backup Navigation And Feedback

- Review compares record counts in aligned This device / Backup columns,
  with the backup counts emphasized. At larger text sizes or narrow widths,
  show labeled value pairs below each record name instead of squeezing columns.
  Keep zero counts visible and each record's accessible label self-contained.
  Counts are not gains or losses; do not color differences as performance.
- Header, Android and gesture Back share the same stage behavior: confirmation
  returns to the populated review, review returns to file selection, and file
  selection/export exits the route. Errors keep the current stage's Back behavior;
  a failed replacement discards its stale review and returns to selection.
- While an operation is active, app navigation is blocked and the header Back
  button is visibly and semantically disabled. Android's file picker retains its
  own cancellation; cancelling it leaves the portfolio unchanged.
- Replacement always requires the separate destructive confirmation. Going back
  does not restore or silently accept the review.
- Export and failure updates use a polite live region. Successful restore keeps
  a readable acknowledgement outside the navigation tree that is reset after
  replacement; Open Dashboard or Android Back dismisses it. It is not replayed
  after a cold launch.

## Data Consistency Rules

- Dashboard totals, Holdings totals, allocation, and Progress snapshot values
  must be derived from the same domain functions.
- Mockup numbers are visual examples only; production screens must use stored
  local data or empty states.
- Persist raw user records. Derive portfolio values, P&L, allocation, and
  progression summaries.
- Monthly messages and change summaries must be deterministic templates derived
  from stored data, not AI-generated financial advice.
- P&L must not be communicated only by color; include signs, labels, or text.
- All INR wealth values must participate in value masking.

## Future Work Rule

Any UI PR that changes Dashboard, Holdings, Add Holding, Progress, Cash, or
Settings must compare against this baseline before merge. If the accepted
design changes, update this document and any maintained HTML preview affected
by that change.
