# Local Setup

This guide matches the CI environment: Node.js 22, JDK 17, and PostgreSQL 17 through local Supabase.

## Prerequisites

| Tool | Version | Notes |
|---|---|---|
| Node.js | 22 or newer | CI uses 22 |
| npm | 10 or newer | Comes with Node |
| JDK | 17 | Required by the Android Gradle build |
| Android Studio | Current | Android SDK, platform tools, and an emulator |
| Docker Desktop | Current | Runs local Supabase |
| Supabase CLI | Installed by `npm ci` | Local development dependency |

On Windows, PowerShell 7 is recommended. The repository path can contain spaces; quote it in commands.

## 1. Clone the repository

```bash
git clone https://github.com/darknp611-ctrl/divitap.git
cd divitap
```

## 2. Install dependencies

```bash
npm ci
```

Use `npm ci` for a clean, lockfile-exact install. Use `npm install` only when you intentionally change dependencies.

## 3. Create the local environment file

```powershell
Copy-Item .env.example apps/mobile/.env.local
```

On macOS or Linux:

```bash
cp .env.example apps/mobile/.env.local
```

Fill in the local values:

```dotenv
EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
EXPO_PUBLIC_SUPABASE_ANON_KEY=<local anon key>
DIVITAP_ENV=development
```

Get the local anon key with `npx supabase status` after Supabase starts. Expo reads env files from `apps/mobile/`, so a `.env.local` at the repository root is ignored. Never commit `.env.local` or a service-role key.

## 4. Start local Supabase

```bash
npx supabase start
```

This needs Docker Desktop running. It applies the migrations in `supabase/migrations/`.

## 5. Generate design tokens

```bash
npm run design:build
```

This regenerates `packages/ui/src/theme/tokens.ts` from `design/tokens.json`. Do not edit the generated file by hand.

## 6. Verify the toolchain

```bash
npm run lint
npm run typecheck
npm test
npm run test:db
```

`npm run test:db` applies the migrations and runs the database tests against the local Supabase Postgres container. If it cannot find the container, start Supabase first.

## 7. Run the mobile app

```bash
cd apps/mobile
npm start
```

Or build and install on a running Android emulator:

```bash
npm run android
```

The app uses Expo prebuild. The generated `apps/mobile/android/` project is disposable; native customizations belong in `apps/mobile/modules/divitap-capture` and `apps/mobile/plugins/`.

## 8. Run the Android end-to-end flows

See [`../../.maestro/README.md`](../../.maestro/README.md). The short version:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/e2e.ps1
```

The default emulator is `divitap_test`. Start it manually if needed:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start-emulator.ps1
```

## Troubleshooting

### The Android build fails on Windows with a long path

The project sets `CMAKE_OBJECT_PATH_MAX=240` and a short build staging directory to avoid the Windows `MAX_PATH` limit. Keep the repository path short if you can, and do not remove those settings.

### The emulator will not boot

Check free RAM. The project notes a boot timeout under very low memory. Close Android Studio, Docker, and browsers, then retry. `scripts/start-emulator.ps1` waits up to 180 seconds by default.

### `test:db` cannot find the database container

Docker Desktop is not running, or Supabase is not started. Run:

```bash
npx supabase start
npx supabase status
```

### Expo prebuild overwrote native files

Do not edit the generated `android/` folder directly. Put custom native code in `apps/mobile/modules/divitap-capture` or a config plugin in `apps/mobile/plugins/`, then run:

```bash
cd apps/mobile
npx expo prebuild --platform android --clean
```

### I need to reset the local database

```bash
npx supabase db reset
```

Then run `npm run test:db` again if you are verifying migrations.

## Next steps

- [`../architecture/README.md`](../architecture/README.md)
- [`../../CONTRIBUTING.md`](../../CONTRIBUTING.md)
- [`../engineering/testing.md`](../engineering/testing.md)
