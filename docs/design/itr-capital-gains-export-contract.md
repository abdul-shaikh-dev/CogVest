# ITR Capital Gains Export Contract (#947)

Status: **approved** by the owner on 5 December 2026, with the decisions below.

This contract builds on the capital gains report
([capital-gains-contract.md](capital-gains-contract.md), #900). That report
already matches sales to lots, assigns terms and categories, and exports a CSV
with one row per lot. This export reshapes the same figures into what the income
tax return asks for. It adds no new tax rule, and like the report it is a
summary to check before filing, not tax advice.

## What the export holds

The export is two files, shared together from the Capital gains screen, beside
the existing CSV:

1. **`schedule-112a.csv`**, ready to upload. It follows the ITR utility's
   Schedule 112A CSV rules exactly, so it can be uploaded through the
   utility's "Upload through CSV" option. It holds nothing else: no notes, no
   flags and no disclaimer, because the upload would reject them.
2. **`capital-gains-summary.csv`**, to read. It gives the totals per Schedule
   CG heading that CogVest can work out, what CogVest left out, the source and
   date of the format, and the fixed wording: "An estimate from your recorded
   sales, to check before filing. Not tax advice."

The screen asks before saving, as the current CSV does. Masking doesn't apply
to the files.

## Schedule 112A rows

Schedule 112A covers long-term gains under section 112A: listed equity shares
and equity-oriented fund units, where STT was paid. The source of these rules is
the e-filing portal's "Instructions for filling Schedule 112A/115AD(1)(b)(iii)(P)"
(created 25 May 2026, used by the AY 2026-27 utilities; see Sources).

CogVest's `listedEquity` and `equityFund` categories with a long-term lot feed
this schedule. STT is assumed paid on these, as the report already assumes. Other
categories never appear in it.

### Two kinds of row

| Column 1a | When | Rows |
| --- | --- | --- |
| `BE` | Lot bought on or before 31 January 2018 | One row per sale of the scrip, grouped by ISIN, with its ISIN, name, units and sale price per unit (decision 2) |
| `AE` | Lot bought after 31 January 2018 | **One `CONSOLIDATED` row for all of them**: ISIN `INNOTREQUIRD`, name `CONSOLIDATED`, units and sale price per unit blank, totals only |

The issue (#947) asked for "one row per ISIN". The official rules say that
applies only to `BE` lots; every `AE` lot goes into one consolidated row. The
export follows the rules.

### Columns, in order

| Col | Heading | Value |
| --- | --- | --- |
| 1a | Share/Unit acquired | `BE` or `AE` |
| 2 | ISIN Code | The asset's ISIN, starting `IN`. A `BE` asset with no ISIN gets `INNOTAVAILAB`, as the rules allow, and the summary lists it. `AE`: `INNOTREQUIRD` |
| 3 | Name of the Share/Unit | Letters, digits and spaces only (other characters removed). `AE`: `CONSOLIDATED` |
| 4 | No. of Shares/Units | Units sold, up to 4 decimals. `AE`: blank |
| 5 | Sale-price per Share/Unit | Gross sale price per unit, up to 4 decimals. `AE`: blank |
| 6 | Full Value of Consideration | `BE`: col 4 × col 5, rounded to the rupee. `AE`: total gross sale value, rounded |
| 7 | Cost of acquisition without indexation | Higher of col 8 and col 9 |
| 8 | Cost of acquisition | Cost of the lots, with buy fees, up to 4 decimals |
| 9 | If acquired before 01.02.2018, lower of 11 & 6 | `BE` only; blank for `AE` |
| 10 | Fair Market Value per share/unit as on 31 January 2018 | `BE` only, up to 4 decimals; blank for `AE` |
| 11 | Total Fair Market Value as per section 55(2)(ac) | col 4 × col 10, rounded to the rupee; blank for `AE` |
| 12 | Expenditure wholly and exclusively in connection with transfer | Recorded sale fees (decision 3) |
| 13 | Total deductions (7+12) | Rounded to the rupee |
| 14 | Balance (6-13) | Rounded to the rupee |

The header row uses the exact headings of the utility's CSV template. Numbers
have no thousands separators. No cell holds `, / - _ ( ) & @ \ ' " ; :`.
Negative balances (losses) stay negative, as the schedule allows.

## Schedule CG totals (summary file)

Totals for the year, each named by its section and plain words:

- Short-term, section 111A (listed equity and equity-oriented funds, STT paid).
- Long-term, section 112A (the total of Schedule 112A), with the yearly
  exemption shown as a separate line, never deducted from the figure.
- Short-term at slab rate (debt-oriented specified funds under section 50AA, and
  other short-term units).
- Long-term at 12.5% without indexation, section 112 (gold, international and
  older debt fund units).
- Crypto, reported in Schedule VDA rather than Schedule CG. It is listed
  separately at its gross gain, with no losses set off.

The schedule's line numbers are not given. They change between forms, and the
form for tax year 2026-27 isn't out yet (see Years). Each total names its section
instead.

## What it leaves out (said in the summary)

Loss set-off within and across categories, carry-forward of losses, the yearly
exemption's use against other gains, surcharge, cess, rebates, TDS, slab rates,
STT verification, transfers in or out, and sales of anything the report doesn't
cover (#900, "What counts").

## Lots that aren't counted

If any lot in the year is marked "Needs a purchase date", "Needs the 31 Jan
2018 value" or "Needs review", or any sale has an unconfirmed suggested
category, the export is **blocked**. The screen lists what to fix (decision 4).
Nothing is filled in silently.

## Years

- The rules above are the latest the department has published. They are the
  ones used by the AY 2026-27 utilities, for sales in **FY 2025-26**. That year
  has no 23 July 2024 split.
- The return for **tax year 2026-27** (filed in 2027, under the Income-tax Act,
  2025) has no published form yet. Its section numbers and schedule may change.
  The export is offered for it in the same shape. The screen and the summary
  say: "The return form for this year isn't published yet. Check it before
  uploading." (decision 1).
- FY 2024-25 is not offered, since its return was due in 2025 and its form split
  sales at 23 July 2024.

The format's source and its date go into the code and the summary file. The
format must be checked again when each new form is published.

## Delivery

- Pure functions in `src/domain/capitalGains/` build the rows and the totals
  from the existing report. Nothing is stored and there is no schema change.
- A button on the Capital gains screen, beside "Export CSV".
- Release note: describe the new export.

## Verification

- **Domain tests** use a synthetic portfolio with:
  - a `BE` share with a 31 January 2018 value above its cost, and one below it;
  - an `AE` share and an equity fund (one consolidated row);
  - a debt fund and a gold ETF (summary only, never in Schedule 112A);
  - crypto;
  - a `BE` asset without an ISIN (`INNOTAVAILAB`);
  - a loss;
  - names with special characters;
  - rounding at the rupee;
  - a blocked year.
- Every row satisfies the published cross-column rules (6 = 4×5, 7 = max(8, 9),
  9 = min(11, 6), 11 = 4×10, 13 = 7+12, 14 = 6−13).
- A Maestro flow on the QA harness exports a seeded year and asserts the row
  count and totals through e2e-evidence.
- Before release, the owner uploads the file into the real ITR utility on a
  synthetic or test copy, or checks its headings against the downloaded
  template, since automated reads can't reach the template.

## Owner decisions (5 December 2026)

The owner chose the recommended option on each.

1. **Tax year 2026-27.** Offer the export for that year in the FY 2025-26
   shape, marked "the form for this year isn't published yet; check it before
   uploading"? Or only offer FY 2025-26 until the new form is out?
   *Recommended: offer both, with the marking.* Most use comes in mid-2027,
   and the check-before-upload step covers any change.
2. **`BE` rows: one per scrip or one per sale?** One per scrip needs an average
   sale price at 4 decimals, and then col 4 × col 5 may miss col 6 by a rupee.
   *Recommended: one row per sale of a `BE` scrip, grouped by ISIN.* The
   arithmetic is then exact, and the form allows repeated ISINs.
3. **Sale fees.** *Recommended: gross sale value in col 6 and recorded sale fees
   in col 12,* as the form intends. The report's net figure gives the same
   balance. Buy fees stay in the cost.
4. **Unresolved lots.** *Recommended: block the export, with a list of what to
   fix.* The alternative is to leave those lots out and list them in the
   summary, but an upload file that is silently short is worse than none.

## Sources (checked 5 December 2026)

- Income Tax Department e-filing, "Instructions for filling Schedule
  112A/115AD(1)(b)(iii)(P)" (PDF created 25 May 2026):
  https://static.incometax.gov.in/iec/foservices/assets/itr-shared/documents/112A_115AD_CSV_Instructions.pdf
- e-filing downloads (utilities and schemas):
  https://www.incometax.gov.in/iec/foportal/downloads
- AY 2026-27 ITR forms were notified on 30 March 2026, still under the
  Income-tax Act, 1961, with no 23 July 2024 split (secondary sources; the
  official form PDF refused automated reads):
  https://qna.tax/t/itr-forms-for-ay-2026-27-key-changes-you-need-to-know/9992
  https://www.angelone.in/news/taxation/income-tax-department-revamps-itr-forms-for-ay-2026-27-with-wider-disclosures
