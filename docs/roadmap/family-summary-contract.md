# Summary for Family Contract (#966)

Status: **approved** by the owner on 6 December 2026 (PR #974), and agreed
with the Kinfile app.

## Purpose

The owner keeps a separate, offline family records app (Kinfile): where
everything is held and who should claim it. CogVest writes a small, separately
versioned summary of where the money is. Kinfile imports it instead of having
it typed in twice.

The summary is not a backup. It carries no transactions, costs or history, and
CogVest can change its internals freely as long as this contract holds. There
is no link between the apps and no network: the owner saves the file in CogVest
and picks it in Kinfile.

## What the user sees

Settings → Portfolio backup has a row, **Summary for family**: "A short list of
where your money is and roughly how much, for a family records app. It doesn't
include your transactions."

1. **Kinfile import key.** The first time, CogVest asks for the key Kinfile
   shows for imports. You either pick the text file Kinfile saves
   (`kinfile-import-key.txt`, one `age1pq1…` line) or paste it. CogVest checks
   the `age1pq1` prefix and shape and shows its fingerprint; the key is saved
   only after you choose **Use this key**. It stores only this public
   recipient, on this phone: like App lock, it is never in a backup file and a
   restore never replaces it. The fingerprint is the first 8 and last 8 characters joined
   by "…" (for example `age1pq1t…pgcp52ug`). Kinfile shows the same, so you can
   compare. You can replace or remove the key later.
2. **Preview.** The screen shows what will be included: row counts by group,
   the INR total as of today, and the groups left out (crypto and futures
   accounts).
3. **Save.** The summary is encrypted first; then the system folder picker
   opens, and the file is written as
   `cogvest-family-summary-YYYY-MM-DD.json.age` (Android adds " (1)" when the
   name is taken, and the confirmation shows the name it got). CogVest reads
   the file back and compares the bytes before confirming.
4. **Confirmation.** The screen confirms the file name. Cancelling at any step
   writes nothing.

There is no unencrypted option. Value masking doesn't change the file; it
only affects the screen.

## Encryption

- **Format.** The file uses the `age` v1 format. It has exactly one recipient:
  the Kinfile import key, a post-quantum hybrid (ML-KEM-768 + X25519),
  `age1pq1…`. The plaintext inside is the UTF-8 JSON below, unchanged.
- **Library.** `age-encryption` (typage), pinned at exactly `0.3.1`. It is
  pure JavaScript, with these Hermes shims (the same as Kinfile's):
  - `crypto.getRandomValues` comes from `expo-crypto`, and never from
    `Math.random`.
  - `crypto.subtle` is stubbed so every call rejects with a `NotSupportedError`
    `DOMException`. The library then takes its pure-JS path.
  - A `DOMException` polyfill is added where it is missing.
  - `patches/age-encryption+0.3.1.patch` (patch-package) reads streams with
    `getReader()`, because React Native's `Response` can't read a
    `ReadableStream`.
- **Keys.** The import key is separate from Kinfile's own export key (its key
  sheet). CogVest never sees or stores a secret key.
- **Refusals.** A missing or malformed recipient is refused with a plain
  message, and nothing is written.

## File contract, format version 1

```jsonc
{
  "format": "cogvest-family-summary",
  "formatVersion": 1,
  "createdAt": "2026-12-06T10:00:00.000+05:30", // local time with offset
  "appVersion": "1.0.48",
  "asOf": "2026-12-06",                         // the calendar day valued
  "baseCurrency": "INR",
  "totals": {
    "inrValue": 1234567.89,                      // sum of every non-null row inrValue
    "rowsWithoutInrValue": 0,
    "excludedGroups": ["crypto", "futuresAccounts"]
  },
  "rows": [ /* see below */ ]
}
```

Every row has every field below, with `null` where nothing applies:

| Field | Type | Meaning |
| --- | --- | --- |
| `key` | string | Stable, opaque id for matching. See Keys. |
| `group` | string | One of the groups below. |
| `name` | string | The label to show: asset name, account nickname, or "Cash". Not unique; two rows can share a name. Match by `key`, never by `name`. |
| `identifiers` | object | Group-specific; see the groups table. Every listed key is present, `null` when unknown. |
| `institution` | string or null | Where it is held, when CogVest records it. |
| `units` | number or null | Units held (holdings only). |
| `nativeCurrency` | `"INR"` or `"USD"` | The record's own currency. |
| `nativeValue` | number or null | Value in `nativeCurrency`; `null` when no price exists yet. |
| `inrValue` | number or null | Value in INR; `null` when it can't be given honestly (see Currency). |
| `valueAsOf` | `YYYY-MM-DD` or null | The date the value is from: the price's own date, not today's. |
| `valueSource` | string or null | Where the value came from, in words (see Sources). |
| `fx` | object or null | `{ "pair": "USDINR", "rate": 84.1, "asOf": "YYYY-MM-DD", "source": "..." }` when a dated rate was used. Always `null` in this version: CogVest has no USD→INR rate yet (#762). |
| `notes` | string or null | Why a value is missing, or anything else the reader needs. |

Money is a JSON number rounded to the paisa (2 decimals). Units keep up to
the precision CogVest stores.

### Groups

Rows appear in this group order, then by `name`, then by `key`, both compared
by UTF-16 code units (not locale order), so every platform gives the same file.

| Group | One row per | `identifiers` | `institution` |
| --- | --- | --- | --- |
| `listedSharesAndEtfs` | INR stock or ETF held | `isin`, `symbol`, `exchange` | null (CogVest doesn't record the broker) |
| `mutualFunds` | INR mutual, liquid, arbitrage or debt fund held | `isin`, `symbol`, `exchange` | null (folios aren't stored in plain text) |
| `usdHoldings` | USD asset held | `isin`, `symbol`, `exchange` | null |
| `otherHoldings` | any other asset held (bond, other, and so on) | `isin`, `symbol`, `exchange` | null |
| `cash` | cash institution label with a non-zero balance; one "No institution recorded" row for entries without a label | `{}` | the label, or null |
| `fixedDeposits` | deposit not closed on the day (not started, accruing or matured) | `{}` | the deposit's `institution` |
| `ppf` | PPF account | `accountNumberSuffix`: exactly the last 4 digits, or null when CogVest has fewer than 4 | the account's `provider` |
| `epf` | EPF account not closed or transferred out | `employerLabel` | "EPFO" or "Employer trust" |

An asset's group comes from its instrument type, and from its asset class
when the type is unset. A test checks that every instrument type maps to
exactly one group or to the exclusions.

**Completeness.** `rows` is the complete list of what CogVest records as held
on `asOf`, apart from the exclusions below. A row is never left out because
its value is missing: a holding with no price, a deposit that hasn't started,
a PPF account that hasn't opened, or an account whose value can't be worked
out stays in, with null values and a note. So a key that was in an earlier
file and is missing now means the record is no longer held (sold, closed,
zero units or deleted) or is newly excluded below. A reader should ask the
user before acting on that, and never delete anything silently.

**Excluded entirely:**
- cryptocurrency (asset class `crypto`) and USD-M futures accounts, which
  `totals.excludedGroups` names;
- holdings with zero units;
- legacy PPF and EPF assets that are linked to an account (the account row
  stands for them, as on the Dashboard);
- closed deposits and closed or transferred EPF accounts;
- trades, opening positions, cost basis, cash entries, monthly snapshots,
  goals, SIP templates, quotes, preferences and the CAS folio salt.

### Keys

A key is opaque: compare it whole, don't parse it. Its form is:

| Group | Key |
| --- | --- |
| holdings | `cogvest:asset:<asset record id>` |
| cash | `cogvest:cash:label:<institution label, trimmed and lower-cased>`, or `cogvest:cash:none` for entries without a label (a label, even "none", can never produce it) |
| fixed deposits | `cogvest:fixedDeposit:<deposit id>` |
| PPF | `cogvest:ppf:<account id>` |
| EPF | `cogvest:epf:<account id>` |

Keys are unique within a file. They stay the same across exports, app
updates, and a CogVest backup and restore, because records keep their ids.
They change when data is entered or imported again without a backup. A
reader should match by key first, then fall back to `identifiers` and ask the
user to confirm.

### Values

Each row's value is the number CogVest shows for that record on `asOf`,
computed with the same pure functions:
- holdings: units × the latest price, as on Holdings;
- cash: the Cash balance;
- fixed deposits: the accrued or maturity value;
- PPF: the confirmed balance;
- EPF: the recorded balance.

There is no new valuation logic.

| Row | `valueAsOf` | `valueSource` |
| --- | --- | --- |
| holding with a fetched price | the quote's date | "AMFI NAV", "NSE close", "BSE close", "Yahoo Finance" |
| holding with a manual price | the manual price's date | "Price you entered" |
| holding with no price yet | null | null, with the note "No price yet." |
| holding CogVest V1 can't value (a USD asset, or a share not linked to NSE or BSE) | null | null; units are given, with the note "No USD to INR rate in CogVest yet." or "CogVest can't price this holding yet." |
| deposit not started, PPF not opened | null | null, with the note "Starts on …" or "Opens on …" |
| cash | `asOf` | "Cash balance" |
| fixed deposit | `asOf` | "Accrued value" or "Maturity amount" |
| PPF | the latest balance or ledger date applied | "Confirmed balance" |
| EPF | the last passbook or event date | "Recorded balance" |

A stale price keeps its own date and source. Nothing is relabelled as
today's.

### Currency

- `nativeCurrency` is always given. `nativeValue` is null only when CogVest
  has no value for the record (see Values).
- `inrValue` equals `nativeValue` for INR.
- For USD, `inrValue` is given only with an explicit dated rate in `fx`.
  Without one it is `null`, `notes` says "No USD to INR rate in CogVest yet.",
  and `totals.rowsWithoutInrValue` counts the row.
- USD is never summed as INR.

## Versioning

- `formatVersion` changes only for a breaking change. Adding an optional
  field doesn't change it.
- Readers refuse an unknown `format` or `formatVersion` and change nothing.
- Each version has a committed synthetic fixture with at least one row in
  every group, and every branch: a USD row with no rate, a holding with no
  price, a stale manual price, a `cogvest:cash:none` row, a matured deposit, a
  deposit not yet started, and a PPF suffix shorter than 4 digits. Names,
  numbers and ISINs (`INE000…` style) are made up.
- Each version's fixture is committed twice: the plaintext
  (`src/testing/familySummaryFixture.v1.json`) and an encrypted copy
  (`src/testing/familySummaryFixture.v1.test.age`). A test regenerates the
  plaintext from the synthetic seed and compares. The encrypted copy decrypts
  with the test-only key committed next to it
  (`familySummaryFixture.test-only-key.txt`; its recipient is
  `familySummaryFixture.test-recipient.txt`). Jest checks it with
  `age-encryption`. The Kinfile side checked it with the official `age` CLI
  v1.4.0 on 6 December 2026 (byte-for-byte match). CI repeats that check on
  every run: it downloads the CLI v1.4.0 release, verifies its SHA-256, and
  compares the decrypted file with the JSON byte for byte.

| Version | Since | Fixture |
| --- | --- | --- |
| 1 | CogVest 1.0.48 | `familySummaryFixture.v1.json` |

## Verification

- **Domain:** groups and exclusions; values matching the screen functions;
  stale prices; USD without a rate; key stability and uniqueness; a test that
  walks the output and finds no excluded collection; masking-independent
  output.
- **Crypto:** a round trip through `age-encryption` with the test key. A
  malformed recipient is refused. The CLI-compatible fixture decrypts.
- **Screen:** cancelling the key, preview or picker writes nothing; a failed
  write leaves no partial file and shows a plain error. A Maestro smoke-tier
  flow opens the row and cancels.
- **Review:** this is a critical change (privacy, and new crypto code), so it
  gets an adversarial review of the export path before merge.
