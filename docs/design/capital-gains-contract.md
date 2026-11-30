# Capital Gains Report Contract (#900)

Status: **approved** by the owner on 30 November 2026, with the decisions below.
Rules were checked on 30 November 2026 against the
sources listed at the end. Tax rules change with each budget, so each rule
names the dates it applies to.

## Purpose

A read-only report of realised capital gains for one financial year. It
matches each sale to the purchases it came from, says whether each gain is
short- or long-term, and totals gains by tax category. It is a summary to check
before filing. It is not tax advice and never computes tax payable.

## Years covered

- Financial years from **2024-25** (sales on or after 1 April 2024) onward.
  From 1 April 2026 the Income-tax Act, 2025 calls this the "tax year". The
  report labels the period as "FY 2025-26" or "Tax year 2026-27" accordingly.
- Earlier years are listed as not supported rather than computed with old
  rules.
- FY 2024-25 contains a rule change on **23 July 2024** (Finance (No. 2) Act,
  2024). Each sale uses the rules in force on its own sale date.

## What counts

| CogVest record | In the report |
| --- | --- |
| Sales of stocks, ETFs and mutual fund units | Yes |
| Crypto sales | Yes, as their own category |
| Fixed deposits | No: interest is income, not a capital gain |
| PPF, EPF | No: exempt, and not sold |
| Futures | No: business income |
| Cash | No |
| Transfers in or out | Listed as "needs review" (no sale value) |
| Payouts (dividends, IDCW) | No: income, not a capital gain |

Only INR assets are covered. Foreign-currency sales are listed as not
supported.

## Tax categories

Each asset gets one tax category. CogVest suggests it from what it already
knows, and the user confirms or changes it (decision 1).

| Category | Suggested for | Long-term after | Rates shown (as labels only) |
| --- | --- | --- | --- |
| Listed equity | Stocks on NSE/BSE | 12 months | Short 20%, long 12.5% (15% and 10% for sales before 23 Jul 2024) |
| Equity-oriented fund | Equity mutual funds and ETFs, arbitrage funds | 12 months | As listed equity |
| Debt fund (specified) | Debt and liquid funds | Units bought on or after 1 Apr 2023: always short-term | Slab rate |
| Debt fund (older units) | Debt fund units bought before 1 Apr 2023 | 24 months (36 months for sales before 23 Jul 2024) | Long 12.5% (20% with indexation before 23 Jul 2024) |
| Gold and other non-equity funds | Gold and silver ETFs and funds, international funds | 12 months if listed, 24 months if not | Short slab, long 12.5% |
| Crypto (VDA) | Crypto | No short/long split | 30% flat; only the cost is deductible; losses can't be set off |

Equity rules:

- Listed equity and equity-oriented fund gains share one yearly long-term
  exemption: **₹1,25,000** for sales on or after 23 July 2024, ₹1,00,000
  before. The report shows long-term equity gains, the exemption, and the
  amount above it. It never shows tax payable.
- **31 January 2018 rule:** for shares and equity-oriented fund units bought
  before 1 February 2018, the cost is the higher of the actual cost and the
  lower of (a) the value on 31 January 2018 and (b) the sale value. The value
  is the highest traded price that day for shares and the NAV for fund units
  (decision 3).

Gold and international fund units **bought from 1 April 2023** were
specified funds (always short-term) for sales **before 1 April 2025**. From
1 April 2025 a specified fund is only one with more than 65% in debt, so these
units follow the normal holding period whatever their purchase date. This
replaces the earlier "needs review" placeholder (rule check below).

Out of scope:

- **Sovereign gold bonds** are not a CogVest asset type yet, and their
  secondary-market treatment changed in Budget 2026. They are out of scope.

## Matching sales to purchases

- **First in, first out** per asset, as the rules require for demat holdings.
- Each buy is one lot, at its own date and cost.
- **Opening positions** are one lot at the position's date and average cost.
  The report says so. An opening position without a date is listed as
  "needs a date" and left out of the totals, never guessed.
- **Charges:** buy charges are added to cost and sell charges taken from the
  sale value. See decision 2 for imported taxes.
- **Splits:** a lot keeps its date, and its cost is spread over the new
  quantity.
- **Bonus shares:** a new lot with **nil cost**, acquired on the allotment
  date. This differs from a split and changes both the gain and the holding
  period.
- **Demergers:** cost is split between the companies in the catalogue's
  ratio, and each lot keeps its original purchase date.
- A sale for more units than the lots hold is listed as "needs review",
  never matched to invented lots.
- Holding period runs from the day after purchase to the sale date. "More
  than 12 months" means sold after the first anniversary.

## The report

- Reached from Holdings (or Settings), read-only.
- Choose a year. The period's label and the rule dates are shown.
- Totals by category, split into short-term and long-term, with gains and
  losses shown separately and as a net figure. Long-term equity also shows the
  exemption line.
- Per sale: asset, sale date, quantity, sale value, matched lots (purchase
  date, quantity, cost, and the 31 January 2018 value where used), holding
  period, term and gain.
- Each "needs review" or "needs a date" item is listed with what to fix.
- **CSV export** of the per-lot rows. It asks first, and it is never masked.
- Masking hides every amount on screen.
- Fixed wording: "A summary of your recorded sales to check before filing.
  Not tax advice. It doesn't apply loss set-off, carry-forward, slab rates,
  surcharge or cess."

## Not done

Exact tax payable (see the estimate under #926), surcharge, cess, rebates, set-off across
categories and carry-forward of losses, TDS, NRI rules, intraday or F&O income, unlisted
shares, property, indexation, and section 54 exemptions.

## Unrealised gains (#925)

A Realised | Unrealised switch at the top of the screen. Unrealised shows what
the units still held would gain if sold today; nothing computes tax.

- Lots: the same FIFO replay as the realised report (categories, splits,
  bonuses, demergers, opening positions), up to today. Only lots with units
  left are shown.
- Price: the price the Holdings screen uses for the holding (latest quote, or
  a newer manual price), in INR only. Without one, the lot is listed as
  needing a price and left out of the totals.
- Cost: as for a sale. For listed equity and equity funds bought before
  1 February 2018, the cost is the higher of cost and the lower of the
  31 January 2018 value and today's value.
- Term: as if sold today. A short-term lot that turns long-term with time
  shows the first day it counts as long-term. Debt units bought from
  1 April 2023 stay short-term, so they show no date.
- Totals by category and term, as in the realised report.
- Exemption left this year: the yearly long-term equity exemption less this
  financial year's realised long-term equity net gain (never below zero, and
  a net loss uses none of it).
- To check: a missing price, purchase date or 31 January 2018 value, a
  suggested category, and holdings in other currencies. Accounts that aren't
  capital gains, such as PPF or deposits, are left out without a note.
- Values follow masking. There is no CSV export for unrealised gains.

## Layout and estimated tax (#926)

The screen leads with one figure:
- Realised: the net capital gain for the year, with the long-term equity
  exemption used and the amount above it.
- Unrealised: the gain if sold today, with the exemption left this year.

An empty year says so and links to Unrealised. Below the figure come the
estimated tax, what to check, and a net per category and term. Each net is
signed, so a gain doesn't rely on colour alone.

Sales (lot by lot) and unrealised holdings sit behind a disclosure. Export
CSV appears only when the year has sales. The disclaimer and method notes
move to an "About this report" sheet. The first-year note stays visible.

Estimated tax, for the realised view only:
- Short-term equity: 20% (15% for sales before 23 July 2024).
- Long-term equity: 12.5% (10% before 23 July 2024) of the net above the
  yearly exemption. In FY 2024-25 the exemption comes off the 12.5% gains
  first.
- Long-term gold, international and other funds: 12.5%. Sales before
  23 July 2024 needed indexation, so they show "Not estimated".
- Crypto: 30% of gains; losses aren't set off.
- Slab rate (debt units bought from April 2023, short-term non-equity):
  the user's slab rate, when chosen. Until then, "Not estimated", and the
  total reads "Estimated tax, so far".

Losses are set off only within a line. The estimate is before surcharge,
cess, rebates and other income.

Slab rate: an optional preference, `capitalGainsSlabRate`, set to one of
0, 5, 10, 15, 20, 25 or 30. The picker shows each new-regime income band
(unchanged for 2026-27). Only the rate is stored, never income (#441). It
is kept in backups.

## Owner decisions (30 November 2026)

1. **The confirmed tax category is stored on the asset** in an optional
   `taxCategory` field, saved when the user confirms or changes the suggestion
   on the asset's edit screen. Like the international marker (#823), the
   optional field needs no schema bump or migration: older records load
   unchanged, and backups carry it. Assets without it show the suggestion as
   "suggested, check".
2. **Imported "taxes" are left out.** Broker files combine STT, which isn't
   deductible, with stamp duty and GST, which are. Only fees count toward cost
   and sale value, and the report says so.
3. **The 31 January 2018 value is the fetched closing price** (the NAV for
   fund units), used automatically and labelled "31 Jan 2018 close, used in
   place of the day's high". This can understate the cost a little. If no close
   is available, the lot shows "needs the 31 Jan 2018 value" and is left out of
   the totals.
4. **Unrealised gains come later**, as a follow-up step.

## Delivery

Each step is one PR, "Related to #907", with the last one closing #900:

1. Domain: category suggestion, FIFO lot matching with corporate actions, the
   2018 rule, the yearly report. Pure functions with tests.
2. Storage: `taxCategory` on assets, with migration, backup, and a way to
   confirm or change the category.
3. Screen and CSV export, with a Maestro flow asserting totals for a known
   synthetic year.

## Verification

- FIFO across partial sells and several lots, splits, bonuses and demergers;
  the 12- and 24-month boundaries on and around the anniversary; the
  23 July 2024 change; the 2018 rule's three cases; year boundaries; a loss;
  an oversold sale; an undated opening position; crypto; debt units on both
  sides of 1 April 2023.
- Masking, and the CSV confirmation.
- Critical change (financial model): failure-path tests and adversarial
  review.

## Rule check (30 November 2026)

Checked against the AMC tax reckoners for FY 2025-26 (Finance Act, 2025) and
tax year 2026-27 (Finance Act, 2026; Income-tax Act, 2025):

- Listed equity and equity-oriented funds: long-term after 12 months, 12.5%
  long-term above the ₹1,25,000 yearly exemption, 20% short-term. Unchanged
  for 2026-27.
- Debt-oriented (specified) funds: units bought from 1 April 2023 are always
  short-term at slab rate; older units are long-term after 12 months if listed
  and 24 months if not, at 12.5%. Unchanged; the definition is now section
  76(5)(b) of the Income-tax Act, 2025.
- Gold, silver and international ETFs: long-term after 12 months, 12.5%.
  Funds of funds holding them: 24 months (unlisted). No purchase-date carve-out
  for sales from 1 April 2025.
- Budget 2026's capital-gains change is to sovereign gold bonds, which are out
  of scope.

The official section 50AA page refused automated reads, so the reckoners are
the primary sources here. Check again after each Finance Act.

## Sources (checked 30 November 2026)

- Income Tax Department, section 50AA:
  https://www.incometaxindia.gov.in/w/section-50aa-2
- Income Tax Department, sale of shares:
  https://www.incometaxindia.gov.in/en/sale-of-shares
- Capital gains under the Income-tax Act, 2025, tax year 2026-27:
  https://taxguru.in/income-tax/capital-gains-income-tax-act-2025-tax-period-2026-27.html
- Budget 2024 changes for gold ETFs, fund-of-funds and international funds:
  https://www.business-standard.com/amp/budget/news/budget-2024-brings-relief-for-gold-etfs-equity-fofs-international-schemes-124072301258_1.html
- Budget 2026 and equity investors:
  https://www.tatamutualfund.com/blogs/post-budget-2026-new-tax-map-equity-investors
- ICICI Prudential tax reckoner 2025-26:
  https://www.icicipruamc.com/blob/knowledgecentre/tax_reckoner/Tax_Reckoner_2025_26.pdf
- ICICI Prudential tax reckoner 2026-27:
  https://www.icicipruamc.com/blob/knowledgecentre/tax_reckoner/Tax%20Reckoner%202026-27.pdf

The rates and dates were rechecked on 30 November 2026 (see Rule check).
