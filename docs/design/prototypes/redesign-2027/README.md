# Redesign 2027 prototype

HTML prototypes of the redesign. **Reference only.** The shipped app is React Native (`apps/mobile`); approved screens are rebuilt in `.tsx` with `packages/ui`.

## Rules

- Nothing here is imported by `apps/mobile` or `packages/*`, and nothing is shown in a WebView.
- Mock data only (`mock-data.json`). No real user data, no Supabase calls, no keys of any kind.
- Colors, spacing and type come from `design/tokens.json`. Do not invent values.
- Every screen shows loading, empty, error and offline states, not just the happy path.
- Every screen has a contract in `contracts/` before it is built.

## Layout

```text
index.html          screen index
screens/            one HTML file per screen (home.html, groups.html, ...)
mock-data.json      the shape of the data the screens read
contracts/          one contract per screen; start from screen-template.md
```

Workflow: see [`../../handoff.md`](../../handoff.md).
