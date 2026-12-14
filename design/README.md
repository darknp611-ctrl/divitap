# Design Assets

Source material for the DiviTap visual identity and store listing.

## Token pipeline

```text
design/tokens.json
        │  npm run design:build
        ▼
packages/ui/src/theme/tokens.ts   (generated)
```

Edit the JSON, regenerate, and commit both. Never edit the generated TypeScript by hand.

## Contents

| Path | Contents |
|---|---|
| `tokens.json` | Colors, spacing, radii, typography, shadows |
| `brand/` | Logo source and preview |
| `store/` | Play Store icon and feature graphic |
| `generate-brand-assets.py` | Generates brand/store assets from the source art |

## Brand

The logo is original DiviTap artwork: a white tap-and-split "D" mark on the brand aqua tile. Do not replace it with third-party or Splitwise-derived artwork.

Run the asset generator from the repository root:

```bash
python3 design/generate-brand-assets.py
```

## Store assets

| File | Use |
|---|---|
| `store/icon-512.png` | Play Store icon |
| `store/icon-1024.png` | High-resolution icon |
| `store/feature-graphic-1024x500.png` | Play Store feature graphic |

## Rules

- Keep source files editable; export PNGs at the documented sizes.
- Do not hardcode colors in screens; use the generated tokens.
- Check a new asset in light and dark contexts.
- Record a design change in [`../docs/design/`](../docs/design/) when it changes a rule, not just a value.

## Related documents

- [`../docs/design/README.md`](../docs/design/README.md)
- [`../packages/ui/README.md`](../packages/ui/README.md)
