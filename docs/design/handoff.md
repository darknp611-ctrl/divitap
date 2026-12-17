# Design handoff

How a redesigned screen gets from a prototype to the app. The app never talks to a design file; it talks to the data layer.

## What the designer delivers, per screen

| Item | Where |
|---|---|
| HTML prototype | `prototypes/<name>/screens/<screen>.html` |
| Mock data shape | `prototypes/<name>/mock-data.json` |
| Screen contract (Reads / Actions / States / Permissions / Offline) | `prototypes/<name>/contracts/<screen>.md` |
| Token changes, if any | `design/tokens.json` (then `npm run design:build`) |

Start from [`prototypes/redesign-2027/`](prototypes/redesign-2027/README.md) and [`contracts/screen-template.md`](prototypes/redesign-2027/contracts/screen-template.md).

## Who does what

| Designer | Backend | Mobile |
|---|---|---|
| HTML prototype, tokens, mock data, contract | tables/views/RPCs, RLS, SQL tests, migration in `supabase/` | screen in `.tsx` using `packages/ui`, data-layer call, loading/empty/error states |

## Production data path

```text
Screen (.tsx)  ->  apps/mobile/src/data/  (SQLite, outbox, repositories)  ->  supabase/  (Postgres, Auth, RLS, RPC)
```

There is no HTML -> backend path. A live prototype may use a separate Supabase test project with test users and the anon key only. A service-role key never goes in HTML, JavaScript or a prototype.

## Rules

- Prototype HTML is not imported by `apps/mobile` and is not embedded in a WebView.
- No Java or native code in design folders. Native code goes in `apps/mobile/modules/<feature>/` with a typed TS bridge.
- If the HTML is meant to become a web product, that is a new client in `apps/web/`, not a mobile redesign. Decide that first.
