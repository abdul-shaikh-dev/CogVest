# Depository Statement Check Contract (#952)

Status: **approved** by the owner on 5 December 2026, with the decisions below.

## Purpose

The depository's consolidated account statement (CAS) is the independent
record of what you hold. This feature reads one on the phone and compares it
with CogVest's holdings on the statement date. It answers one question: do
CogVest's quantities match what the depository says?

It is a check, not an import. Nothing changes unless you choose a fix, and
every fix goes through the existing record actions.

## The statement

Facts from NSDL's investor FAQ and its "Know your CAS" page, checked
5 December 2026 (see Sources). CDSL's FAQ refused automated reads.

- **Who sends it.** It is consolidated by PAN. One depository sends it: the one
  where your earliest demat account was opened, unless you changed that.
- **What it covers:**
  - demat holdings and transactions at both NSDL and CDSL;
  - mutual fund units in demat, and units held in statement-of-account form;
  - NPS.
  - Equity, preference shares, sovereign gold bonds, debentures and government
    securities all appear.
- **How often it comes.** It is monthly, in the following month, when there were
  transactions. Otherwise it gives holdings as at the end of March and
  September. NSDL keeps the last twelve months for download.
- **Password.** The PDF opens with the first or sole holder's PAN in capitals.

The exact line layout is not published. NSDL and CDSL statements differ from
each other, and both change over time.

### CDSL layout (as the phone reads it, checked 6 December 2026, #968)

Only the layout is recorded here, taken from a masked extract of a real
emailed statement: every letter and digit was replaced before it was read.
Every fixture is synthetic.

The phone's PDF reader sorts text by position. English and Hindi glyphs on the
same line interleave, so most headings arrive garbled. The parser keys only on
the English lines that survive and on line shape:

- **Recognising the statement.** It needs "CDSL Demat Account" (or the
  depository's full name) and "CAS ID:" (or "CONSOLIDATED ACCOUNT STATEMENT").
- **Demat holdings.** The table starts at the column heading "ISIN Security
  Current …" and runs to "Portfolio Value ₹ … as on DD-MM-YYYY", once per demat
  account. The columns are ISIN, Security, Current Bal, Frozen Bal, Pledge Bal,
  Pledge Setup Bal, Free Bal, Market Price / Face Value, and Value (₹).
  - A row's ISIN starts a line, and its seven numbers end a line: on the ISIN's
    line or the next. Nil balances are `--`.
  - The security cell wraps around the row: some of its lines sit above the
    ISIN and as many below the numbers. The name is the cell's text before
    "#", or before "EQUITY SHARES" when there is no "#".
  - Each page repeats the column headings down to a line ending "Value".
- **Mutual fund units held outside demat.** These follow "MUTUAL FUND UNITS
  HELD AS ON DD-MM-YYYY" and end at "Grand Total".
  - The scheme code, a hyphen and the name start each scheme, wrapped over
    several lines.
  - The ISIN's line carries the folio, sometimes "ARN-", and sometimes the
    row's later numbers.
  - The next line holds the folio's end, DIRECT or REGULAR, and the first
    numbers: closing units, NAV, amount invested and value, then TER,
    commission and unrealised profit or loss. When the numbers wrap, one
    number can be cut between the two lines; units × NAV = value decides the
    join.
- **Totals.** Each demat table must add up to its Portfolio Value, and the
  funds to the Grand Total value. Otherwise the statement is refused as
  unreadable and nothing is compared.
- **Other sections.** The summary pages, account details, transaction history,
  scheme notes and notes are skipped. Contact details, PAN and account numbers
  in them are never read into CogVest.

## What the check does

1. **You pick the PDF**, as with the CAMS + KFintech import. The password is asked
   each time. It is never stored, logged or kept in memory after reading, and it
   never appears in errors.
2. **The text is read on the phone.** This uses the existing PDF text extraction,
   with the same size and page limits and the same cache clean-up. Nothing goes
   over the network.
3. **The statement date and each holding are read:** ISIN, name, quantity, and the
   statement's price and value where given.
4. **Each ISIN is compared** with CogVest's quantity on the statement date. That
   quantity is worked out by the existing reconciliation, with splits, bonuses
   and demergers applied.

| Result | Meaning |
| --- | --- |
| Matches | Same quantity, within the quantity rounding CogVest already uses |
| Different | Both have it, with different quantities; both figures are shown |
| Only in the statement | The depository has it; CogVest doesn't |
| Only in CogVest | CogVest has a quantity on that date; the statement doesn't |
| Likely the same | A statement-only line and a CogVest holding with no ISIN saved have the same units, and neither has another such candidate (#970) |
| Not tracked | Something CogVest doesn't track, such as NPS; listed, never compared |

CogVest holdings are matched by ISIN. A holding without a saved ISIN can be
linked by hand: you pick the CogVest holding for a statement line, and its ISIN
is saved to that holding. After that, it matches by ISIN.

A holding added by search often has no ISIN. When its units agree with exactly
one statement-only line, and that line's units agree with no other ISIN-less
holding, the two show together as "Likely the same", with both names (#970).
Anything ambiguous keeps the Add and Link options.

## Fixes (decision 4)

- **Only in the statement:** "Add holding" opens Add Holding with the
  statement's name as the search, its units as the quantity, and its ISIN saved
  on a new asset. You enter the cost: an opening position always needs one, so
  CogVest has no cost-less "needs a cost" position (found while building).
  A saved asset's ISIN is never changed this way.
- **Save ISIN (likely the same):** one tap saves the statement's ISIN on that
  holding, through the asset correction action; the row then matches. Nothing
  is saved until you tap.
- **Link to a holding:** a statement line can be linked to a holding with no
  ISIN saved; only that ISIN is saved, through the asset correction action.
- **Different or only in CogVest:** no automatic fix. The row explains the usual
  causes (a missed bonus, split, merger, transfer, or an import not yet done)
  and opens the holding.
- **Never:** a cost or date is never invented, a record is never deleted, and the
  statement's price is never used as a quote.

## What is kept

The comparison is shown once and not stored (decision 5). The PDF, the PAN,
the account numbers, the holder names and the statement's values are not kept.
The only lasting changes are the fixes you choose and any ISIN you link.

## Failure handling

- A wrong password says so. Cancelling the password writes nothing.
- A layout CogVest doesn't recognise is refused: "This statement's layout isn't
  supported yet." It never guesses.
- A statement whose rows don't add up to its own totals, or a fund row whose
  units × NAV don't give its value, is refused as unreadable (#968). A
  misread row would give a wrong check.
- A statement that holds no demat holdings says so.
- A statement older than CogVest's earliest record is compared, but warns that
  CogVest's history starts later.

## Verification

- **Parser tests** use synthetic statement text in each supported layout:
  - several pages and several demat accounts;
  - mutual fund units in demat and in statement-of-account form;
  - fractional units, NPS lines, and an unknown layout.
- **Comparison tests** cover:
  - each result row;
  - splits and bonuses before the statement date;
  - a holding sold after the date;
  - the quantity rounding.
- **Fix tests:**
  - Add Holding starts with the statement's name, units and ISIN, and leaves a
    saved asset's ISIN alone;
  - the ISIN link is saved;
  - nothing else changes.
- **Privacy tests:**
  - the password is not in storage, logs or error text;
  - the cache file is deleted after reading.
- **Maestro:** a synthetic statement through the QA harness. It asserts the
  result counts, and one chosen fix, through e2e-evidence.

## Owner decisions (5 December 2026)

1. **Which statement first.** **Decided: CDSL**, the depository that sends the
   owner's statement. NSDL is added only if needed.
2. **Where the layout comes from.** **Decided: the owner's own statement, layout
   only.** The owner unlocked it themselves, and only its layout was read (digits
   masked). Nothing from it is committed or quoted. Fixtures are synthetic.
3. **Mutual funds in the check.** **Accepted:** include fund units, in demat and in
   statement-of-account form, since it's the same check. NPS is listed as not
   tracked until NPS is supported (#763).
4. **Fixes.** **Accepted:** as above. Only a missing holding can be added
   (through a prefilled Add Holding, cost entered by you); differences are
   explained, not fixed automatically.
5. **History.** **Accepted:** don't store the comparison. Storing it would need a
   schema change for little gain; the statement can be checked again at any time.

## Sources (checked 5 December 2026)

- NSDL, FAQs on CAS:
  https://investor.nsdl.com/portal/en/kb/articles/faqs-on-cas-26-10-2023
- NSDL, Know your CAS: https://nsdl.com/investor/know-your-cas
- CDSL, CAS FAQ (refused automated reads; check by hand):
  https://www.cdslindia.com/cas/faq.html
- SEBI investor page on the CAS:
  https://investor.sebi.gov.in/consolidated_account_statement.html
