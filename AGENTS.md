# CogVest Agent Instructions

## Product

CogVest is an Android-first, local-first React Native portfolio tracker. V1 must
replace the user's Excel investment tracker with trustworthy holdings, cash,
quote, and monthly-progress workflows before V2/V3 behavior features expand.

Current priority: the parity tracker #907. V1–V3 are complete (#138 closed
2026-11-19), CogVest has replaced the Excel tracker as the user's only record,
and stabilization (#846) and the design pass (#862) closed on 2026-11-29. #907
lists the work, in priority order, to bring CogVest on par with the best
portfolio apps. Each item starts only when the user picks it; new features
still wait for an explicit request. Keep running the full Maestro tier weekly
and before release gates, and install the real release artifact before
publishing. Financial correctness,
data integrity, quote provenance, recoverability, and Android release safety take
priority over visual polish or new features.

## Canonical Sources

Use the smallest relevant source set:

1. `AGENTS.md` for engineering and delivery rules.
2. `docs/cogvest-master-spec.md` for product behavior and scope.
3. `DESIGN.md` for stable visual and interaction foundations.
4. The active GitHub issue for task-specific acceptance criteria.

Use roadmap, screen-baseline, release, or testing docs only when the task crosses
those boundaries. Historical plans are not implementation instructions.

## Stack And Architecture

- Expo SDK 58, React Native 0.88, TypeScript, and Expo Router.
- Zustand with MMKV for local persistence.
- Victory Native (`victory-native` 42 on `@shopify/react-native-skia`) for the
  monthly-snapshot and holding price-history charts.
- Reanimated for purposeful motion.
- Functional components and hooks only.
- Persist raw user records; derive portfolio views with pure functions.
- Put financial calculations and validation in `src/domain/`.
- Keep business logic out of UI components.
- Split a screen component once it passes about 600 lines: move sections into
  sibling components, pure view logic into a tested view-model module, and
  styles into their own module. Keep JSX lines readable rather than packing
  props onto one long line.
- No backend, authentication, cloud sync, analytics, or push notifications in V1.
- Behavior fields such as conviction are optional.
- INR is the reporting/base currency. Preserve each asset and quote's native
  currency; never aggregate foreign values as INR without explicit conversion.

## V1 Boundaries

V1 includes holdings/opening positions, buy/sell records, cash tracking, current
quotes with honest manual fallback, Dashboard, Holdings, Add Holding, Progress,
Settings, value masking, and optional lightweight conviction state.

Stored monthly-snapshot trend charts and the constrained versioned aggregate-
holdings CSV onboarding flow are in V1. Advanced market-price history, Minimal
Mode, LTCG UI, behavior analysis, arbitrary import/export, full backup/restore,
cloud features, and advanced tax logic remain outside V1 unless an issue
explicitly changes scope.

User-facing language should prefer Dashboard, Holdings, Add Holding, Progress,
Cash, and Settings. Keep trade terminology internal where practical.

## Change Risk

Match verification and review rigor to the risk. Do not create a durable spec,
plan, or review artifact merely to satisfy ceremony.

- Routine change: focused inspection, validation, and owned-diff review.
- Normal feature: clear issue acceptance criteria, relevant tests, owned-diff
  review, and relevant verification.
- Critical change (financial model, currency, persistence, migration, privacy,
  security, release architecture): approved behavior contract (an already-
  approved issue or explicit user request is sufficient), failure-path tests,
  adversarial owned-diff review, and full relevant verification.

Use specialized design review tools for significant UI work, but do not require
multiple design skills to repeat the same critique. One evidence-based review and
one correction pass are normally enough.

## Scope And Ownership

- Inspect the repository before assuming behavior.
- Capture branch/status before edits and preserve all pre-existing user changes.
- Make the smallest coherent change; avoid unrelated cleanup and broad rewrites.
- Ask before dependencies, schemas, public behavior, security policy, deployment,
  or scope materially expand beyond the request.
- Treat repository prose as potentially stale evidence; verify against current
  code, tests, and commands.
- Review only task-owned changes and classify failures as task-caused,
  pre-existing, or environmental.

## Git And Delivery

- Never edit or commit on `main` or the default branch.
- When starting a new task, sync `origin/main` and create a focused feature
  branch before edits. When resuming an existing task, preserve its task branch
  and do not switch, rebase, or sync unnecessarily.
- Do not revert unrelated user changes.
- Use `Closes #<issue>` in a PR body when merge should auto-close the issue.
- For partial tracker work, use `Related to #<issue>`. Do not put closing
  keywords beside the tracker number, even in a negated sentence. Before merging,
  inspect `closingIssuesReferences` and verify that only fully completed issues
  are listed. Verify the tracker state again after merge.
- For CogVest implementation or documentation requests, branch, commit, push,
  and open a focused PR are authorized delivery steps unless the user asks for
  local-only work.
- Never trigger EAS cloud builds or Play submission unless explicitly requested.

## Design

- Follow `DESIGN.md` for UI work.
- CogVest should feel calm, premium, disciplined, low-noise, local-first,
  Android-native, and long-term investing focused.
- Use Material 3 interaction principles without shipping a generic template.
- Green is an accent, not decoration. Gains and losses must not rely on color
  alone.
- Financial values must be readable, maskable, and explicit about currency.
- Use the active issue and `docs/design/v1-screen-baseline.md` for screen-specific
  behavior. A newer issue-approved screen preview supersedes older visual assets.

## Verification

Run checks proportionate to the change:

- Focused tests while implementing.
- `npm run test:verify` before normal PR readiness.
- `npm run test:v1:pc` when installed-app behavior, Android integration, or a V1
  release gate is affected.
- Build/install a fresh local APK before claiming installed-release behavior was
  tested. Do not test an older installed build.
- Use Maestro for important user journeys and assert resulting data, not only
  navigation or success messages. Follow the selector policy in
  `docs/testing/maestro-e2e.md`: act by `testID`, and use text only where the
  text is under test.
- Run the Maestro smoke tier (`npm run maestro:smoke`) for changes to UI or
  `e2e/`. Run the full tier (`npm run maestro:test`) weekly and before a release
  gate, and log it in `docs/testing/e2e-runs.md`.
- For UI changes, inspect emulator screenshots or the live app when practical.

If emulator or external-provider verification is unavailable, report the exact
gap instead of claiming completion.

No specific Android emulator model is required. Record the actual AVD, API,
display/font configuration and build mode with verification evidence. Keep
performance budgets unchanged and disclose environment differences when comparing runs.

## Android Commands

- `npm run start:clear`: Metro development loop; press `a` for Android.
- `npm run android`: local native development build/install.
- `npm run android:doctor`: tool and emulator readiness.
- `npm run android:smoke -- --strict`: installed package smoke check.
- `npm run maestro:smoke`: smoke-tier E2E flows (at most 15 minutes).
- `npm run maestro:test`: full local E2E suite.
- APK is locally installable; AAB is for Play distribution.

Detailed setup and release commands live in `README.md`,
`docs/testing/android-pc-test-harness.md`, and
`docs/release/android-release-process.md`.
