# CogVest Design System

CogVest is a calm, premium, Android-first investing app for long-term portfolio
tracking. The interface should feel disciplined, local-first, low-noise, and
trustworthy. It should help a user understand their investments without pushing
them into trading behavior.

Use Material 3 as the usability foundation, but do not ship a generic Material
template. CogVest should feel quieter, more deliberate, and more portfolio-led
than a standard finance dashboard.

Every UI task must follow this document unless the issue explicitly says
otherwise.

## Principles

These eight principles (#862) decide cases the detailed rules below don't
cover. When a screen breaks one, fix the screen rather than adding an exception.

1. **One number per glance.** A row, card or tile leads with one primary figure
   and at most two supporting ones. Anything more belongs in detail or behind a
   disclosure.
2. **Explain once, then step aside.** Explanatory copy appears on demand or in a
   one-line row with a chevron, not as a permanent card on a routine screen.
   Warnings about incomplete or stale data are not explanations; they stay
   visible while the problem exists.
3. **One number grammar.** Lists, summaries, sheets and charts use compact INR
   (₹13.9L, ₹57.11K). Detail heroes, ledgers, entry and review use full
   precision (₹41,956.25). A sheet follows the screen it opens from.
4. **One control per job.** One range selector, one choice control per kind of
   choice, one icon and chevron set, and one header pattern. A new screen reuses
   them before it invents another.
5. **Colour has a job.** Green means action, selected state or gain. Links and
   navigation use neutral text with a chevron. Asset-class colours are
   categorical and never read as warning or loss.
6. **Explain numbers that disagree.** When two figures can point different
   ways, such as holdings P&L and whole-portfolio XIRR, the UI says what each
   measures before it shows signed colour.
7. **Theme and mode parity.** A design change is reviewed in dark, light,
   Standard, Minimal and large font before it ships.
8. **Features live where they act.** Settings holds preferences, privacy and
   data safety. Tools such as targets, SIPs, futures and imports are reached
   from the screen they affect; Settings may keep a secondary link.

## Screen Contracts

Use `docs/design/v1-screen-baseline.md` and the active issue for screen-specific
behavior. A newer issue-approved preview supersedes older visual assets for
that screen. Update only the canonical screen contract and assets
that materially remain useful; do not synchronize every historical mockup.

## Brand Identity

The approved CogVest mark is the asymmetric open C with a heavier lower
crescent and three integrated rising bars. Use the production assets documented
in `docs/design/brand-assets.md`; do not redraw, recolour, crop, rotate, or
independently reposition parts of the mark.

- Brand Green is `#0E6B4F`; Private Ink is `#11181C`.
- Brand Green belongs to identity artwork. It is not interchangeable with the
  product's semantic action or profit greens.
- Use flat artwork without gradients, bevels, outlines, or decorative shadows.
- Keep clear space equal to at least one quarter of the mark width.
- Use the tagline only in marketing or repository artwork, never inside the app.
- Android launcher masks are applied by the operating system; do not ship a
  pre-rounded launcher icon.

## 1. Visual Theme & Atmosphere

### Everyday Screen Hierarchy

Use familiar navigation and useful visual cues rather than new visual metaphors.
Routine overview, chart, ledger and settings groups should use the open `section`
appearance of `PremiumCard`; reserve contained cards for decisions, warnings,
confirmations and distinct tasks. Do not flatten dialogs or error states.
Use spacing and alignment to group content without nested decorative containers.
Keep critical financial scope, quote provenance and recovery information visible.
Remove redundant subtitles only when the remaining labels establish the meaning.
Financial values use tabular numerals; prioritize the main value over supporting
labels. A visual quantity cue must preserve its real scale and its numeric label.
Keep original asset names and existing routes; presentation changes must not
alter records, matching, calculations or transaction behavior.

CogVest should feel like a private portfolio room, not a trading floor.

### Minimal Mode

Use the existing layouts with fewer default metrics, not a second navigation
system. Dashboard shows value and allocation with an `Invested & returns`
disclosure. Holdings shows identity, current value and the scaled weight bar;
invested and performance remain in holding details. Progress keeps one portfolio
trend with `Comparisons & breakdowns` on demand. Keep month history, estimate and
coverage warnings, financial scope, masking and essential actions available.
Expanded performance keeps signed gain/loss colors; collapsed summaries are
neutral. Do not change financial calculations or hide problems to make the view
quieter. Standard retains its information-rich hierarchy.

The visual atmosphere is:

- Calm: use neutral graphite or soft light surfaces, with readable text in both.
- Premium: spacing, alignment, and typography are precise; nothing feels rushed.
- Disciplined: every element has a purpose and every number has context.
- Local-first: the app feels personal and private, not social or cloud-centric.
- Fintech: numbers are readable, states are clear, and money movement is obvious.
- Android-native: navigation, touch targets, gestures, and system behavior fit Android.
- Long-term investing focused: the UI emphasizes holdings, progress, and allocation over short-term price action.

Design inspiration:

- Linear: calm precision, quiet surfaces, restrained density.
- Wise and Revolut: financial clarity and directness.
- Apple: whitespace, restraint, and confidence.
- Stripe: elegant hierarchy and polished information architecture.
- CogVest identity: green accent, behavioural discipline, and local-first trust.

Do not copy any brand directly. Use the references only as directional cues.

## 2. Color Palette & Roles

Issue #537 approves neutral graphite and soft light. Shared semantic tokens live
in `src/theme/palettes.ts`; read them with `useTheme` and `createThemedStyles`,
never a fixed palette in screen/component code.

| Token | Dark | Light | Role |
| --- | --- | --- | --- |
| Background | `#181A1B` | `#F4F6F5` | Root canvas |
| Surface | `#222527` | `#FFFFFF` | Cards and sheets |
| Elevated | `#2D3133` | `#E9EEEB` | Inputs and active panels |
| Primary text | `#F1F3F4` | `#18241D` | Headings and values |
| Secondary/muted text | `#AFB6BA` | `#526258` | Readable supporting copy |
| Primary/profit | `#5CDA86` | `#176B3B` | Actions and signed gains |
| Inverse text | `#18241D` | `#FFFFFF` | Filled action labels |
| Separator | `#3E4447` | `#D2DCD5` | Quiet dividers |
| Strong border | `#828C91` | `#718078` | Control outlines |
| Warning | `#F5BD62` | `#805300` | Incomplete data and stale quotes |
| Crypto | `#C3A6FF` | `#6A3FB5` | Crypto asset class in charts |
| Loss | `#FF8278` | `#B42318` | Signed losses and errors |

Appearance is independent from Standard/Minimal and masking. New installs follow
Android; existing installs and old backups without a preference retain Dark.
An unavailable system scheme resolves to Dark. Theme changes must not remount
navigation or clear drafts. Native dialogs follow the chosen appearance through
React Native Appearance. Brand artwork and the pre-JavaScript splash remain
Private Ink; the splash cannot read the saved app override before startup.

Rules:

- Green is an accent, not decoration.
- Use green to signal brand, progress, selected state, and clear positive outcomes.
- In code, use the semantic `primary` token for actions, active tabs, and
  selected states; use the semantic `profit` token for financial gains. These
  currently share a value in each theme (see the table), but they must not be
  treated as interchangeable.
- Asset-class colours (`deepGreen` equity, `blue` debt, `crypto` violet,
  `cashBlue` cash) are categorical. Each must stay distinguishable from
  `warning` and `loss` in both themes, so crypto is violet, not amber.
- Text links are neutral with a chevron, not green (principle 5).
- Do not flood dashboards with green.
- Avoid saturated gradient cards unless an issue explicitly asks for them.
- Use `Positive` and `Negative` only for financial state, not generic ornament.
- Warning should be sparse and explanatory, never alarming.
- Prefer borderless true-dark surfaces. Use only subtle hairline separators when structure needs extra clarity.
- Financial values must remain readable on all surfaces.
- All financial values must be maskable and INR-first.
- Filled primary and destructive actions use the theme's inverse label color.
  Selected filters, chart ranges, history months and conviction chips use the
  same primary/inverse pair. Do not put secondary gray on a filled green control.
- Enabled pressed controls retain 98% opacity. Android ripples are behind the
  text: black at 6% for primary/destructive actions, 18% for neutral surfaces.
  Do not overlay a foreground ripple on labels or fade active controls to 75%.
- Secondary text uses the palette's secondary token. Test resting
  and composited pressed states at 4.5:1 minimum; disabled styling is not proof
  of active-state compliance. Gains/losses retain their separate semantic colors.

## 3. Typography Rules

Typography should feel calm, numeric, and disciplined. Use type to create
confidence and hierarchy, not visual noise.

Preferred rules:

- Use the app's configured font system consistently.
- Avoid too many font weights on one screen.
- Prefer clear type-size changes over aggressive color changes.
- Financial values need tabular or visually stable numerals where available.
- Headings should be confident but not oversized.
- Labels should be legible and close to the value they describe.
- Captions should clarify data freshness, input meaning, or privacy.

Suggested hierarchy:

| Role | Use |
| --- | --- |
| Display value | Portfolio total, cash balance, major KPI |
| Screen title | Dashboard, Holdings, Add Holding, Cash, Settings |
| Section title | Allocation, Quote freshness, Trade details |
| Body | Explanatory copy and insight text |
| Label | Field labels and metric labels |
| Caption | Timestamps, helper text, stale data notes |

Shared heading roles use `ScreenHeader` (30sp, bold) and `SectionHeader`
(17sp/24sp, semibold). Section headings keep primary-text contrast and wrap;
they should organize content rather than compete with hero values. Both expose
heading accessibility semantics. Keep 19sp titles for focused panel/dialog titles,
not every label or metric. Do not shrink body text to make a dense card fit.

Display values use the `hero` role (38sp). A screen does not set its own
display size; if a hero needs to be smaller to fit, it shrinks through the
shared role, not a local style.

Numeric formatting:

- Use INR formatting by default.
- Follow the number grammar (principle 3): compact in lists, summaries, sheets
  and charts; full precision with paise on detail heroes, ledgers, entry and
  review.
- Use explicit signs for P&L where useful.
- Percentages should be precise enough to be useful but not overfit: two
  decimals on detail, up to two in lists, whole numbers in chart legends.
- Do not show excessive decimal precision.
- Masked values should keep layout stable.

Copy:

- User-facing copy uses Indian English spelling: realised, unrealised,
  annualised.
- Screen titles match their tab labels.

## 4. Component Styling

Components should feel tactile, quiet, and clearly Android-native.

Cards:

- Routine groups (overview, chart, ledger, settings) use the open `section`
  appearance (§1). Contained cards are for decisions, warnings, confirmations
  and distinct tasks. Routine status such as "showing stored history" is a
  line or badge, not a card.
- Contained cards are borderless with a 16-20px radius.
- Prefer `Surface` for a coherent content group and `Elevated Surface` for inputs
  or selected controls. Do not wrap each subsection in another card; use spacing
  or a hairline separator. A selected radio row inside a settings group is a
  control state, not another informational card.
- Use consistent large radii that feel closer to continuous/squircle curves than sharp Material boxes.
- Avoid coloured card shadows.
- Avoid dense card grids unless the screen is explicitly analytical.

Buttons:

- Primary actions use `Primary Green`.
- Material 3 Expressive emphasis (#785) comes from shape and size, not more
  color: a primary action is a 52 dp pill, while secondary, ghost and
  destructive buttons keep the 14 px rounded rectangle at 48 dp.
- A screen's main header action, such as Holdings' Add, may sit in a round
  neutral `Elevated Surface` container. It is never green; Back stays a
  rounded square and other header icons stay plain.
- Secondary actions use elevated neutral surfaces or subtle hairline separators.
- Destructive actions use `Negative` only when the action is genuinely destructive.
- Button labels should be direct: `Add Holding`, `Save`, `Refresh Quotes`, `Add Cash`.
- Avoid marketing-style CTA language.

Inputs:

- Inputs use `Elevated Surface`, clear labels, and subtle separators only where needed.
- Validation errors use `Negative` with concise copy.
- Keep finance inputs explicit: quantity, price per unit, fees, date, currency.
- Preserve keyboard ergonomics on Android.
- Passphrase and password fields start hidden and end with a show/hide eye
  button (Material's password toggle): eye to show, eye-off to hide, a 48 dp
  target, spoken as "Show passphrase" / "Hide passphrase". `FormTextField`
  adds it whenever `secureTextEntry` is set; pass `secretName` for the spoken
  word. A shown secret uses Android's visible-password keyboard so it stays
  out of suggestions. The brief flash of each typed character is Android's
  "Show passwords" setting, not something the app controls.

Navigation:

- Bottom tabs should be stable and predictable.
- Keep full tab names visible. Tab labels alone may fit down to 85% within the
  existing 150% scale cap to avoid ellipsis in the five-tab bar. Body text and
  headings remain freely scalable; preserve full accessible names and targets.
- Active tab uses green sparingly.
- The Add action can be visually prominent, but not playful.
- Avoid hidden critical navigation.

Screen headers:

- Tab screens use `ScreenHeader` with the same title size and position on every
  tab. Header icons (masking, refresh) are plain; only the main action may sit in
  a round neutral container, and Back is a rounded square.
- Pushed screens use the back header and the same plain icons.

Lists and rows:

- A row leads with identity and one primary value (principle 1). Supporting
  figures sit on one line; label them once (a header line or the first row) when
  every row repeats the same labels.
- Minimal mode's rows are the reference for how far a row can be reduced.
- A scaled bar keeps its real scale and its numeric label.

Sheets and menus:

- Bottom sheets (#784) hold one task or one set of choices. Keep them short:
  header with Close (and Clear when there is something to reset), then content.
  If a sheet needs to scroll on a normal phone, split it.
- A choice that changes what a list shows, used often, can be a small dropdown
  menu anchored to its chip, as the Holdings type menu is (#860).

Choice controls:

- Two or three mutually exclusive options that fit on one line: segmented
  control. More options, or long labels: a radio list. A preference with many
  options that is rarely changed: one row that opens a sheet.
- Filters that combine are chips; a second tap clears a chip.

Charts:

- One range selector component for every chart: a segmented row of short
  ranges. A screen with several charts shares one range unless an issue says
  otherwise.
- Axis labels use the caption role and scale with font size.
- Legends use the same line or dot as the series they name.

Badges:

- Status and provenance (stale, manual, saved price) use a filled neutral pill
  with caption text. Do not outline badges; warning colour is for the text or
  icon only, and only when action is needed.

Icons and chevrons:

- Use the icon set for chevrons, arrows and disclosure marks, at a readable size
  with a 48dp target. Do not draw them with text glyphs such as `›` or `˅`.

Insight Cards:

- Behaviour insights should be non-judgmental and reflective.
- Use neutral language: "You tend to...", "This may indicate...", "Consider reviewing..."
- Never shame the user for losses, selling, conviction changes, or inactivity.
- Prefer one useful insight over multiple weak cards.

Financial States:

- Gains can use `Positive`; losses can use `Negative`.
- Losses should not dominate the screen.
- Quote failures should explain fallback state calmly.
- Stale quotes should be visible but not urgent unless blocking.

## 5. Layout Principles

CogVest layouts should be readable at a glance and calm under repeated use.

Rules:

- Follow the screen model: answer first, evidence second, action last.
- Lead with the most important portfolio state.
- Place actions near the context they affect.
- Keep every interactive control at least 48 x 48 dp, including text-only and
  compact icon actions; enlarge the target rather than the icon when needed.
- Keep screens vertically scannable.
- Group related metrics with spacing and open sections; use a contained card
  only when the group is a decision or distinct task (§4).
- Prefer fewer, clearer sections over many small widgets.
- Use whitespace as a privacy and calmness tool.
- Avoid noisy dashboards.
- Avoid a trading-app layout with flashing prices, market tickers, or dense watchlists.
- Keep analysis screens separate from data-capture screens unless the capture
  action is a compact CTA into a dedicated flow.

Spacing:

- Use generous padding around cards.
- Keep section gaps consistent.
- Do not squeeze numeric tables to imitate Excel.
- If data becomes dense, use progressive disclosure rather than shrinking type.

Dashboard:

- Portfolio value is primary.
- Allocation is secondary.
- Quote freshness is informational.
- Behaviour/conviction state is reflective, not urgent.

Holdings:

- Prioritize current value, invested value, P&L, and allocation.
- Keep quantity and average cost readable.
- Use metadata such as sector and instrument type as supporting context.

Information architecture:

- Each tab answers one question: Dashboard (where do I stand), Holdings (what
  do I own), Progress (how has it changed), Cash (what can I deploy), Settings
  (how does the app behave).
- Tools reach users from the screen they affect (principle 8): target
  allocation from Dashboard allocation, SIPs and imports from Holdings, futures
  from Holdings. Settings keeps preferences, privacy, backup and app
  information, plus at most a secondary link to a tool.
- An action appears in one primary place. A second entry point is a plain link,
  not a duplicate control.

Forms:

- Use stepwise grouping: asset, trade details, conviction, review.
- Avoid long unbroken forms.
- Keep review before save for financial entries.

## 6. Depth & Elevation

Depth should be quiet and structural.

Rules:

- Use the graphite (dark) or soft light background with surface shifts before
  shadows. Light is a first-class theme: every surface, chart and badge must read
  correctly in both.
- Avoid solid card borders. Use `Separator` hairlines only for internal dividers or rare edge clarity.
- Shadows should be rare and subtle.
- Do not use coloured shadows.
- Elevation should imply interaction or grouping, not decoration.
- The background should stay visually stable across screens.

Recommended hierarchy:

- Background: root app canvas.
- Surface: default card.
- Elevated Surface: inputs and selected controls, not repetitive nested cards.
- Separator: subtle internal grouping and scannability.
- Green accent: selected/action state only.

## 7. Motion Rules

Motion should reduce cognitive load, not add energy.

Rules:

- Use motion sparingly.
- Motion should confirm transitions, selection, save success, or refresh state.
- Prefer short, soft easing.
- Avoid bouncy, playful, or gamified motion.
- Avoid market-style flashing updates.
- Do not animate financial values in a way that creates trading urgency.
- Respect platform accessibility settings for reduced motion.
- Springs are for pressed and selected states only (#785). A pressed button
  eases to 97% scale and back on a spring with overshoot clamped, so it never
  bounces. Reduced motion keeps the 98% pressed opacity and drops the scale.
- Animate opacity and transforms as styles. Do not put a Reanimated layout
  animation (`entering`) on a view whose position can change after mount,
  such as a safe area child; Reanimated can drop the move (#792).
- While prices refresh, the refresh button shows the expressive loading
  indicator in place of its icon: a small neutral shape that turns and
  softens between a rounded square and a circle, 1.4 s per loop. It holds
  still under reduced motion, and the button's busy label speaks for it.

Good motion:

- Subtle screen entry.
- Button press feedback.
- Smooth card reveal after data loads.
- Pull-to-refresh progress.
- Mask/unmask transition that preserves privacy.

Bad motion:

- Flashing P&L.
- Confetti after trades.
- Aggressive chart movement.
- Animated price tickers.

## 8. Do's and Don'ts

Do:

- Make financial values readable, maskable, and INR-first.
- Use green as a disciplined accent.
- Use spacious cards and clear hierarchy.
- Keep copy calm and non-judgmental.
- Show stale/fallback data clearly.
- Respect Android navigation and touch expectations.
- Prefer durable portfolio language over trading language.
- Make empty states useful and direct.

Don't:

- Do not make the app look like a trading app or crypto exchange.
- Do not use flashy gradients, neon accents, or dense market widgets.
- Do not overuse green.
- Do not use red/green everywhere.
- Do not shame the user with behavioural insights.
- Do not hide important calculations behind vague labels.
- Do not use tiny table text to copy Excel density.
- Do not add social, gamified, leaderboard, streak, or notification-driven UI.
- Do not introduce generic Material screens without CogVest-specific hierarchy.

## 9. Accessibility

Accessibility is part of the design system, not a final pass.

Rules:

- Maintain sufficient contrast for text and financial values.
- Touch targets should be at least Android-recommended minimum size.
- All interactive controls need clear labels.
- Value masking must be reliable and visible.
- Do not rely on colour alone for P&L state.
- Pair positive/negative colour with signs, labels, or text.
- Error messages should explain the fix.
- Forms should be usable with the Android keyboard visible.
- Support reduced motion.
- Avoid tiny captions for critical financial information.

Financial accessibility:

- Currency, quantity, average cost, and current value should be distinguishable.
- Percentages should include `%`.
- INR values should use `₹`.
- Masked values should not leak precision or magnitude through layout where avoidable.

## 10. Android-Specific Rules

CogVest is Android-first.

Rules:

- Use Android-native navigation expectations.
- Bottom tabs should be reachable and stable.
- Preserve safe areas and system UI readability.
- Avoid iOS-only visual assumptions.
- Test important screens on a physical Android phone and on the emulator. Record
  the device, Android version, theme, display mode and font scale with the
  evidence.
- Review design changes in dark, light, Standard, Minimal and large font
  (principle 7), using synthetic data only.
- Ensure keyboard behavior does not hide primary form actions.
- Use `testID`s for stable Maestro E2E flows.
- Keep installing a freshly built local APK part of release verification.

Material 3 usage:

- Use Material 3 principles for usability, spacing, states, and interaction.
- Do not blindly copy default Material component appearances.
- CogVest surfaces should feel quieter and more premium than stock templates.
