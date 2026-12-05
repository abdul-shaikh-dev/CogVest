# FIRE Goal Contract (#916)

Status: approved by the owner, 4 December 2026.

A FIRE goal asks one question: when can the chosen investments pay a chosen
yearly amount for good? It is a kind of savings goal (#767). It reuses the
goal screen, scope, values and projection maths in
[savings-goals-contract.md](savings-goals-contract.md), and adds a target
worked out from a yearly payout, and inflation. Like every goal it is a
declaration: saving, editing or deleting one never changes holdings, Cash,
snapshots or quotes.

## What it never collects

No salary, income, household expenses, or savings, investment or expense
rates, under any name (#441; spec rule "Salary, household expenses, and
income-based investment/savings/expense rates are not collected or
displayed"). The yearly payout is what the portfolio should pay, chosen once
like a target amount. Money added comes from the user's records, never from a
typed figure. No age or birth date is asked.

## Record (schema V23)

A goal gains an optional `fire` block. A goal without one is an amount goal
and behaves exactly as today.

| Field | Rule |
| --- | --- |
| `fire.yearlyPayoutInr` | Above 0, at most ₹100,00,00,000, two decimals, in today's rupees. |
| `fire.withdrawalRatePct` | 1% to 10%, the user's own figure, at most two decimals. No value is suggested or pre-filled. |
| `fire.inflationPct` | 0% to 15%, the user's own yearly figure, at most two decimals. Not pre-filled. |
| `assumedAnnualReturnPct` | 0% to 30%, as goals today. |
| `targetDate` | Optional for a FIRE goal; required for an amount goal, as today. |
| `targetAmountInr` | Absent on a FIRE goal; the target is always derived, never stored. Required for an amount goal, as today. |
| `scope` | As goals today: whole portfolio, or chosen holdings, Cash, PPF, EPF and FDs. |

- V22 records and backups load unchanged: every existing goal is an amount
  goal. The version bump is what makes an older app refuse a V23 backup
  plainly, instead of failing on a goal it can't read.
- A record mixing the two kinds is rejected: a `fire` block with a stored
  target amount, or an amount goal without a date or amount. So is any field
  out of range.
- The 20-goal limit and the name rules are shared with amount goals.

## Figures

With `P` the yearly payout, `w` the withdrawal rate, `i` inflation, `r` the
assumed return, `V` the scope's current value, and `n` whole months (the goal
contract's month counting):

- **Monthly rates.** `m = (1 + r)^(1/12) - 1`, as goals today, and
  `j = (1 + i)^(1/12) - 1`.
- **FI number today** = `P / w`, in today's rupees. For example, ₹6,00,000 ÷
  3.5% = ₹1,71,42,857.
- **FI number after n months** = `P / w × (1 + j)^n`, in that year's rupees.
- **Progress** = `V` against the FI number today. Both are in today's rupees,
  shown as "N% reached", as goals show it.
- **Money added each month (`C`).** This is the average net new money over the
  last 12 complete months, as month-end performance counts it: contributions
  less withdrawals, from saved month-end snapshots. The average uses the
  months that have a flow, needing at least 3 of the 12. With fewer than 3,
  `C` is unknown. A negative average is used as it is: withdrawals larger than
  contributions. A month that Progress marks as out of date counts with its
  saved flow until it is recalculated.
- **Years to FI.** The first month `n` (up to 100 years) where
  `V × (1 + m)^n + C × ((1 + m)^n - 1) / m ≥ P / w × (1 + j)^n`. At `m = 0` the
  payment term is `C × n`. It shows as "about N years, around <Month YYYY>",
  with the FI number at that date in both that year's rupees and today's
  rupees. When `C` is unknown, or the scope is chosen holdings and accounts,
  it uses `C = 0` and says "from growth alone, without new money". If the
  number is not reached within 100 years it says so, and gives no date.
- **Monthly amount needed** (only with a target date): the goal payment
  formula, with the target set to the FI number at the target date. It is
  whole rupees, and zero when growth alone gets there. It is not shown once
  the date has passed.
- **Coast FI** (only with a target date): whether `V × (1 + m)^n` alone
  reaches the FI number at the target date. It reads "Your current value
  reaches it by <date> with no more money added" or "...doesn't reach it
  by <date> without more money".

Already reached (`V ≥ P / w` today): the goal says it is reached, and every
projection is hidden. A pending value makes every figure unavailable, never
zero, as goals today.

## Rupees

Every amount says which rupees it is in. Today's rupees are labelled "today's
₹"; a future amount is labelled with its year, for example "₹2.84 crore in
2041 (₹1.71 crore today)". A future amount and a today's amount are never
added or compared in one figure.

## Scope

Locked money (EPF, PPF, and fixed deposits before maturity) counts only if the
scope includes it. A whole-portfolio goal includes it, as the Dashboard does.
No unlock dates are modelled. The goal screen says so in one line when locked
money is in the scope.

Money added comes from whole-portfolio snapshots. Records can't say which
holding new money went to, so a goal with chosen holdings and accounts uses
growth alone, and says so.

## Display

A FIRE goal sits in the Progress goals section beside amount goals, and opens
the same goal screen. The editor first asks which kind: "Reach an amount" or
"Financial independence".

Since #955, a goal leads with one verdict instead of a stack of equal-weight
lines:

1. Progress: current value of the FI number in today's ₹, the bar and the
   percentage.
2. The verdict, in words: "On track" when the monthly average reaches FI by
   the target date (with the month and how early), "Behind" when it doesn't,
   or the pace alone without a target date. Without a monthly average it leads
   with the monthly amount needed, or the FI date from growth alone.
3. Two figures side by side, "You add" and "Needed by <month>", each a
   monthly amount to the nearest ₹100 (compact from a lakh up), with the gap
   worked out: "₹3.12L a month short" or "₹10,800 a month to spare".
4. "How this is worked out", closed by default, as label and value rows: the
   FI numbers in future years' rupees, Coast FI ("With no more money"), the
   monthly average's window, the payout and the three rates. Only real
   caveats stay as sentences: which year's rupees, locked money, shared
   holdings.

Amount goals follow the same pattern. The Progress card shows the progress
and the verdict only.
Masking hides every amount, the FI numbers included; percentages, dates and
years stay visible. Minimal Mode folds the section, as today.

Every figure is labelled as an estimate from the user's own assumptions, not a
promise or advice. CogVest never suggests a withdrawal rate, inflation or
return.

## Out of scope

- Tax on withdrawals.
- Sequence-of-returns risk and Monte Carlo.
- Pensions, annuities and unlock dates.
- Ages.
- Any income, expense or savings-rate input.

## Verification

- **Domain:** pure functions in `src/domain/` for the FI number, inflation
  growth, money added, years to FI, the monthly amount and Coast FI. Tests
  cover:
  - zero return, zero inflation, and return equal to inflation;
  - already reached, a target date passed, and fewer than 3 months of flows;
  - a negative average, never within 100 years, and every range limit.
- **Storage:** V22 data and backups load unchanged. Mixed or out-of-range
  goals are rejected, and a backup with a FIRE goal round-trips.
- **Screens:** masking hides every amount, and every figure has a rupee label.
- **Maestro:** on synthetic data, a flow creates a FIRE goal and asserts its
  stored fields and the FI number through e2e-evidence.

## Decisions

The owner approved these on 4 December 2026:

1. **Money added for chosen holdings and accounts.** A goal on chosen
   holdings and accounts uses growth alone, and says so. Chosen scopes stay
   allowed.
2. **Target date instead of ages.** Coast FI and the monthly amount use an
   optional target date. CogVest never asks for an age.
3. **Months of history.** Money added is the average over the last 12
   complete months, needing at least 3 months with a flow.
