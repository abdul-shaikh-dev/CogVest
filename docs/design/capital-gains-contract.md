# Capital Gains Report Contract (#900)

Status: **draft for owner approval** (30 November 2026). No code starts until
this contract is approved. Rules were checked on 30 November 2026 against the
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

Uncertain rules, marked "needs review" in the report rather than guessed:

- Non-equity fund units (gold, international) **bought between 1 April 2023
  and 31 March 2025**. The specified-fund definition was narrowed from
  1 April 2025, and sources disagree on how it applies by sale date.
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

Tax payable, slab rates, surcharge, cess, rebates, set-off and
carry-forward of losses, TDS, NRI rules, intraday or F&O income, unlisted
shares, property, indexation, and section 54 exemptions.

## Decisions for the owner

1. **Store the confirmed tax category on the asset.** Add an optional
   `taxCategory` field, saved when the user confirms or changes the
   suggestion. Assets without it show the suggestion as "suggested, check".
   This is a new stored field with a schema bump and migration, so it needs
   approval. *Recommended: yes.* The alternative is to suggest it every time
   and store nothing, which leaves debt and international funds guessed.
2. **Imported "taxes".** Broker files combine STT, which isn't deductible,
   with stamp duty and GST, which are. CogVest can't separate them.
   *Recommended:* leave imported taxes out of cost and sale value, count only
   fees, and note it on the report.
3. **31 January 2018 value.** CogVest's stored history has closing prices,
   not the day's high. *Recommended:* the user enters the value once per asset
   held from before 1 February 2018. CogVest shows the fetched 31 January 2018
   close beside it as a hint labelled "close, not the high". Until it is
   entered, those lots show "needs the 31 Jan 2018 value" and are left out of
   the totals.
4. **Unrealised section.** Showing what selling today would realise, by
   category. *Recommended:* leave it for a later step.

## Delivery

Each step is one PR, "Related to #907", with the last one closing #900:

1. Domain: category suggestion, FIFO lot matching with corporate actions, the
   2018 rule, the yearly report. Pure functions with tests.
2. Storage, if decision 1 is approved: `taxCategory` and the 31 January 2018
   values, with migration and backup.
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

Before release, the rates and dates above are checked again against the
Income-tax Act, 2025 text and the latest Finance Act.
