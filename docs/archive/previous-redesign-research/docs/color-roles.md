# Design: roles for the three new brand colors

Status: reviewed (3 reviewers, findings resolved below). Needs the project owner's approval before implementation.

## Context
Juvaru is a local-first expense-sharing app (React Native). All colors come from `design/tokens.json`,
which `npm run design:build` copies into `packages/ui/src/theme/tokens.ts`. Screens may not use raw hex
(`tokens.test.ts` enforces it). `packages/ui/src/__tests__/wcag.test.ts` asserts listed text/background
pairs reach 4.5:1.

Today: one action color (ink blue `primary`), neutral paper and slate, muted semantic green/red/amber.
One foreground token, `onPrimary`, sits on every filled color.

New colors from the owner: Spring green #2DFA7C, Amaranth #DD214A, Electric aqua #7DF9FF.

## Decision
Each new color carries exactly one meaning. Ink blue stays the only action and brand color (logo, app
icon, primary buttons). Chrome (backgrounds, borders, cards, nav) stays neutral.

| Color | Meaning | Where it appears today |
|---|---|---|
| Spring green | Owed to you, settled, success | balance chips and amounts (dark mode text), positive fills |
| Amaranth | You owe, errors, destructive | destructive button, negative fills |
| Electric aqua | Automatic capture | Home capture status pill; tab badge. Future: Pending Inbox highlight |

Bright-fill rule: Spring green and aqua are too light to read on paper (1.39 and 1.25 on white). In
light mode they appear only as small fills that carry dark ink (a badge with a number). Anything that
must be seen on its own in light mode, such as a status dot, uses the dark text tint (`positive`,
`accent`). Bright fills are never page, card or snackbar backgrounds.

### Token values (old → new; contrast in brackets)
Light:
- `positive` #17703F unchanged [6.13 surface, 5.32 positiveSoft]
- `positiveFill` #1E7A4C → #2DFA7C
- `negative` #B3261E → #C81E4B [5.61 surface, 5.18 background, 4.85 negativeSoft]
- `negativeFill` #C23B2E → #DD214A
- `accent` #243FB0 → #006B78 [6.22 surface, 5.73 accentSoft]
- `accentFill` #2A47C7 → #7DF9FF
- `accentSoft` #E9EDFB → #E3FAFC
- new `onBright` #0A1915 (ink on green or aqua fills) [12.97 on positiveFill, 14.51 on accentFill]
- new `onNegative` #FFFFFF [4.78 on negativeFill]

Dark:
- `positive`, `positiveFill` #6FD39A → #2DFA7C [12.76 surface]
- `negative` #F28B90 → #FF7A96 [7.17 surface, 6.86 negativeSoft]
- `negativeFill` #F28B90 → #DD214A
- `accent`, `accentFill` #9DB1FF → #7DF9FF [14.27 surface]
- `accentSoft` #1A2447 → #0F2A2D [12.14]
- new `onBright` #0A1915, new `onNegative` #FFFFFF

`onPrimary` stays for `primaryFill`, `secondaryFill` and `warningFill`.

Rejected during review:
- Light `positive` #12803F: fails on `positiveSoft` (4.35).
- Separate `onPositive` and `onAccent` tokens: identical values, merged into `onBright`.
- Aqua logo dot: the in-app `Logo` and the app icon share one mark; the dot stays blue so the two match
  and no icons need regenerating.

### Code changes
- `design/tokens.json` values above; `npm run design:build`.
- `Button` destructive: text `onNegative`.
- `BottomTabs` badge on `accentFill`: text `onBright`.
- `Snackbar` `success` / `error`: move from full `*Fill` background to `*Soft` background with
  `positive` / `negative` text (same pattern as `Chip` and `Banner`), so no large bright bars.
- Home capture status pill (`HomeScreen.tsx`, currently `positive`/`positiveSoft`): `accent`/`accentSoft`,
  so green no longer also means "capture on".
- `Avatar`: drop the `accent` and `positive` color slots (5 → 3 slots), so avatars never read as a
  money direction or as capture. Existing people may get a different avatar color once.
- `DesignPlayground`: the accent Chip labelled "Highlight" becomes "Captured".
- `docs/DESIGN.md`: update the color section (accent no longer mirrors blue; per-fill "on" tokens).
- No change: `Chip`, `BalanceChip`, `Banner` (soft background + text token; all pairs pass), `Logo`,
  app icon, `app.json`.

## Tests that prove it
`wcag.test.ts` gains, in both light and dark:
- `onBright` on `positiveFill` and on `accentFill`; `onNegative` on `negativeFill`;
  `onPrimary` on `primaryFill`, `secondaryFill`, `warningFill`
- `positive` on `positiveSoft`, `negative` on `negativeSoft`, `accent` on `accentSoft`, `accent` on surface
- existing light `onPrimary on positiveFill/negativeFill/accentFill` pairs are replaced by the above.

Manual check (not automated): screenshots of Home, Add Expense, Settle Up and the onboarding guide in
both themes, before and after, saved in `docs/screenshots/`.

## Out of scope
- Making aqua the action color (then `primary*`, icons and `app.json` change too).
- Building the Pending Inbox highlight.

## Risks
- Green and red alone don't tell colorblind users the direction. Balances already carry a sign and the
  words "you owe" / "owes you"; those stay.
- The bright-fill rule is enforced by review, not by a test.
