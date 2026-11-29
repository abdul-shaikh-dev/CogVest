# Full-Portfolio Backup and Restore

Issue: [#24](https://github.com/abdul-shaikh-dev/CogVest/issues/24).
Ordering: [#138](https://github.com/abdul-shaikh-dev/CogVest/issues/138).
Decision date: 10 September 2026.
Status: implemented and verified on a fresh standalone Android APK.
Evidence: [backup/restore verification](../testing/backup-restore-evidence.md).

## Product Contract

CogVest must let a user save their complete portfolio to a user-selected file
and restore it without depending on an account, cloud service, or source broker.
The owner approved complete replacement restore, not portfolio merging.

- Settings offers **Back up portfolio** and **Restore backup**.
- Export leaves the live portfolio unchanged. Show success only after the file
  is written and read back successfully. A canceled picker is not an error.
  Do not overwrite an existing backup silently. On a failed write, remove only
  the new partial file if permitted and report any cleanup failure honestly.
- Restore validates the entire selected file without mutation, then shows its
  creation date, app version, record counts, and which current records and
  preferences will be replaced. Compare counts, not misleading net additions.
- Copy explicitly says: **This replaces the portfolio on this device. It does
  not merge portfolios.** Offer backing up current data before proceeding.
- Require an explicit replacement confirmation; never restore on file selection.
- Cancellation, rejected input, and failed commits retain the original data.
- Identical-file restore never duplicates records. Duplicate IDs or conflicting
  identities within an incoming portfolio are invalid, not merge candidates.
- After success, route to Dashboard, clear obsolete form/session state, and
  apply restored preferences. Do not strand the user in the restore review.
- Restore keeps this device's privacy settings, value masking and screenshot
  blocking, whatever the backup holds (#718). An older backup, or one made with
  masking off, must not turn a protection off. Other display preferences come
  from the backup, and the restore review says so.

No cloud sync, scheduled backups, arbitrary Excel imports, broker adapters,
encryption implementation, or new dependencies are authorized by this contract.
Use the existing Expo FileSystem picker/directory APIs and Expo Crypto where
appropriate. Preserve Android's existing backup and storage-permission policy.

## Inventory Verified Against Current Code

The current portfolio schema is version 21. A portable backup must be an explicit
versioned format, not a dump of all MMKV keys or a copy of the database file.

| Source | Backup treatment |
| --- | --- |
| `cogvest:v1:portfolio` | Include all assets, opening positions, trades, cash entries, Futures accounts, monthly snapshots, PPF accounts and ledger entries, EPF accounts and entries, distributions, the measurement basis, savings goals, SIP templates, and preferences. |
| Nested record fields | Preserve identities, native currencies, manual valuations, notes, conviction, planned duration, acquisition dates, cash links, quote provenance, and transaction import provenance. |
| Preferences | Include display mode, masking, default chart range, onboarding state, and dismissed nudge versions. |
| `cogvest:v1:preferences` | Since #665, preference changes are saved here, `{ "version": 1, "preferences": … }`, without rewriting the portfolio record; when present it replaces the portfolio record's copy on load. Not a separate backup field: a backup carries the current preferences inside its portfolio record, and a restore clears this key so they apply. A restore journal from an earlier version, which lacks this key, recovers it as absent. |
| `cogvest:v1:quote-cache` | Include current quotes with unchanged source, currency, and timestamp. Manual quotes are user data, not disposable cache. Provider quotes preserve last-known offline valuation, not a promise of freshness. |
| `cogvest:v1:historical-quote-cache` | Include historical prices and provenance, including manual fallback. Preserve basis and timestamps; never relabel fallback as a historical close. |
| `cogvest.cas-folio-salt.v1` | Include the CAS fingerprint identity salt when present. Restoring source records without this salt can break later statement identity/deduplication. |
| `cogvest:v1:quick-portfolio-setup` | Exclude transient setup workflow. Already-saved holdings are in the portfolio. Clear destination setup state atomically on successful restore. |
| Asset-change journals, recovery/quarantine records | Never export operational recovery state as a healthy backup. Block normal backup/restore during unresolved recovery rather than export an apparently empty or partially recovered portfolio. Preserve recovery evidence. |
| React state, UI drafts, lookup results, request state | Exclude. Cancel/reset destination in-flight work when committing restore. |

CAS source PDFs, CSV files, passwords, extracted text, raw folio numbers, API
credentials, and signing secrets are not backup contents. The identity salt is
sensitive contextual data: do not log it or copy real values into test fixtures.
Missing salt with existing salt-dependent CAS provenance must be detected;
silently generating a different salt is not a valid full-fidelity backup.

## File and Validation Boundary

Initial format: JSON envelope `cogvest-portfolio-backup`, format version 1,
portfolio schema 21, creation timestamp, app version, payload, and SHA-256 checksum.
Signed schema 9-20 payloads remain readable: verify the original checksum before
migrating to the current schema. Schema 13 preserves strict demerger links and
validates both linked holdings and their reconstructed acquisition cost.
Schema 14 adds Futures accounts and linked Cash transfers. Schema 15 retires
household income: old Cash `income` additions become `capitalContribution`, and
snapshot `salary`/`monthlyExpense` fields are removed after legacy validation.
Later schemas add records:
- Schema 16: EPF accounts with linked Cash entries (#550).
- Schema 17: dividends and payouts.
- Schema 18: the portfolio measurement basis and funding sources.
- Schema 20: savings goals (#767).
- Schema 21: SIP templates (#766).

Schema 19 adds no records: it corrects monthly market change saved before #647,
and restoring an older backup applies that correction.
All other records, links, financial values, quote evidence, array ordering,
preferences, and CAS salt are preserved. Current-schema backups reject retired
fields. Older exported files are not modified; free-text notes/labels are retained
and can still mention salary. New exports omit the retired structured metadata.
Existing recovery/quarantine copies are retained for recoverability and may
contain legacy fields; migration is not a promise to scrub every historical file.
The digest covers UTF-8 JSON of every envelope field except `checksum`. Object
keys are recursively sorted; array order is preserved. Optional undefined live
fields are absent from JSON. No other format/schema combination is supported;
older and newer unsupported versions are rejected without modifying storage.
The checksum detects corruption; it is not authentication or encryption.

The current limits are 5 MiB UTF-8, depth 24, 10,000 records per collection,
50,000 total portfolio records, and 500,000 inspected values. Android reads are
bounded natively to 5 MiB plus one sentinel byte, independently of provider size
metadata. Invalid UTF-8 is rejected. Export uses a unique filename and verifies
the saved bytes before reporting success. No temporary plaintext backup is
created in CogVest's cache.

An ordinary backup file is not encrypted. Before saving, explain that it contains sensitive
financial information and must be stored somewhere the user trusts. The chosen
Android document provider may itself sync files; do not claim all chosen
destinations are device-local. No CogVest-owned upload or cloud account is added.

- Bound input bytes, record counts, and nesting before expensive processing.
  Lock concrete limits with representative large-portfolio fixtures.
- Reject wrong format, checksum mismatch, missing required sections, unknown
  format versions, unsupported fields, malformed dates, non-finite or invalid
  amounts, mismatched currencies, duplicate IDs, and dangling references.
- Verify portfolio-level semantics: canonical asset identities, linked cash,
  inventory timelines/overselling, opening-position cutovers, PPF lifecycle and
  balance, snapshot uniqueness/provenance, and import fingerprints.
- Portfolio hydration is deliberately tolerant of some old data. Its existing
  optional arrays and unknown-field stripping are not sufficient file-import
  validation. Do not silently discard unsupported records or preferences.
- Reuse pure domain validators and supported migrations, then revalidate the
  complete migrated graph. Never migrate live storage while previewing a file.
- First-format older/current/newer compatibility must be explicit: accept only
  supported envelope/payload combinations; reject unsupported ones without
  changes. No speculative historical backup format needs to be invented.
- Export validates its own selected snapshot too; do not emit an unrestorable
  file and call the backup successful.

Supported legacy unlinked cash classifications (`purchaseFunding` withdrawals
and `saleProceeds` additions) are preserved. They are not invented trade links.
When a `linkedTradeId` is present, the referenced trade, amount, date, direction,
and purpose must match. New purchase/sale commands continue using linked cash.

## Passphrase-Protected Backups (#760)

Export can optionally encrypt the backup with a passphrase. The protected file
is a JSON envelope `cogvest-encrypted-backup`, format version 1:

- `kdf`: PBKDF2-HMAC-SHA256 with 600,000 iterations (OWASP's 2023 figure) and
  a random 16-byte salt. Reads accept 600,000 to 2,000,000 iterations. The
  PBKDF2 password is the lowercase hex of the passphrase's NFC UTF-8 bytes:
  Android's PBKDF2 takes characters and providers have encoded non-ASCII ones
  differently, while hex is ASCII and maps one-to-one.
- `cipher`: AES-256-GCM with a random 12-byte nonce and a 16-byte tag.
- `ciphertext`: base64 of the encrypted ordinary backup text and its tag.

The format, version, key settings, salt and nonce are bound to the
ciphertext as GCM additional data in a fixed key order, so changing any of
them fails decryption. The passphrase is normalized to NFC, must be 8 to 256
characters, and is never stored or logged; the screen clears it after saving.
Export checks the sealed text opens to the same backup before writing it.

Restore detects a protected file by its format, checks the envelope before
asking for the passphrase, and after decryption runs the ordinary parser and
review unchanged. A wrong passphrase and a changed file are indistinguishable
under GCM; both say so, keep the file selected for another try, and change
nothing. A protected file is read up to the base64 size of a full backup plus
1 KiB. Ordinary backups stay available and unchanged.

Key derivation calls Android's `PBKDF2WithHmacSHA256` through the local
`modules/cogvest-pbkdf2` Expo module; AES-GCM uses expo-crypto's native
implementation. No cryptography is written in CogVest. A pure-JavaScript scrypt
(N = 2^17) was tried first and took about 71 seconds under Hermes on the
emulator, so the owner chose the native platform route. Where the module is
absent, protection is unavailable rather than slow.

## Backup Reminder (#759)

- Each finished export is recorded on this phone under `cogvest:v1:backup-status`:
  - the time of the export;
  - a fingerprint of the saved records (display preferences excluded);
  - the number of records it saved.
- That key is device-only. Backups do not include it and a restore never writes it, so a restore does not count as a backup. An unreadable record starts afresh, which at worst shows the reminder again.
- Settings shows "Last backup: <date>" or "No backup recorded on this phone yet.", and a reminder interval: Off, 7, 30 (default) or 90 days.
- The Dashboard shows a dismissible note only when all of these hold:
  - the portfolio has records;
  - it differs from the last backup;
  - the interval has passed since the last backup (or since tracking began, for a phone that never exported), or at least 25 records were added since the last backup.
- "Not now" hides the note for one interval. In Minimal Mode it shows only after 90 days. The note is in-app only and never blocks tracking.

## Automatic Backup (#899)

Automatic backup writes an encrypted backup to a folder the user picked once,
without being asked. It is off until the user turns it on in Settings ›
Automatic backup.

- **Set-up.** The user picks a folder through Android's folder picker (a
  persistable document-tree grant, no storage permission) and enters a
  passphrase twice. CogVest derives a key with the #760 settings (PBKDF2,
  600,000 iterations, random salt) and writes the first backup at once.
  Nothing is saved unless that first backup is written and read back.
- **Key storage.** The derived key, its salt and iteration count are kept in
  app storage under `cogvest:v1:auto-backup` beside the records they protect
  (owner decision, 30 November 2026). The passphrase is never stored. The key
  is device-only: backups don't include it and a restore never replaces it.
  Turning automatic backup off deletes it; files already written stay.
- **File format.** Each file is the ordinary #760 protected envelope. A fresh
  nonce is used per file; the stored salt and iterations go in the header, so
  the passphrase alone opens any automatic backup through the normal Restore
  flow.
- **Names and rotation.** Files are named
  `CogVest-auto-YYYY-MM-DD-HHmmss-protected.json` in local time. One file is
  kept per day: a later backup on the same day replaces that day's earlier
  file. The newest 3, 7 (default), 14 or 30 days are kept. Only names that
  match the automatic pattern are ever removed; manual backups and every other
  file in the folder are left alone. Days newer than the file just written are
  kept, so a clock moved back loses nothing. A file that can't be removed is
  left for the next run and never fails the backup.
- **When it runs.** In the app only, with no background service: at launch,
  when the app goes to the background, and two minutes after the first record
  change (later changes don't postpone it). Each start writes only when a
  backup is due: the records differ from the last automatic backup, or the
  last one is 7 days old. With no records, nothing is written. It is off
  during visual QA sessions and while a local data recovery is pending.
- **Checks.** Each file is encrypted, decrypted again in memory, written, then
  read back and compared. A file that fails the write or the read-back is
  deleted. One run happens at a time; turning it off during a write records
  nothing.
- **Failures.** A failure is recorded with its kind and time and shown in
  Settings, on the Automatic backup screen and as a Dashboard note until a
  backup succeeds. The next automatic try waits 60 minutes. Each kind has one
  fix: folder gone or access removed → choose another folder; write or
  read-back failure, or records that couldn't be packed → try again; damaged
  key → set up again with the passphrase. An unreadable saved setting is
  removed and shows as Off.
- **Reminder.** A successful automatic backup counts as a backup for the #759
  reminder, so the manual note stays away while automatic backup works.
- **Known limit.** A restore replaces the portfolio; the next automatic backup
  that day replaces the file written earlier that day. Earlier days, manual
  backups and the file just restored from are not affected.

## Atomic Replacement and Recovery

`src/store/index.ts` already journals portfolio/current-quote/historical-quote
changes and publishes state only after persistence succeeds. Reuse that pattern,
but do not assume its three-key journal covers a full restore: CAS identity salt
and setup state are additional affected keys.

1. Parse, validate, and prepare a detached immutable replacement candidate.
2. Record a revision/fingerprint of destination data for the preview. If it has
   changed before confirmation, rebuild the preview and obtain confirmation again.
3. Prevent concurrent mutations during the commit and invalidate in-flight quote,
   snapshot, import, and setup work so old responses cannot modify restored data.
4. Durably journal all affected original keys before writing any replacements.
5. Persist the complete candidate, quote context, CAS salt, and setup reset.
6. Verify writes, finalize the journal, then publish all relevant in-memory state.
   Update or recreate the quick-setup store too, not just its persisted key.
7. If any step fails, retain/restore the original state. If rollback also fails,
   keep the durable journal and block mutations until recovery completes.

Journal deletion is the commit point. If its verification fails after deletion,
accept success only when all five replacement keys can be verified and the
journal is absent. An unreadable outcome blocks writes and requests restart;
never attempt an unjournaled rollback or claim the old data is certainly intact.
Restore review checks destination readiness and revision, not whether the old
portfolio itself passes export validation. An intact backup can replace an
unexportable destination, but not bypass an unresolved recovery incident.

At cold launch, recovery must happen before portfolio hydration, CAS fingerprint
provider creation, or setup-session loading. Crash injection between every
persistent operation must prove the result is the entire old portfolio or the
entire committed replacement, never a mixture. Journal format changes must retain
recovery of existing asset-change journals.

Keep the restore path write-locked only for the synchronous commit boundary;
file picking and review must not freeze the app. Success must not depend on
online quote refresh or historical-provider availability.

## Delivery Plan

1. **Portable format and domain proof.** Implement explicit export selection,
   strict envelope/graph validation, deterministic integrity checking, limits,
   version compatibility, and immutable preview summaries. Prove round trips
   on synthetic mixed portfolios before exposing any restore button.
2. **Transactional store integration.** Add one replacement command, extend
   recovery to every affected key, handle stale previews/in-flight work, and
   inject write, verification, journal cleanup, rollback, and restart failures.
   Preserve all current store and migration behavior.
3. **Settings and Android file flow.** Add a focused backup/restore route using
   existing UI patterns, labeled actions, privacy warning, validation errors,
   replacement confirmation, safe Back/cancel, and post-success navigation.
   Keep backup/restore accessible in Minimal Mode.
4. **Adversarial and installed verification.** Review owned changes against
   this contract, run checks, build/install a fresh local APK, and verify actual
   Android document-provider export/selection and cold-restart persistence.
   Update #24 with evidence; close only when its full acceptance passes.

Implementation PRs reference #24; only the final complete delivery uses
`Closes #24`. The planning PR does not close the feature issue.

## Verification Matrix

| Boundary | Required evidence |
| --- | --- |
| Round trip | Stock, ETF, debt/fund, crypto with native currency, manual prices, sells with linked cash, monthly snapshots, PPF ledger, and V2 preferences retain equivalent derived results using the same valuation clock and quote context. |
| Import continuity | After restore into fresh storage, importing the same synthetic CAS/transaction source retains identity and recognizes duplicates. Test CAS salt present, absent without CAS, and invalid/missing with dependent records. |
| Validation | Corrupt JSON/checksum, wrong type, truncated file, unknown fields/versions, too-large input, invalid dates/currency/amounts, duplicate/dangling links, oversell, and unsupported records all leave destination untouched. |
| Replacement | Empty destination, populated destination, identical backup, stale preview, no-CAS source over CAS destination, and canceled restore do not blend portfolios. |
| Recovery | Inject low-storage/write failures and process restart at each operation; include rollback failure and legacy pending journals. No partial success or misleading reset. |
| Concurrency | Late quote refresh, snapshot automation, CAS import completion, and stale setup state cannot overwrite or append to the restored portfolio. |
| Automatic backup | Folder gone, write failure, read-back mismatch, damaged key, invalid backup, pending recovery, busy, turned off mid-write and rotation that keeps manual files are covered by service tests; Maestro turns it on, backs up after a change and restores the newest automatic file with the passphrase. |
| Android files | Picker cancellation, revoked access, read/write failure, successful save/readback, and import from a supported document provider work without broad storage permissions. |
| User journey | Settings entry, warning, preview, explicit confirmation, Back/cancel, Dashboard return, cold reopen, masking, Minimal Mode, and accessible controls. |
| Suite | Focused domain/store/component tests, `npm run test:verify`, `npm run test:v1:pc`, fresh local APK and Maestro with resulting financial-data assertions. |

Use synthetic data only. Never reset a real portfolio or reinstall destructively
for a test without explicit authorization. A fresh emulator or isolated test
fixture can establish restore-after-data-loss behavior without touching user data.
Do not trigger an EAS build or Play submission for this work.
