# Design

This folder explains the visual system. The source of truth for values is `design/tokens.json`, not a screenshot.

## Token pipeline

```text
design/tokens.json
        │
        │  npm run design:build
        ▼
packages/ui/src/theme/tokens.ts   (generated — do not edit)
        │
        ▼
packages/ui components + apps/mobile screens
```

Rules:

- Edit `design/tokens.json`, then run `npm run design:build`.
- Never hardcode colors, font sizes, or spacing in screens. ESLint catches the main cases.
- Use a shared component from `packages/ui` before creating a screen-local one.
- Keep light and dark values in the token file, even when a screen only supports one mode.

## What lives where

| Path | Contents |
|---|---|
| `design/tokens.json` | Colors, spacing, radii, typography, shadows |
| `design/brand/` | Logo source and preview |
| `design/store/` | Play Store icon and feature graphic |
| `design/generate-brand-assets.py` | Brand/store asset generator |
| `packages/ui/src/components/` | Shared React Native components |
| `packages/ui/src/theme/` | Generated tokens and `ThemeProvider` |
| `docs/design/design-system.md` | Written design system rules |
| `docs/design/wireframes.html` | Phase 2 interactive wireframe preview |

## Documents

- [`design-system.md`](design-system.md) — typography, color roles, spacing, components.
- [`wireframes.html`](wireframes.html) — browser preview of the main screens.
- [`handoff.md`](handoff.md) — how prototypes and screen contracts reach the app.
- [`prototypes/redesign-2027/`](prototypes/redesign-2027/README.md) — HTML prototype home (mock data only).
- [`../../packages/ui/README.md`](../../packages/ui/README.md) — component usage.
- [`../../CONTRIBUTING.md`](../../CONTRIBUTING.md) — styling rules for pull requests.

## Changing a token

1. Edit `design/tokens.json`.
2. Run `npm run design:build`.
3. Check the generated diff in `packages/ui/src/theme/tokens.ts`.
4. Run `npm test` (the token sync test fails if the generated file is stale).
5. Review every affected screen on a device or emulator.

## Brand assets

The logo is original DiviTap artwork. Do not replace it with third-party or Splitwise-derived art. The brand and store assets are in `design/brand/` and `design/store/`.
