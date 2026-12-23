# DiviTap Design System

## Principles
- **Tone:** Calm, trustworthy, friendly money app — clean light and dark surfaces, tabular amounts, minimal borders and subtle elevation, 16px rounded corners.
- **Capture-first Home:** Item box sits on top so unconfirmed payment captures are one tap away (`Personal`, `Split`, `Ignore`), followed by a balance summary and a prominent Add Expense action.
- **Accessibility:**
  - Minimum **48dp** touch targets on buttons, chips, inputs, list items, and toggles.
  - **WCAG AA** contrast (`>= 4.5:1`) for every text/fill pair in `packages/ui/src/__tests__/wcag.test.ts`, in light and dark.
  - Never rely on color alone: always include `"owes you"` / `"you owe"` or explicit `+` / `−` signs with tabular numbers (`tabular-nums`).
  - Respects OS font scaling and reduced-motion preferences (`AccessibilityInfo.isReduceMotionEnabled`).
- **Token-only Styling:** `design/tokens.json` is the single source of truth. Run `npm run design:build` to generate `packages/ui/src/theme/tokens.ts`. Hardcoded hex colors and magic numeric `fontSize` values in `apps/mobile` screens are blocked by automated tests.

## Direction
- **Product:** a free expense-sharing app that catches a payment the moment it happens and helps you split it.
- **Character:** calm, exact, polished. One aqua light source over deep water in the dark theme, over morning haze in the light theme.
- **Moment:** the balance on Home. It is the only fully saturated surface on the screen; everything else stays quiet.

## Palette and roles
`design/tokens.json` holds the values. Both themes use the same names.
- **Aqua** (`primary` for text and icons, `primaryFill` for solid fills with `onPrimary` text): the only brand colour. Never put `onPrimary` text on `primary`; it is unreadable in the light theme.
- **Surfaces, dark:** `background`, `surface`, `surfaceMuted`, `surfaceHigh` are one blue-tinted ramp, each step lighter, so cards sit above the backdrop instead of cutting holes in it.
- **Outlines:** `border` is a decorative hairline. `outline` is for controls whose edge must be seen (at least 3:1).
- **Green / red / amber:** owed to you or earned / owed by you or an error / needs attention. Always with a sign or words, never colour alone.
- **Backdrop:** `backdropStart` to `backdropEnd` with two glows, `glowA` and `glowB`, at `effects.glowOpacity`. Tests cover the worst overlap.

## Components
- **Bottom bar:** floating pill over the content, which scrolls beneath it. `GlassSurface` with a sliding `primaryFill` pill behind the active tab.
- **Glass:** blurred content, a `glassTint` layer at `effects.glassTintOpacity` and a `glassEdge` hairline. **Fallback:** `glassFallback`, fully opaque, with an `outline` edge. The fallback is used on Android before 12, in battery saver, and when the system asks for less transparency.
- **Live background:** two glows drifting slowly at `motion.backdropFps`. It stands still with reduced motion, in battery saver and in the background.
- **Buttons:** pill, at least 48 high. Primary is solid aqua with one lit top edge; secondary is tinted; ghost is outlined. Pressing scales to 0.97.
- **Header action (`PillAction`):** the one style for `+ New` and `+ Add Friend`.
- **Chips:** selected is `primaryFill` with `onPrimary`; unselected is a quiet surface with an `outline` edge.
- **Motion:** `motion.fast` for presses, `base` for changes in place, `slow` for entrances. Reduced motion removes movement, never content.
- **Radii:** controls and cards 16, sheets 24, hero 28, pills full.

## Screen List (Page-by-Page Redesign Order)
1. **Group 1 — Onboarding Guide, Welcome & Auth**: First-launch 4-slide guide (auto-capture, 1-tap split, connected loop, private by design), Welcome (`Create account`, `Sign in`, `Continue without an account`), Create account (name, email, password show/hide & rules, consent checkbox with privacy/terms modal), Sign in, Forgot password, optional post-sign-in automatic capture prompt.
2. **Group 2 — Home**: Balance hero card, Item box swipe/quick actions, Add Expense button, recent shared activity.
3. **Group 3 — Add Expense / Split Flow & Item Box Detail**: Amount-first entry, payer(s), split mode, receipt photo, Item box detail.
4. **Group 4 — Groups**: Group list with avatar stacks and balance chips, friend-picker member creation, group detail.
5. **Group 5 — Friends**: Friend list, add friend or placeholder (ID/QR entry points), friend detail history.
6. **Group 6 — Personal**: Month switcher, budget progress, entries first, add-expense bottom sheet, category bars, insights link.
7. **Group 7 — Settings & Account**: Profile photo, language, theme, capture settings, privacy/data, debug-only Developer section (`Design Playground`, replay guide, sample data toggle).
8. **Group 8 — My ID / QR / Share**: Visual profile sharing card and QR display.

## How to Change the Design
1. Edit **`design/tokens.json`** (colors for `light`/`dark`, typography scale, `8 px` spacing grid, radius, elevation).
2. Run **`npm run design:build`** to regenerate `packages/ui/src/theme/tokens.ts`.
3. Open **Design Playground** in a debug build (`__DEV__ || isDebugBuild`) to inspect every token and reusable component in Light and Dark modes.
4. Run `npm run lint`, `npm run typecheck`, and `npm run test` before committing.
