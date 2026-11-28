# CogVest

CogVest is an Android-first, local-first React Native portfolio tracker for
Indian retail investors. It replaced the owner's Excel investment tracker and is
now their only investment record.

What it tracks:

- **Holdings:** stocks, mutual funds, ETFs, debt and crypto, from opening
  positions, purchases and sales. It also handles splits, bonus shares and
  demergers.
- **Quotes:** current quotes with an honest manual fallback and saved provenance.
  Mutual fund price history comes from AMFI.
- **Cash:** cash and investing cash, and Futures wallets with linked transfers.
- **Accounts:** PPF and EPF.
- **Returns:** dividends and payouts, plus portfolio and holding XIRR with a
  benchmark comparison.
- **Plans:** monthly snapshots on Progress, SIP templates, savings goals, target
  allocation and fund sectors.
- **Imports:** CSV holdings and transactions, Zerodha tradebook, CAS statements,
  EPFO passbook PDF and PPF CSV.
- **Privacy:** value masking, an optional app lock, Minimal Mode and a masked
  home-screen widget.
- **Backups:** manual backup and restore, with optional passphrase protection.

The app is built with Expo SDK 58 (React Native 0.88), Expo Router, TypeScript,
Zustand, MMKV, Zod, Reanimated, and Victory Native on Skia for charts. There is
no backend, auth, cloud sync, analytics, or push notification dependency.

## Current Phase

V1, V2 (#137) and V3 (#138) are complete. Current work is stabilization
(#846): verification, real-shaped fixtures and release safety ahead of new
features. Financial correctness, recoverability, and release safety take
priority. See `AGENTS.md` and `docs/cogvest-master-spec.md` for scope, and the
spec's Active Version section for what shipped in each preview.

### Portfolio Backups

In Settings, choose **Back up portfolio** and select a trusted folder.
- Backups contain sensitive financial data.
- They are plain JSON unless you set a passphrase, which encrypts the file with
  AES-256-GCM (#760). CogVest never stores the passphrase, so a forgotten one
  cannot be recovered.
- The selected Android document provider may sync the file; CogVest does not
  upload it.
- CogVest reminds you when the last backup is getting old (#759).

**Restore backup** validates the backup and asks for the passphrase if the file
is protected. It shows the record counts of the current portfolio and of the
backup, then asks you to confirm the replacement.
- It replaces the complete portfolio and preferences and never merges them.
- Saved quote timestamps and sources are kept as they were, not refreshed.
- Back up the current portfolio first if needed.

**Compatibility:**
- Backup format 1 writes portfolio schema 21 and reads schemas 9 to 21.
- Files can be up to 5 MiB.
- Unsupported or corrupt files are rejected without changing the portfolio.
- Unresolved storage recovery blocks backup and restore.

Keep a separate backup before uninstalling or clearing app storage; there is no
automatic backup or cloud recovery. Details:
[backup contract](docs/roadmap/backup-restore-contract.md).

## Required Tools

- Node.js 22.13 or newer (Expo SDK 58) and npm.
- Git.
- Android Studio.
- Android SDK and Platform Tools.
- Android Emulator with a supported Android API image; no specific phone model is required.
- `adb` on `PATH`.
- Java 17 or newer. Android Studio JBR Java 21 is the recommended default.
- Optional: Maestro CLI for local Android E2E tests.
- Optional: Expo account and EAS CLI only for release-candidate build work.

Recommended Windows environment values:

```powershell
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
```

Add these folders to `PATH`:

```text
%JAVA_HOME%\bin
%ANDROID_HOME%\platform-tools
%USERPROFILE%\.maestro\bin
```

Native Android builds on Windows also need a long-path-aware ninja (1.12 or
newer) with Windows long paths enabled. The Android SDK's CMake 3.22.1 ships
ninja 1.10.2, which fails on Gesture Handler's codegen paths. Either install
the SDK's CMake 3.31.6, which ships ninja 1.12.1, or use the ninja in Visual
Studio Build Tools (folder `18` for the current Build Tools, `2022` for older
ones). Point the build at one of them:

```powershell
$env:COGVEST_NINJA = "$env:LOCALAPPDATA/Android/Sdk/cmake/3.31.6/bin/ninja.exe"
# or
$env:COGVEST_NINJA = "C:/Program Files (x86)/Microsoft Visual Studio/18/BuildTools/Common7/IDE/CommonExtensions/Microsoft/CMake/Ninja/ninja.exe"
```

`cogvestNinja` in `~/.gradle/gradle.properties` works too. Even then, keep the
checkout path short: a deep worktree path can still fail. After changing the
ninja, delete `android/app/.cxx` and `node_modules/*/android/.cxx` so CMake
reconfigures.

A full native build (Skia, Reanimated and the other C++ modules) needs a lot of
memory. If the Kotlin daemon or the C++ linker runs out of memory, close the
emulator for the build and limit Gradle's workers:

```powershell
$env:GRADLE_OPTS = "-Dorg.gradle.workers.max=2 -Dkotlin.compiler.execution.strategy=in-process"
```

## Setup

Install dependencies:

```powershell
npm install
```

Check the project:

```powershell
npm run test:verify
```

This runs TypeScript, ESLint, the Maestro selector lint, Jest, and Expo doctor.

## Common Commands

```powershell
npm run typecheck       # TypeScript only
npm run lint            # ESLint, no warnings allowed
npm test                # Jest / React Native Testing Library
npm run doctor          # Expo doctor
npm run test:verify     # typecheck + lint + maestro:lint + tests + doctor
npm run start:clear     # start Metro with a clean cache
npm run android         # local native Android build/install
npm run android:doctor  # PC Android tooling readiness check
npm run android:smoke   # emulator/package smoke check
npm run test:v1:pc      # checks + emulator/package readiness, not APK freshness
npm run android:apk     # local debug APK
npm run android:apk:emulator # local x86_64 APK for the emulator
npm run android:apk:release  # locally signed release APK
npm run android:e2e     # local x86_64 E2E-package APK for Maestro
npm run maestro:check   # optional Maestro readiness check
npm run maestro:lint    # Maestro selector-policy lint
npm run maestro:smoke   # Maestro smoke tier
npm run maestro:test    # full Maestro E2E suite
npm run visual-qa:android    # seeded screenshots for visual QA
npm run check:live-providers # live AMFI and Yahoo checks (needs network)
npm run release:check-harness # release bundle has no QA harness
```

Default GitHub PR CI runs the lightweight checks only. Emulator, APK, and
Maestro checks are local PC verification steps unless explicitly requested.

## Local Android Development

Start an emulator in Android Studio, then verify:

```powershell
adb devices
```

Expected output includes:

```text
emulator-5554    device
```

For normal development, start Metro:

```powershell
npm run start:clear
```

Then press:

```text
a
```

Expo opens CogVest on the Android Emulator.

Use a local native build when native project output or a fresh installed dev
build is needed:

```powershell
npm run android
```

Do not use EAS cloud builds for quick local developer testing unless explicitly
asked. The local Android build is the default PC-only path.

## Local APK Testing

APK files are installable on the emulator:

```powershell
adb install -r path/to/app.apk
```

Uninstall CogVest:

```powershell
adb uninstall com.abdulshaikh.cogvest
```

APK versus AAB:

- APK is for local install and emulator smoke testing.
- AAB is for Play Store distribution and is not directly installable locally.

V1 dev-complete requires local APK build/install verification. Production AAB
success is a release-candidate gate, not a normal development gate.

## Preview Releases

Installable preview APKs are built by Expo (EAS) from GitHub. The Expo free plan
has a small monthly build quota, so cut a preview only for a set of changes
worth installing; small fixes can ship as a locally signed APK
(`npm run android:apk:release`).

1. On a `release/<version>-preview` branch, bump `version` in `app.json` and
   `package.json` (and the root entries of `package-lock.json`), increase
   `android.versionCode`, and add the new identity to
   `docs/release/android-version-history.json`. Never reuse a `versionCode`.
2. Merge that PR after CI passes.
3. Tag the merge commit on `main` and push the tag. The
   `Android Preview APK` workflow typechecks, tests and runs `eas build
   --profile preview`:

   ```powershell
   git tag -a v1.0.44-preview.1 -m "CogVest 1.0.44 preview 1"
   git push origin v1.0.44-preview.1
   ```

4. After the EAS build, the workflow publishes the GitHub pre-release. The
   notes include the APK link, each merged PR's `## Release note` and the
   release PR's `## Release verification` section.
5. Install the published APK on the test phone and smoke-test it before
   sharing the release (#844). Use the test phone only, never a personal one.

Preview APKs are built for 64-bit ARM phones only (`arm64-v8a`), which keeps
the build inside the 45-minute EAS limit. They do not install on x86 emulators;
use a local build there. The workflow fails if EAS cancels the build.

Full details: `docs/release/android-release-process.md`.

## Maestro E2E

Maestro is optional local Android E2E tooling. It drives the emulator like a
user and validates black-box flows.

Check readiness:

```powershell
npm run maestro:check
```

Run the smoke tier (15 flows, at most 15 minutes) for any UI or `e2e/`
change:

```powershell
npm run maestro:smoke
```

Run the full tier (every top-level `e2e/*.yaml`) weekly and before a release
gate, and log it in `docs/testing/e2e-runs.md`:

```powershell
npm run maestro:test
```

Run one flow:

```powershell
npm run maestro:test -- e2e/smoke-launch.yaml
```

The runner targets the debug package by default. To run against an E2E build
(`npm run android:e2e`) without Metro, set
`$env:COGVEST_APP_ID = "com.abdulshaikh.cogvest.e2e"` first. With several
devices attached, set `$env:ANDROID_SERIAL` as well.

Maestro flows can clear app state and create test data. Keep them out of
default PR CI unless requested.

See `docs/testing/maestro-e2e.md` for install and troubleshooting details.

## V1 Verification Gate

`npm run test:v1:pc` checks the code and Android environment; package presence
does not prove that the installed APK contains current changes. Before claiming
installed-app verification, build `npm run android:apk:emulator`, install its
`android/app/build/outputs/apk/debug/app-debug.apk` with `adb install -r`, and run
the relevant Maestro flows. Use the documented release build for release-specific
checks. Full release criteria live in
`docs/release/v1-release-checklist.md`.

## Repository Map

```text
app/                 Expo Router routes and navigation (plus *-qa seed routes)
src/components/      Shared UI components
src/domain/          Pure domain calculations, validators, formatters
src/features/        Feature screens, hooks, and feature tests
src/hooks/           Shared React hooks
src/services/        Storage, quote, import and backup services
src/store/           Zustand store and selectors
src/testing/         Test helpers and synthetic fixtures
src/theme/           Colors, spacing, typography, theme tests
src/types/           Shared record types
src/utils/           Small shared helpers
modules/             Local Expo native modules (PBKDF2, screen security,
                     share intent, home-screen widget)
plugins/             Expo config plugins for the Android build
scripts/             Build, verification and release helpers
e2e/                 Maestro Android E2E flows
docs/                Specs, roadmap, release, testing, and design docs
```

Domain rules:

- Persist raw data.
- Derive portfolio state from raw data.
- Keep business logic out of components.
- Put pure calculations in `src/domain/`.
- Use INR as the reporting currency while preserving each asset and quote's
  native currency until explicit conversion.
- Behaviour fields are optional.

## Documentation Index

- Agent instructions: `AGENTS.md`
- Full product spec: `docs/cogvest-master-spec.md`
- Holdings CSV onboarding: `docs/onboarding/holdings-csv-import.md`
- Transaction history CSV onboarding: `docs/onboarding/transaction-csv-import.md`
- Version roadmap: `docs/roadmap/cogvest-version-roadmap.md`
- V1 PC verification matrix: `docs/testing/v1-core-flow-test-matrix.md`
- Excel parity gate: `docs/testing/excel-parity-checklist.md`
- Android PC harness: `docs/testing/android-pc-test-harness.md`
- Maestro E2E: `docs/testing/maestro-e2e.md`
- Maestro tier run log: `docs/testing/e2e-runs.md`
- Seeded visual QA: `docs/testing/seeded-visual-qa.md`
- Real-shaped fixture performance: `docs/testing/2026-11-28-real-shaped-fixture-performance.md`
- Financial label and format contract: `docs/design/financial-label-format-contract.md`
- Backup and restore contract: `docs/roadmap/backup-restore-contract.md`
- Android release process: `docs/release/android-release-process.md`
- V1 release checklist: `docs/release/v1-release-checklist.md`
- V1 screen baseline: `docs/design/v1-screen-baseline.md`
- Adversarial stabilization review: `docs/reviews/2026-07-11-adversarial-codebase-review.md`

## License

Copyright (c) 2026 Abdul Gaffar Shaikh. All rights reserved. The source is
published for viewing only; see [LICENSE](LICENSE).
