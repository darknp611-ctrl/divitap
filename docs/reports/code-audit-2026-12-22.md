# DiviTap code audit, 2026-12-22

**Scope:** local branch `w-test` at `279834c`, plus the files that differ on `origin/main` (`50717d1`). Line numbers refer to `w-test` unless a finding says "main only".
**Focus order:** auth and security, race conditions, API error handling, test gaps; then logic bugs, dead code and maintainability.
**Second pass, same day:** everything the first pass had only sampled was then read or opened: all tests, older reports, archives, translations, images, the Word file, environment files (values hidden) and the public settings of the live Supabase and GitHub projects. It added M-26 to M-29 and L-32 to L-43, and raised L-26 to M-27.
**Third pass, same day:** the findings were fixed on branch `fix/audit-2026-12-22`. Section 0 says what is fixed and what is not. The findings below are kept as first written; line numbers are from before the fixes.

Evidence labels:

- **Proven**: reproduced by running the real code, or by replaying the exact transaction steps.
- **Read**: found by reading the code path; not executed.
- **Patch checked**: the proposed logic passed a scratch test outside the project.

## 0. What was fixed

Every critical-path finding (all 13 high) is fixed in code. Migrations 14 to 17 are applied to the hosted Supabase project.

| Finding | State |
|---|---|
| H-01 to H-13 | **Fixed.** H-06 uses the newest known rate from the group's own entries; a currency with no known rate is named on screen and left out of the total |
| M-01, M-04 to M-11, M-13, M-15 to M-21, M-24 to M-26, M-29 | **Fixed** |
| M-02 | **Policy corrected, storage unchanged.** Android captures still wait in a private database without the extra encryption layer |
| M-03 | Local settings fixed. **Owner:** confirm the password minimum and secure password change in the hosted dashboard |
| M-12 | Fixed on Android. **Open on iOS:** the app, shortcut and share screen can still overwrite each other |
| M-14, M-13 on iOS, L-05, L-14 on iOS | Written, **never compiled**: needs a Mac |
| M-22 | Kotlin tests now run in CI. No macOS job yet |
| M-23 | The local database, queue, recurring rules and rejoin now have tests on a real SQLite. **Open:** the network half (`flushOutboxToSupabase`, `pullTable`), `captureRoutes.ts` and the CSV handler |
| M-27 | Values redacted and the Word file removed. **Old commits still contain them:** owner decides on history or making the repository private |
| M-28 | **Open, owner only:** GitHub settings |
| L-01 to L-03, L-05, L-07 to L-16, L-19 to L-21, L-23, L-24, L-27, L-29, L-31 to L-34, L-37 to L-39, L-41 to L-43 | **Fixed** |
| L-04 | Not a weakness (these IDs are not secrets); the misleading comment was corrected |
| L-17 | A message is shown and nothing is recreated or deleted; there is no recovery screen |
| L-18 | Policy corrected to describe the fallback name |
| L-22 | Fixed for iOS screen readers; Android can still reach content behind a sheet |
| L-06, L-25, L-28, L-35, L-36, L-40, dead code | **Open.** L-25 (untranslated labels) and L-40 (fixed sizes) are large sweeps; L-28 matters before billing is connected; L-06 before remote parser settings are used |
| L-30 | Most rows fixed. **Open:** package READMEs, `docs/architecture/sync/*` line references, repeated decision IDs, the support email |

### Checks after the fixes

| Check | Result |
|---|---|
| Lint, types, docs check | Pass |
| Unit tests | Pass: 285. The 427 counted earlier included copies in `.claude/worktrees` |
| Kotlin tests | Pass: 11, including the 24 shared notification samples |
| Database tests, local | Pass: 12 files, with the migrations applied once and twice |
| Database tests, hosted project | Pass: 12 files, rolled back; row counts unchanged |
| Maestro on the owner's Android phone | Pass: 14 flows, including a fake wallet payment through the real notification listener. Not every flow passed first time: the phone found one bug in these fixes (comments could not be saved), now fixed and tested; four flows needed a scroll or more time; one was covered by a notification |
| Export to a file | Pass on the phone: complete, valid JSON |
| `sync1_identity_link`, `sync2_invitations` | **Not run:** they create accounts, and the hosted project requires a confirmed email |
| iOS build, a real wallet payment, the changed GitHub workflows | **Not run** |

Choices made without asking, all reversible:
- The hosted database was backed up and migrated forward, not wiped. Its rows were test data, but nothing required deleting them.
- Existing balance links keep working. Only a hash of each token is stored now, so the old tokens cannot be read back from the database.
- The equal-rights rule for groups was kept.

## 1. Result

| Severity | Count |
|---|---|
| Critical | 0 |
| High | 13 (one is on `main` only) |
| Medium | 29 |
| Low | 42 |

No way for an outsider to read another user's data was found in the RLS policies, and no secret was found in tracked files, by pattern scan or by reading. Tracked files do contain personal data, and the repository is public (M-27). The serious problems are **wrong balances with foreign currencies**, **lost writes when two database transactions overlap**, and **privacy controls that do not do what the screen says**.

### Checks run

| Check | Result |
|---|---|
| `npm run typecheck` | Pass |
| `npm run test` | Pass: 81 files, 427 tests |
| Kotlin unit tests (`:divitap-capture:testDebugUnitTest`) | Pass: 9 of 9 |
| `npm run lint` | **Fails**: 19 errors, all in `.claude/worktrees/**` (M-20) |
| `npm run docs:check` | **Fails** on `w-test`: `docs/audit/README.md is missing` (it exists on `main`) |
| `npm run test:db` | **Not run**: Docker was not running and `psql` is not installed |
| Maestro, Android instrumentation, iOS build | **Not run** |
| Real `.env` files, values hidden | Pass: ignored by git; only a project URL and a public client key; no service-role key |
| Live Supabase sign-in settings (public endpoint) | Email confirmation is **on**, sign-up is open, email is the only provider |
| GitHub settings (read only) | **Public**; `main` unprotected; secret scanning and private vulnerability reporting off (M-28) |
| `package-lock.json` | Pass: all 724 downloads come from the npm registry and have checksums |
| Images | All 77 viewed at reduced size: sample data only, no embedded metadata. Store artwork has the old brand (M-29) |

## 2. High

### H-01 Revoking a balance link does not revoke it on the server
- **Where:** `apps/mobile/App.tsx:990-1009`; `apps/mobile/src/data/local/links.ts:64-70`; `apps/mobile/src/data/supabaseClient.ts:291-312`
- **Evidence:** Read. Publishing inserts into `balance_share_links`; revoking only updates `local_balance_links`.
- **Impact:** The app says "Revoked", but anyone holding the token can still read names and amounts until the link expires.

```diff
--- a/apps/mobile/src/data/supabaseClient.ts
+++ b/apps/mobile/src/data/supabaseClient.ts
@@ after publishRemoteBalanceLink
+/** Throws when the server did not confirm, so the screen never claims a live link is revoked. */
+export async function revokeRemoteBalanceLink(id: string): Promise<void> {
+  const sb = getSupabaseClient();
+  if (!sb) throw new Error('Supabase client unavailable');
+  const { error } = await sb
+    .schema('divitap').from('balance_share_links')
+    .update({ revoked_at: new Date().toISOString() })
+    .eq('id', id);
+  if (error) throw error;
+}
--- a/apps/mobile/App.tsx
+++ b/apps/mobile/App.tsx
@@ onRevokeBalanceLink
+              if (data.authEmail) await revokeRemoteBalanceLink(id);
               await revokeLocalBalanceLink(id);
```

A signed-out user with a published link must be told to sign in first. Also stop hiding the publish failure (`.catch(() => false)`): a link that was never published is shown as active.

### H-02 Two overlapping database transactions cancel each other
- **Where:** all 11 `withTransactionAsync` calls: `apps/mobile/src/data/local/captures.ts:92`, `dataExport.ts:67`, `groups.ts:26,160,193`, `identity.ts:21`, `ledger.ts:20`, `outbox.ts:96,126`, `pull.ts:28,52`
- **Evidence:** Proven with Node's SQLite, replaying the steps in `node_modules/expo-sqlite/src/SQLiteDatabase.ts:140-155`. `BEGIN` runs inside the `try`, so when a second task starts, its `BEGIN` fails and its `ROLLBACK` cancels the **first** task. Both jobs were rejected, and only the second half of the first one was saved. Not reproduced on a phone.
- **Impact:** Saving an expense while a background sync applies rows can lose the expense, or save it without its outbox row, so it never uploads.
- **Constraint:** `withExclusiveTransactionAsync` cannot be used; `outbox.ts:63-65` explains that its second connection has no encryption key. A queue is the right fix. **Patch checked.**

```diff
--- a/apps/mobile/src/data/local/schema.ts
+++ b/apps/mobile/src/data/local/schema.ts
+let txTail: Promise<unknown> = Promise.resolve();
+
+/** One connection allows one transaction at a time. Never nest this: the inner call would wait forever. */
+export function inTransaction(db: SQLite.SQLiteDatabase, task: () => Promise<void>): Promise<void> {
+  const run = txTail.then(() => db.withTransactionAsync(task));
+  txTail = run.catch(() => undefined);
+  return run;
+}
```

Replace each `db.withTransactionAsync(` with `inTransaction(db, `. A plain `runAsync` made during someone else's transaction is still rolled back with it, so multi-step writers with no transaction (`planning.ts:117-155`, `App.tsx:554-577`) should use it too.

### H-03 Switching currency after typing an amount saves a broken expense
- **Where:** `apps/mobile/src/screens/AddExpenseScreen.tsx:254-330` (the dependency list at 320-330 omits `currency` and `data.locale`) and `369-373`
- **Evidence:** Read.
- **Impact:** Type 1200 in USD, then pick JPY. The total becomes 1200 but the shares stay at 120000. The phone saves it, so local balances are wrong; the server's sum check rejects it, so it never syncs.

```diff
     adjustTexts,
     amountText,
+    currency,
+    data.locale,
     effectiveSelectedIds,
@@
-  }, [amountText, parsedRateMicros]);
+  }, [amountText, currency, data.locale, parsedRateMicros]);
```

Two guards stop this whole class of bug:

```diff
--- a/eslint.config.mjs
-    rules: { 'react-hooks/rules-of-hooks': 'error' },
+    rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'error' },
--- a/apps/mobile/src/data/local/ledger.ts
@@ start of appendLocalLedgerEntry
+  if (entry.kind === 'EXPENSE' || entry.kind === 'EDIT' || entry.kind === 'SETTLEMENT') {
+    const paid = entry.payers.reduce((a, p) => a + p.paidMinor, 0);
+    const shared = entry.splits.reduce((a, s) => a + s.shareMinor, 0);
+    if (paid !== entry.amountMinor || shared !== entry.amountMinor) throw new Error('Payers and shares must equal the total');
+  }
```

The new lint rule will probably flag other places; fix those in the same change.

### H-04 Conversion ignores that currencies have different decimals
- **Where:** `packages/core/src/money.ts:147-166`; callers `packages/core/src/ledger.ts:256`, `packages/core/src/pairwise.ts:79`, `AddExpenseScreen.tsx:372`
- **Evidence:** Proven. JPY 10,000 at 0.0067 gives **$0.67** instead of $67.00. KWD 1.000 at 3.25 gives **$32.50** instead of $3.25.
- **Impact:** Every converted balance between currencies with different decimals (JPY, KWD and similar) is wrong by 10 or 100 times.
- **Patch checked**, including that EUR to USD results do not change.

```diff
-export function convertAmountMinor(amountMinor: number, exchangeRateMicros: number): number {
+/** The rate is per major unit (1 JPY = 0.0067 USD); the codes supply the decimal shift. */
+export function convertAmountMinor(amountMinor: number, exchangeRateMicros: number, from: string, to: string): number {
@@
-  if (amountMinor === 0 || exchangeRateMicros === DEFAULT_EXCHANGE_RATE_MICROS) {
+  const shift = currencyExponent(to) - currencyExponent(from);
+  if (amountMinor === 0 || (exchangeRateMicros === DEFAULT_EXCHANGE_RATE_MICROS && shift === 0)) {
     return amountMinor;
   }
@@
-  const converted = (absAmount * rate + 500_000n) / 1_000_000n;
+  const num = absAmount * rate * 10n ** BigInt(Math.max(shift, 0));
+  const den = 1_000_000n * 10n ** BigInt(Math.max(-shift, 0));
+  const converted = (num + den / 2n) / den;
```

Pass both codes from all callers. If anyone typed an adjusted rate to work around this, their old entries will change value, so check existing data first.

### H-05 A foreign-currency expense is saved at 1:1 unless the user notices
- **Where:** `AddExpenseScreen.tsx:111-113, 361-367, 412-414`; `apps/mobile/src/data/captureRoutes.ts:63-64`; `apps/mobile/src/data/local/planning.ts:134`
- **Evidence:** Read.
- **Impact:** The rate starts at `1000000`, so EUR 50 counts as 50 in the home currency. Switching EUR to GBP keeps the EUR rate. Foreign captures routed from the native popup and foreign recurring expenses also use 1:1.

```diff
+  // A rate belongs to one currency pair: clear it when the pair changes. Saving already refuses an empty rate.
+  const rateCurrencyRef = useRef(currency);
+  useEffect(() => {
+    if (rateCurrencyRef.current === currency) return;
+    rateCurrencyRef.current = currency;
+    setExchangeRateMicrosText('');
+    setRateNote(null);
+  }, [currency]);
```

Also start the field empty when the first currency is foreign, and ask for a normal rate (`0.0067`) rather than "a positive integer exchange rate in micros". In `captureRoutes.ts`, leave a foreign capture in the inbox as "needs details" instead of acknowledging it.

### H-06 A fully settled foreign debt still shows as owed
- **Where:** `apps/mobile/src/screens/SettleUpScreen.tsx:83-99` (rate 1:1, no `baseCurrency`); `packages/core/src/ledger.ts:229-237` (no base means "convertible")
- **Evidence:** Proven. B owes A EUR 100 from an expense at rate 1.5, then pays EUR 100. The EUR view shows zero; the CAD view still shows **50.00 owed**.
- **Patch (outline, not a finished diff):** convert the *net* of each currency instead of each entry, so a debt settled in its own currency is always exactly zero.

```diff
--- a/packages/core/src/ledger.ts
 computeConvertedNetBalances:
-  convert every entry with its own rate, then add
+  1. add raw deltas per entry currency
+  2. drop people whose net in that currency is 0
+  3. convert the remainder with the newest EXPENSE rate for that currency and target
+  4. return { net, unconverted } (see H-07)
--- a/apps/mobile/src/screens/SettleUpScreen.tsx
         exchangeRateMicros: 1_000_000,
+        baseCurrency: currency,
```

"Newest rate" or "average rate" is a product decision. Add this test: *an expense plus its full settlement in the same currency gives `{}` in every target currency*.

### H-07 Entries that cannot be converted silently disappear from balances
- **Where:** `packages/core/src/ledger.ts:231-237`; shown at `HomeScreen.tsx:280-303`, `GroupsScreen.tsx:414, 1027-1031`
- **Evidence:** Proven. A EUR 200 expense with base CAD gives `{}` for a USD viewer.
- **Impact:** Members of one group can see different balances, and someone who owes money sees "settled".

```diff
-    if (rate === null || rate <= 0) return;
+    if (rate === null || rate <= 0) {
+      unconverted.add(entryCurrency);
+      return;
+    }
```

Return `unconverted` with the balances and show "Not included: EUR (no rate)" beside the total.

### H-08 A recurring expense with an uneven split comes back as equal
- **Where:** `apps/mobile/src/data/local/planning.ts:136-141`; rule creation at `AddExpenseScreen.tsx:424-440`; `packages/core/src/recurring.ts:64-110`
- **Evidence:** Read. The rule stores `splitType` but not the shares, and generation hard-codes `splitType: 'equal'`.
- **Impact:** Rent split 70/30 is charged 50/50 from the second month, with no warning.

```diff
--- a/apps/mobile/src/data/local/planning.ts
-      splitType: 'equal',
+      splitType: due.splitType,
@@
-      splits: splitEqual(
-        due.amountMinor,
-        due.participantIds.map((id) => resolveParticipant(id, alias))
-      ),
+      // The amount never changes, so the saved shares are still exact.
+      splits: due.shares.map((s) => ({ ...s, participantId: resolveParticipant(s.participantId, alias) })),
```

Add `shares: SplitShare[]` to `RecurringRule` and a `shares_json` column through `safeAlters`; old rules fall back to `splitEqual`. Until then, hide the recurring options when the split is not equal.

### H-09 CSV import mislabels foreign amounts and can import twice
- **Where:** `apps/mobile/App.tsx:667-694`
- **Evidence:** Read.
- **Impact:** `baseCurrency: 'USD'` with a 1:1 rate makes EUR 100 count as USD 100. The key uses the row number, so re-exporting with one new row on top imports everything twice. An unreadable date becomes today.

```diff
+    const warnings = [...parsed.warnings];
+    const seen = new Map<string, number>();
     for (const exp of parsed.expenses) {
-      const createdAtMs = Date.parse(exp.dateIso) || Date.now();
+      const createdAtMs = Date.parse(exp.dateIso);
+      if (Number.isNaN(createdAtMs)) { warnings.push(`Row ${exp.rowNumber}: unreadable date, skipped`); continue; }
+      const base = `${groupId}-${exp.dateIso}-${exp.description}-${exp.amountMinor}-${exp.currency}`;
+      const nth = (seen.get(base) ?? 0) + 1; // keeps two identical coffees on one day
+      seen.set(base, nth);
@@
-        idempotencyKey: `csv-import-${groupId}-${exp.rowNumber}-${exp.description}-${exp.amountMinor}`,
+        idempotencyKey: `csv-import-${base}-${nth}`,
@@
-        baseCurrency: 'USD',
+        baseCurrency: exp.currency,
@@
-    return { imported, warnings: [...parsed.warnings] };
+    return { imported, warnings };
```

Ship this with H-07, because honest base currencies make unconvertible entries more common. The key change means a file imported before the fix would import again once, so warn when the group already has `csv-import-` rows.

### H-10 After joining a second group, its older history may never download
- **Where:** `apps/mobile/src/data/supabaseClient.ts:401-423`; `apps/mobile/src/components/GroupInvites.tsx:173-187`; `apps/mobile/src/data/local/pull.ts:31, 92-103`
- **Evidence:** Read. Cursors are per table, not per group. Rows older than the cursor are not requested again, and joining changes only the member row.
- **Impact:** The new member sees an incomplete group and wrong balances. Someone who rejoins keeps the group archived locally.

```diff
--- a/apps/mobile/src/data/supabaseClient.ts
+/** Joining makes old rows readable for the first time, so the next pull must start from the beginning. */
+export async function resetPullCursors(): Promise<void> {
+  for (const key of ['pull_cursor_groups', 'pull_cursor_group_members', 'pull_cursor_ledger_entries_v2']) {
+    await setAppSetting(key, null);
+  }
+}
```

Call it after a successful join, then request a sync. Applying rows twice is already safe. Reset only when no pull is running, or that pull writes the old cursor back. For rejoining, also clear the local archive mark for groups the server returns.

### H-11 A removed member can let themselves back in
- **Where:** `supabase/migrations/20261217000012_integrity_and_equal_rights.sql:523-559, 683-705`
- **Evidence:** Read; **needs a database test**. Neither function checks that the inviter is still a member, and removal does not delete their invitations.
- **Impact:** A member creates a link, is removed, accepts their own link (valid 14 days) and can read the group again.
- **Patch (not run; no database was available):** a new migration.

```sql
CREATE OR REPLACE FUNCTION divitap.drop_invites_of_departed_member()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path = divitap, public, pg_temp AS $$
BEGIN
  DELETE FROM divitap.group_invites WHERE group_id = NEW.group_id AND invited_by = NEW.user_id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION divitap.drop_invites_of_departed_member() FROM PUBLIC;

DROP TRIGGER IF EXISTS trg_drop_invites_on_leave ON divitap.group_members;
CREATE TRIGGER trg_drop_invites_on_leave
AFTER UPDATE OF left_at ON divitap.group_members
FOR EACH ROW WHEN (OLD.left_at IS NULL AND NEW.left_at IS NOT NULL AND NEW.user_id IS NOT NULL)
EXECUTE FUNCTION divitap.drop_invites_of_departed_member();

-- Invitations left behind by people who are already gone.
DELETE FROM divitap.group_invites i
WHERE NOT divitap.is_group_member(i.group_id, i.invited_by);
```

Test: Ben creates a link, is removed, and `accept_group_invite` must fail for Ben.

### H-12 "Export All Data" shows 500 characters and exports nothing
- **Where:** `apps/mobile/src/components/settings/PrivacySection.tsx:43-46, 90-93`; `apps/mobile/src/screens/InsightsScreen.tsx:110-127`
- **Evidence:** Read.
- **Impact:** `docs/legal/privacy-policy.md` section 6 promises an export of all local data. The employer CSV shows 420 characters, and the PDF shows only its size. This makes the published policy untrue.

```diff
   const handleExport = async () => {
     const json = await onExportData();
     setExportPreview(json.slice(0, 500));
+    // shortcut: shared text has a size limit on Android; use expo-file-system + expo-sharing for real files.
+    await Share.share({ title: 'DiviTap data', message: json });
   };
```

Sharing text is a stopgap. Real files need two new native packages and a rebuild.

### H-13 (main only) Sentry would send unredacted errors, while the policy says there is no crash SDK
- **Where:** `origin/main:apps/mobile/src/sentry.ts:11-20`; `origin/main:apps/mobile/App.tsx:192-193`; `docs/legal/privacy-policy.md` section 4; `docs/operations/play-store-declarations.md:50`
- **Evidence:** Read, including the installed SDK (8.40.1), whose defaults add its own JavaScript error handler, breadcrumbs and native crash capture. Only `reportError` goes through the redactor.
- **Impact:** Once a DSN is set, uncaught errors are also sent with their original text, along with breadcrumbs. The comment in the file says the opposite. The policy draft promises an opt-in screen, but there is none. **Nothing is sent while no DSN is set.**
- The redactor also passes the raw `stack`, which can repeat the original message, and misses short amounts such as `12.5` (`observability.ts:33-44`).

```diff
-  Sentry.init({ dsn, sendDefaultPii: false, enableAutoSessionTracking: false });
+  Sentry.init({
+    dsn,
+    sendDefaultPii: false,
+    enableAutoSessionTracking: false,
+    enableNative: false,
+    defaultIntegrations: false, // only the redacted reports below may leave the phone
+    beforeBreadcrumb: () => null,
+  });
--- a/apps/mobile/src/observability.ts
-  const report = { name: e.name, message: redact(e.message), stack: e.stack, context };
+  // Keep the frames only: the first lines of a stack can repeat the raw message.
+  const frames = e.stack?.split('\n').filter((l) => /^\s*at /.test(l)).join('\n');
+  const report = { name: e.name, message: redact(e.message), stack: frames, context };
```

Before setting a DSN, add the consent switch and update the policy and store declarations. Test what is really sent with a fake transport.

## 3. Medium

### Security, privacy and access

**M-01 Deleting the account leaves payment captures on the phone.** `App.tsx:730-736`, `CaptureStore.kt:421-425`. `clearInbox()` has no caller, and the native `clearAll()` skips debug logs and preferences. Read.

```diff
     await deleteAndAnonymizeLocalData();
+    divitapCapture.clearInbox();
```
In Kotlin `clearAll()`, also call `clearDebugLogs()` and `prefs.edit().clear().apply()`.

**M-02 Captures are stored unencrypted.** `CaptureStore.kt:13-40` (plain SQLite); `DiviTapCaptureStore.swift:54-83` (App Group preferences). Merchants, amounts and card digits are readable on a rooted phone, while the policy says the local database is encrypted. Encrypt the merchant and card columns with a Keystore or Keychain key, or state the exception in the policy.

**M-03 Two hosted sign-in settings are unverified.** Checked on the live project on 2026-12-22: email confirmation is on, which is right. The password minimum and secure password change are not visible from outside. `supabase/config.jsonc` has a password minimum of 6, `enable_confirmations = false` and `secure_password_change = false`. The app asks for 8 characters, but a direct API call needs only the server minimum. `docs/operations/auth-hardening.md` covers the first two as dashboard checks still to do; it does not mention `secure_password_change`. Locally, set the minimum to 8 and `secure_password_change` to `true`, then confirm those two in the dashboard. If secure password change is on, check that the reset flow still works.

**M-04 The release workflow signs untested code from any branch.** `.github/workflows/release.yml:20-73`. It has no lint, type check or tests and no protected environment, and it pastes `inputs.version_code` into a shell command.

```diff
   bundle:
     runs-on: ubuntu-latest
+    if: github.ref == 'refs/heads/main'
+    environment: production
@@
       - name: Install dependencies
         run: npm ci
+      - name: Checks
+        run: npm run lint && npm run typecheck && npm test
@@
-        run: sed -i "s/versionCode [0-9]*/versionCode ${{ inputs.version_code }}/" build.gradle
+        env:
+          VERSION_CODE: ${{ inputs.version_code }}
+        run: |
+          [[ "$VERSION_CODE" =~ ^[0-9]+$ ]] || exit 1
+          sed -i "s/versionCode [0-9]*/versionCode $VERSION_CODE/" build.gradle
```

**M-05 CI runs an unpinned download script.** `.github/workflows/e2e.yml:38` pipes `curl` into `bash`, and all actions are pinned by tag, not commit. Pin the Maestro version and checksum, and pin at least `reactivecircus/android-emulator-runner` to a commit SHA.

**M-06 Backup and restore can weaken the database.**
- `scripts/db-backup.ps1:21-23`: the comment says `auth.users` is saved data-only, but the command dumps the whole `auth` schema, including sessions and refresh tokens. The password is passed on the command line, and the file is not encrypted.
- `docs/operations/backup-restore.md`, drill step 3, re-runs migration 05. That file redefines `delete_and_anonymize_account` (line 32) and would replace the current version from migration 12 (line 731).

```diff
-& pg_dump --dbname=$env:DIVITAP_DB_URL --format=custom --no-owner --no-privileges --schema=divitap --schema=auth --file=$file
+# Set PGPASSWORD separately and keep it out of DIVITAP_DB_URL.
+& pg_dump --dbname=$env:DIVITAP_DB_URL --format=custom --no-owner --no-privileges --schema=divitap --schema=auth `
+  --exclude-table-data='auth.sessions' --exclude-table-data='auth.refresh_tokens' --file=$file
```
In the runbook, replace step 3 with a grants-only script. `--no-privileges` also drops every REVOKE from the later migrations, so that script must restore those too.

**M-27 Personal data is in a public repository.** Confirmed on `origin/main`. The values are deliberately not repeated here.
- Personal email address: `docs/reports/setup-log.md:19`, `docs/reports/setup-report.md:19`.
- Phone serial number: `docs/engineering/progress-log.md:90, 93, 96`, `docs/reports/setup-log.md:84`, `docs/reports/setup-report.md:28`.
- Windows user name in paths: those two setup reports and `docs/reports/e2e-setup-report.md`.
- `docs/archive/prompt-creating-file.docx`: a personal name in the file properties, an opening paragraph about copying a named competitor "as it is", and screenshots of that competitor and other apps. That conflicts with the "original design" rule, and the images are other companies' work.

**Fix:** replace the values with `[redacted]` and remove the Word file from git. Old commits keep both, so also decide whether to rewrite history or make the repository private. Rewriting history is disruptive and needs the owner's decision. Commit author details are a separate matter and were not reviewed.

**M-28 The public repository has no safety net.** Read from the GitHub API on 2026-12-22.
- `main` has no branch protection, so a direct or forced push skips CI.
- Secret scanning, push protection and Dependabot security updates are off.
- Private vulnerability reporting is off, but `SECURITY.md` tells people to use it.
- No environments exist. The `environment: production` line in M-04 only helps after the owner creates that environment with a required reviewer.

**Fix (GitHub settings, owner only):** turn on all four features, and require a pull request with passing CI on `main`.

### Sync and error handling

**M-07 Some rejected uploads retry forever.** `packages/core/src/sync.ts:84-107`. Proven: `42501` and unknown codes such as `PGRST204` are always transient. Attempts are counted but never limited; the delay is capped at 30 minutes. Making `42501` permanent, as the earlier audit suggested, would break rows waiting for their group to upload.

```diff
+/** A row the server keeps refusing needs the user, not another retry. */
+const MAX_REJECTED_ATTEMPTS = 20;
@@ classifySyncError: an answer with a code came from the server; no code means the network
-  return { status: 'TRANSIENT_ERROR', errorMessage: message };
+  return { status: 'TRANSIENT_ERROR', errorMessage: message, rejected: Boolean(code) };
@@ reconcileOutboxItem, case 'TRANSIENT_ERROR'
-        status: 'PENDING',
+        status: transportResult.rejected && item.attempts + 1 >= MAX_REJECTED_ATTEMPTS ? 'FAILED' : 'PENDING',
```
Set `rejected: true` on the `23503`/`42501` branch too. `attempts` also counts network failures, so either reset it when the network returns or keep a separate counter. Settings already offers "Try again".

**M-08 Uploads can run twice at once.** `GroupInvites.tsx:46` and `supabaseClient.ts:393` call `flushOutboxToSupabase()` outside the sync runner. The second upload of a versioned update can look like a conflict with yourself.

```diff
-export async function flushOutboxToSupabase() {
+let flushTail: Promise<unknown> = Promise.resolve();
+/** One flush at a time; a caller that just queued a row still gets a full pass of its own. */
+export function flushOutboxToSupabase() {
+  const run = flushTail.then(flushOnce);
+  flushTail = run.catch(() => undefined);
+  return run;
+}
+async function flushOnce() {
```

**M-09 Failed saves show no message.** There is `try/finally` without `catch` in `AddExpenseScreen.tsx:401-444`, `SettleUpScreen.tsx:81-104`, `ExpenseDetailScreen.tsx:63-89` and `GroupsScreen.tsx:197-281`, plus Friends and Personal; `HomeScreen.tsx:1006-1040`, `PrivacySection.tsx:48-52` and `AuthScreen.tsx:340` have no handling at all. In Add Expense, if the recurring rule fails after the expense was saved, trying again creates a **second expense**, because each attempt makes new IDs.

```diff
+  const entryIds = useRef({ id: createUuidV4(), key: createUuidV4() }); // same ids on retry
@@
-        id: createUuidV4(),
-        idempotencyKey: createUuidV4(),
+        id: entryIds.current.id,
+        idempotencyKey: entryIds.current.key,
@@
       onBack();
+    } catch (err) {
+      reportError(err, 'save-expense');
+      setErrorMsg('Could not save. Please try again.');
     } finally {
```

**M-10 The local database stays broken until restart after one bad open.** `schema.ts:225-236` keeps the rejected promise.

```diff
     })();
+    dbPromise.catch(() => { dbPromise = null; });
```
Also, `safeAlters` hides every error, not only "duplicate column".

**M-11 A capture can be marked done without its money record.** `App.tsx:554-577` saves the decision first; `captureRoutes.ts:53-80` acknowledges a route with fewer than two people without recording anything. Move `applyCaptureDecisionEverywhere` after `appendLocalPersonalEntry`, and acknowledge a route only when an entry was saved.

**M-12 The native capture store is not safe under concurrency.** `CaptureStore.kt:13` is created on every call (about 25 places), so its `@Synchronized` methods lock different objects. Routing (229-256) has no transaction. On iOS, each process reads, changes and rewrites one preferences key, so the app, intent and share extension can overwrite each other.

```diff
+  companion object {
+    @Volatile private var instance: CaptureStore? = null
+    fun get(context: Context) = instance ?: synchronized(this) {
+      instance ?: CaptureStore(context.applicationContext).also { instance = it }
+    }
+  }
```
On iOS, store one key per capture or use `NSFileCoordinator`.

### Wrong amounts and wrong data

**M-13 Receipts of 1,000 or more are misread.** `packages/core/src/iosCapture.ts:70-71`, `DiviTapReceiptParser.swift:15-18`. Proven in TypeScript: `TOTAL $1,234.56` becomes **$1.23** with 0.92 confidence, and `TOTAL 45.00` without a symbol is not found. The Swift pattern is the same but was not run. The user still confirms each capture. **Patch checked** for US, European and Swiss formats.

```diff
+// Grouped thousands first, or the regex stops at "1,23".
+const AMT = "[0-9]{1,3}(?:[ ,.'][0-9]{3})+(?:[.,][0-9]{2})?(?![0-9])|[0-9]+[.,][0-9]{2}(?![0-9])";
+const normalizeAmount = (raw: string): string => {
+  const m = /[.,]([0-9]{2})$/.exec(raw);
+  const whole = (m ? raw.slice(0, -3) : raw).replace(/[^0-9]/g, '');
+  return m ? `${whole}.${m[1]}` : whole;
+};
@@ use AMT for both number groups in RECEIPT_AMOUNT_REGEX, then:
-  const rawAmount = (m[2] ?? m[3] ?? '').replace(',', '.');
+  const rawAmount = normalizeAmount(m[2] ?? m[3] ?? '');
```
Android receipts also ignore the home currency (`NotificationParser.kt:286, 300`).

**M-14 The iOS Shortcut is wrong for JPY and KWD.** `DiviTapPaymentIntents.swift:27, 57` always multiplies by 100, so JPY 1,200 becomes 120,000. Read; Swift cannot be compiled here. Move the `normalizedCurrency` line above this one.

```diff
-    let amountMinor = Int64((amount * 100.0).rounded())
+    let exponent = Self.minorUnitExponent(normalizedCurrency) // JPY 0, KWD 3, default 2; same table as core
+    let amountMinor = Int64((amount * pow(10.0, Double(exponent))).rounded())
```
Also, in `DiviTapReceiptParser.swift:117-120`, if `handler.perform` throws, the scan may never finish. Use `do { try handler.perform([request]) } catch { completion(nil) }`, and make sure `completion` can run only once.

**M-15 Editing next month's budget changes last month's.** `PersonalSpacesScreen.tsx:373-385`, `planning.ts:37-41`. The lookup ignores the month, and the update never writes `month_key`.

```diff
           b.spaceId === activeSpace.id &&
+          b.monthKey === monthKey &&
           b.category.toUpperCase() === budgetCategory.toUpperCase()
```

**M-16 The PDF report drops items after 35 and prints a wrong total.** `packages/core/src/reports.ts:102-114`. Proven: 40 items of $10 print `TOTAL: 350.00` while the item count says 40. Compute the total over all `items` before slicing, and print "5 more items not shown" or add pages.

**M-17 Editing an expense changes things the user did not touch.** `AddExpenseScreen.tsx:189-237, 413-417`. Read.
- Several payers become one, uneven shares are not filled in, and `recurringRuleId` is dropped.
- The original rate is kept but `baseCurrency` becomes the editor's home currency.
- The payer is not reset when the group changes, so it can be someone outside the group.
- `insights.ts`, `personal.ts:89-93` and `formatting.ts:42-61` use the edit's date, so an old expense moves to this month.

```diff
-        payers: [{ participantId: payerId, paidMinor: totalMinor }],
+        payers: editTarget && editTarget.payers.length > 1 && totalMinor === editTarget.amountMinor
+          ? editTarget.payers
+          : [{ participantId: payerId, paidMinor: totalMinor }],
+        recurringRuleId: editTarget?.recurringRuleId ?? null,
-        baseCurrency: data.homeCurrency,
+        baseCurrency: editTarget && currency === editTarget.currency ? editTarget.baseCurrency : data.homeCurrency,
```

**M-18 Group and member display errors.**
- `GroupsScreen.tsx:427`: "Total Group Spend" adds different currencies as if they were one. Show one total per currency.
- `apps/mobile/src/data/local/groups.ts:121, 132`: people who left are filtered out, so history shows "Unknown member". Return them with `leftAtMs` and filter only in pickers.

**M-19 Destructive buttons act immediately.** Remove member (`GroupsScreen.tsx:688-698`), archive group (`923-935`), delete expense (`ExpenseDetailScreen.tsx:250-261`) and revoke link. Wrap each in `Alert.alert` with Cancel and a destructive button.

### Tooling and tests

**M-20 Lint fails locally because it checks other worktrees.** `eslint.config.mjs:7-13`, `scripts/check-docs.mjs:6`, `.gitignore`.

```diff
     ignores: [
+      '.claude/**',
       '**/node_modules/**',
--- a/.gitignore
+.claude/worktrees/
```
Add `.claude` to the ignore list in `check-docs.mjs` as well.

**M-21 The real Android parser is not tested with the notification samples.** `tests/fixtures/notifications/corpus.json` (24 samples) is used only by `packages/core/src/__tests__/capture.test.ts`, which tests a TypeScript parser the app never calls. Load the same JSON in `NotificationParserTest.kt`.

**M-22 CI never runs the Kotlin tests or compiles the Swift code.** `.github/workflows/ci.yml`.

```diff
-        run: ./gradlew assembleDebug --no-daemon
+        run: ./gradlew :divitap-capture:testDebugUnitTest assembleDebug --no-daemon
```
Add a macOS job that only compiles the Swift code; the project notes say it has never been built.

**M-23 The riskiest code has no unit tests.** None cover `flushOutboxToSupabase`, `pullTable`, `applyPulledRows`, `local/ledger.ts`, `local/outbox.ts`, `captureRoutes.ts`, account deletion, CSV import in `App.tsx`, or any screen's save handler. `docs/architecture/sync/01-identity-migration.md` says expo-sqlite has no unit harness, but Node's built-in `node:sqlite` can stand in for it; this audit used it for H-02. Start with H-01, H-02, H-03, H-06 and H-10.

**M-24 The service-role key check covers one folder.** `packages/ui/src/__tests__/tokens.test.ts:38-47` reads only the top level of `apps/mobile/src/data`, so `App.tsx`, `data/local/` and the screens are unchecked. The Play declaration relies on this check. Scan all of `apps/mobile/src` recursively, plus `App.tsx`.

**M-25 `design/generate-brand-assets.py` would overwrite the icons with the old brand.** It draws the old blue "J" mark; the app uses the aqua "D". Update it, or make it stop with an error.

**M-26 Three append-only checks can never fail.** `supabase/tests/rls_and_ledger_test.sql:90-115`. Read. Each check raises `FAIL: ... unexpectedly succeeded` inside a block that catches `raise_exception`, which is the code of that same error. If someone could edit or delete the ledger, the test would swallow its own failure and pass. The test role also has UPDATE and DELETE revoked (lines 20-22), so the append-only triggers are never exercised. The only working check is the grant check at lines 208-211, which covers ledger UPDATE and audit DELETE, not ledger DELETE or audit UPDATE.

```diff
 DO $$
+DECLARE blocked BOOLEAN := false;
 BEGIN
   BEGIN
     UPDATE divitap.ledger_entries SET amount_minor = 9999 WHERE id = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
-    RAISE EXCEPTION 'FAIL: UPDATE on ledger_entries unexpectedly succeeded';
   EXCEPTION WHEN insufficient_privilege OR raise_exception THEN
-    -- Expected
-    NULL;
+    blocked := true;
   END;
+  IF NOT blocked THEN RAISE EXCEPTION 'FAIL: UPDATE on ledger_entries unexpectedly succeeded'; END IF;
```
Do the same for the other two checks, resetting `blocked` to `false` before each. Then repeat all of them as the table owner, where only the trigger can stop the change. Not run: Docker was off. No other SQL test has this pattern.

**M-29 The Play Store artwork still shows the old brand.** `design/store/icon-512.png`, `icon-1024.png` and `feature-graphic-1024x500.png` show the blue "J", and the banner reads "Juvaru". `docs/operations/release.md:34` tells the owner to upload them. Export new ones from `design/brand/divitap-logo-source.jpg`. Do not run the generator script, which draws the old brand (M-25).

## 4. Low

| ID | Where | Problem | Fix |
|---|---|---|---|
| L-01 | `packages/core/src/recurring.ts:39-57` | Proven: monthly from Jan 31 gives Feb 28, Mar 28, Apr 28 | Store the anchor day on the rule and use `Math.min(anchorDay, maxDay)` (**patch checked**) |
| L-02 | `packages/core/src/reports.ts:9-14` | Proven: a merchant named `=1+1` stays a live spreadsheet formula | Prefix text cells matching `/^[=+\-@\t\r]/` with `'` |
| L-03 | `App.tsx:185-189` | `decodeURIComponent` throws on a malformed link such as `captureId=%` | `try/catch`, return `undefined` |
| L-04 | `apps/mobile/src/utils/formatting.ts:63-80` | IDs use `Math.random`, and the comment says "Deterministic" | Use the secure generator behind `keystore.ts` |
| L-05 | `DiviTapCaptureStore.swift:193-204` | The signature does not cover `version`, so old settings can be replayed under a higher number. Android is correct | Read the version from inside `payloadJson` |
| L-06 | `signedConfig.ts:35-37`, `SignedConfigManager.kt:21-22`, `DiviTapCaptureStore.swift:62-63` | Placeholder parser key; inert, as nothing in the app calls it | Block releases while it is the placeholder, or remove the feature |
| L-07 | `SignedConfigManager.kt:46` | Accepts the same version again; iOS rejects it | Use `<=` |
| L-08 | Native bridge `applySignedParserConfig` | JavaScript can pass any public key, so the key is not really pinned | Remove the parameter |
| L-09 | `App.tsx:624-640`, `captureRoutes.ts:73-78` | Sharing teaches the merchant category "Shared", replacing the learned one | Do not update the category on share |
| L-10 | `packages/core/src/csvImport.ts:187-209` | A multi-payer row imports the sum of net creditors, not the real cost | Warn on rows where they differ |
| L-11 | `packages/core/src/splits.ts:148-176` | `splitPercent` misses a duplicate person at 0% | Check for duplicates before skipping zeros |
| L-12 | `packages/core/src/ledger.ts:291-299` | `listCurrenciesInEntries` ignores settlements | Include `SETTLEMENT` |
| L-13 | `packages/core/src/routing.ts` | "rent" matches "current" and "parent" | Match whole words |
| L-14 | `capture.ts:215-231`, `NotificationParser.kt:95-113`, `DiviTapCaptureStore.swift:95-110` | Fixed 15-minute buckets: the same payment just before and just after a boundary is kept twice | Compare with the previous bucket too |
| L-15 | `local/ledger.ts:50-99` | Reads the whole outbox on each insert; synced rows are never removed | Query by ID; prune old `SYNCED` rows |
| L-16 | `apps/mobile/src/data/local/schema.ts` | No indexes on ledger or personal entries | Index `group_id`, `friend_link_id`, `space_id` |
| L-17 | `keystore.ts:20-31` | If the key is lost, the database cannot be opened and nothing explains why | Show a recovery screen; never recreate silently |
| L-18 | `supabaseClient.ts:83-88` | Uses the start of the email as the visible name. Documented, but the policy says it is the name you entered | Ask for a name, or fix the policy |
| L-19 | Migration 12, lines 304-321, 436-451 | A settlement cannot be deleted, although the handoff says it can. A phone with a wrong clock can write an edit dated before its expense, which the settled check ignores | Allow `DELETE` on settlements; limit `created_at` |
| L-20 | Code using `monthKey` | Months are UTC in most places and local in `usage.ts` | Pick local time everywhere |
| L-21 | `PersonalSpacesScreen.tsx:392-414` | A month can be closed repeatedly, adding the record again | Use a fixed key per space and month |
| L-22 | `packages/ui/src/components/BottomSheet.tsx` | Screen readers may reach content behind the sheet | Set `accessibilityViewIsModal` and hide the background on Android |
| L-23 | `AuthScreen.tsx:521-532` | Privacy and Terms open the same summary | Link each to its own document |
| L-24 | `AuthScreen.tsx:113` | A sample password ships in the bundle (debug UI only) | Guard it with `__DEV__` so it is stripped |
| L-25 | Several screens and `components/settings` | Many labels are English only, though 8 languages ship | Move them to `t()` |
| L-26 | Personal data in reports | Raised to medium: see M-27 (not counted here) | |
| L-27 | `scripts/e2e.ps1`, `scripts/test-db.ps1`, `scripts/verify-setup.ps1:25` | Wipes app data on a real phone with `-Device`; uses the first Supabase container found; prints the git email | Ask first; match the project name; drop the print |
| L-28 | `useEntitlements.ts:49-61` | Free limits exist only on the phone. Acceptable while billing is not connected | Check on the server before charging |
| L-29 | `.maestro/smoke_settings.yaml` in the nightly run | Opens Android Settings, not DiviTap | Replace with a DiviTap flow |
| L-30 | Documentation | See the next table | |
| L-31 | `apps/mobile/src/components/personal/money.ts` | Always drops the minus sign, so an overpaid debt account looks like money still owed | Show the sign, or label it "Credit" |
| L-32 | `docs/operations/release.md:26` | Advises GitHub Pages for the whole `/docs` folder, which would publish internal reports as web pages | Publish only the privacy and account-deletion pages |
| L-33 | `docs/legal/privacy-policy.md`, section 4; `apps/mobile/src/data/fxRates.ts:3` | The policy does not mention the exchange-rate service (`api.frankfurter.dev`). It receives two currency codes and the IP address | Add it to section 4 |
| L-34 | `supabase/tests/parent_first_and_invites_test.sql:25-37, 153-154` | "C declines invite addressed to B" selects from zero rows, so the function never runs. The function itself is correct. `expect_fail` also accepts any error, even a typo | Call the function directly, then assert the invite still exists; check the expected error code |
| L-35 | `apps/mobile/src/data/__tests__/offlineSync.test.ts`; `packages/core/src/__tests__/pull.test.ts` | The first repeats a core test of a function the app never calls; "applying a page twice" tests a `Map` created inside the test. Neither covers real sync | Replace with tests of the real code (M-23) |
| L-36 | `packages/core/src/__tests__/` | Examples avoid the failing cases: conversions use only 2-decimal currencies (H-04), recurring rules only equal splits (H-08), monthly repeats one step (L-01), receipts no thousands separator (M-13). No SQL test covers H-01 or H-11 | Add one test per finding, before its fix |
| L-37 | `tests/fixtures/notifications/corpus.json`, `capture.test.ts` | The expected `reason` is never checked, failures do not name the sample, and there are no JPY, KWD or thousands-separator samples | Use `it.each` with the sample ID; check `reason`; add samples |
| L-38 | `packages/core/src/__tests__/uploadOrder.test.ts` | Shuffles with an unseeded `Math.random()`, so a failure cannot be repeated | Use `fast-check`, already installed |
| L-39 | `GroupsScreen.tsx:693, 834`; `ExpenseDetailScreen.tsx:242`; `HomeScreen.tsx:914, 1073` | Remove, Revoke, Send, Clear all and Close are 30 to 32 dp high; the design system requires 48. Two of them act at once (M-19) | Add `hitSlop` or raise `minHeight` |
| L-40 | `HomeScreen.tsx:1184` onward; `eslint.config.mjs` | About 110 fixed size and spacing values, against the tokens-only rule. ESLint checks only colors and font sizes | Move to tokens, then extend the lint rule |
| L-41 | `apps/mobile/src/i18n/index.ts:156, 218, 249, 250` and all locales | Text shown to users mentions Google sign-in (not built, not enabled), a `.env` file and "1000000 micros". Onboarding says the other person "is told what they owe", but the app sends them nothing | Rewrite the four texts in all 8 languages |
| L-42 | `apps/mobile/src/i18n/locales/hi.ts` | The invite and restricted-settings help name buttons in English, though those buttons are translated | Use the Hindi labels; have a speaker review all languages |
| L-43 | `apps/mobile/src/data/database.types.ts` | Generated before migrations 15 and 16: no `entitlements` table and no space `kind` | Run `npm run types:db` after applying them |

### Documentation that is wrong today

| File | Problem |
|---|---|
| `docs/operations/release.md:22-38` | Uses `PRIVACY_POLICY`, `DELETE_ACCOUNT` and `PLAY_STORE_DECLARATIONS.md`, which were renamed, so the Play Store URLs would not work |
| `docs/operations/release.md`, `secrets-rotation.md` versus `ci-cd.md`, `release.yml` | One pair says Expo holds the signing key, the other says GitHub does. Pick one: Play rejects a bundle signed with the wrong upload key |
| `docs/legal/*` | `[SUPPORT EMAIL: fill in before publishing]` is still open |
| `docs/operations/play-store-declarations.md`, `docs/product/spec.md` | Say there are no paid tiers; the app now has a paywall and free limits |
| `docs/design/design-system.md` | Describes ink blue and the "J" mark, not the current aqua design |
| `docs/operations/ci-cd.md` | Says there are two workflows; CodeQL and the nightly E2E workflow are missing |
| `docs/engineering/blockers.md` | Says none, although device and iOS checks are waiting |
| `docs/operations/USER-TODO.md`, `DECISIONS.md` | Repeated IDs (`TODO-W2-1`, `DEC-W2-1`, `DEC-W2-3`, `DEC-W2-4`); damaged dashes in two headings |
| `apps/mobile/README.md`, `packages/core/README.md`, `scripts/README.md` | Say two languages; omit newer modules; omit `db-backup.ps1` |
| `docs/architecture/sync/*` | Point to `localDb.ts` and old line numbers; the file was split up |
| `docs/operations/RUN-REPORT.md` | Empty on `w-test`; filled on `main` |
| `docs/engineering/handoff.md:19` | Says `apps/mobile/.env` points to local Supabase. It points to the **hosted** project, so a debug build or Maestro sync run can write test data there. `.env.localdev` is not a name Expo loads; use `.env.local` |
| `docs/engineering/handoff.md`, `redesign-requirements.md`, `ui-redesign-checklist.md` | The handoff says the competitor name was removed; it is still in the other two |
| `docs/engineering/progress-log.md` | Last entry is 2026-12-19, although work continued on 2026-12-20 |
| `docs/operations/LEVELS.json`, `.claude/resume-prompt.md` | Point to `PLAYBOOK-DELTA.md` and `NEXT-RUN-DELTA.md`, which do not exist |
| `docs/operations/rollbacks.md` | No rows for migrations 15 and 16. The statements were never run, and no restore drill has been done |

### Dead code

Used only by tests, or by nothing:

- `packages/core`: `processRemoteMutation`, `createRefundReversalEntry`, `isAfterCursor`, `parseNotification`, `verifySignedParserConfig`. The `REFUNDED` and `REVERSED` statuses are parsed but the app never acts on them, so a refund does not reduce an expense.
- `packages/ui`: `BottomTabs`, `BalanceChip`, `FloatingActionButton` (used only in `DesignPlayground`, which release bundles also contain); `MonthBars.tsx:29-30` `void reduceMotion`.
- `apps/mobile`: the `onCapturePerson` prop in `HomeScreen`; `initial*` styles in `GroupsScreen`; `spaceRow`, `plusBtn`, `screenTitle`, `budgetRight`, `overBudgetText` in `PersonalSpacesScreen`; `ACTION_MARK_SHARE_LAST_GROUP` (instrumentation test only).
- `.env.example`: no code reads `DIVITAP_ENV`.

## 5. The earlier audit, checked

| # | Claim | Verdict |
|---|---|---|
| 1 | Schema mismatch in `appendLocalLedgerEntry` (critical) | **False.** `schema.ts:199-201` adds the three columns every time the database opens |
| 2 | Any member can add members | **Already fixed** by migrations 07 and 12 |
| 3 | Any member can rename or archive a group | **By design** (equal rights, recorded in the handoff). Do not apply that patch |
| 4 | `42501` retried forever | **True**, but the suggested patch would break normal syncing. See M-07 |
| 5 | Stale `toUpload` list | **Harmless.** The loop checks the updated queue. The real problem is M-08 |
| 6 | No DELETE policy on the ledger | **Not a weakness.** With RLS on, no policy means denied; there is also a REVOKE and a trigger. The tests for them prove nothing, though: see M-26 |
| 7 | `is_group_member` null check | **Outdated.** Rewritten in migration 12 and closed to signed-out callers |
| 8 | Placeholder signing key | **True and known.** Not used today. See L-06 |
| 9 | Simple email check | **Not a problem** |
| 10 | No tests that users cannot read each other's rows | **False.** `second_user_attack_test.sql`, `rls_and_ledger_test.sql`, `hardening_test.sql` and `rls_structural_audit_test.sql` cover it |

Known decisions not counted as findings: settlements need no confirmation, personal data stays local, friends cannot be linked to accounts yet, and share tokens are stored in plain text (`BUG-001`, waiting for the owner's decision).

## 6. `main` compared with `w-test`

`w-test` is 21 commits behind and 12 ahead. What matters:

- `main` adds Sentry (H-13) and a faster email pattern in `bugReport.ts` that prevents slowdowns on hostile text. `observability.ts:35` still has the old pattern on both branches.
- The code behind H-01 to H-12 was compared and is the same on both branches, apart from cosmetic edits in screens and moved lines in `App.tsx`.
- Five files had uncommitted edits before the audit and were left alone.

## 7. Suggested order

1. H-02 and H-03: small patches that stop data loss.
2. H-01, H-11, H-12, M-01: privacy and access promises.
3. H-04 to H-09: currency and splits, together, with tests first.
4. H-10, M-07, M-08, M-09: sync and error messages.
5. M-04, M-20, M-21, M-22: make CI catch the next one.
6. H-13 before anyone sets a Sentry DSN.
7. M-27 and M-28 can be done now, by the owner, without waiting for any code. M-29 before the Play Store listing.

## 8. Coverage

All 498 files tracked on `w-test` are listed once below. A file with no finding above gave nothing to report. Reading finds what is visible in the text; it does not replace the checks marked "Not run" in section 1.

### Read (416)

Code, tests, SQL, scripts, settings, documents, archives and translations. Limits:

- **Older documents:** some very long lines were shortened on screen.
- **Translations:** English and French were read closely. The other six were checked for keys, placeholders and obvious errors, not reviewed by a speaker.
- **Word file:** its text, properties and 26 images were checked.

- `.agents/workflows/` (3): checkpoint.md, gate.md, resume.md
- `.claude/` (2): bugfix-prompt.md, resume-prompt.md
- Repository root (14): .editorconfig, .env.example, .gitignore, AGENTS.md, CHANGELOG.md, CONTRIBUTING.md, LICENSE, LICENSE-MIT, LICENSING.md, README.md, SECURITY.md, THIRD_PARTY_NOTICES.md, eslint.config.mjs, package.json
- `.github/` (3): CODEOWNERS, PULL_REQUEST_TEMPLATE.md, dependabot.yml
- `.github/ISSUE_TEMPLATE/` (2): bug_report.yml, feature_request.yml
- `.github/workflows/` (4): ci.yml, codeql.yml, e2e.yml, release.yml
- `.maestro/` (18): README.md, auth_link_expired.yaml, capture_prepare.yaml, capture_smoke.yaml, friends_remove.yaml, group1_onboarding_auth.yaml, group2_home_redesign.yaml, phase1_navigation_smoke.yaml, phase1_personal_and_privacy.yaml, phase1_splits_and_ledger.yaml, phase2_budgets_recurring.yaml, phase2_import_i18n.yaml, phase3_ios_capture_health.yaml, phase4_insights_modes_digest.yaml, smoke_settings.yaml, sync1_identity_link.yaml, sync2_invitations.yaml, theme_smoke.yaml
- `.maestro/subflows/` (2): after_signup.yaml, fresh_start_offline.yaml
- `apps/mobile/` (9): .gitignore, App.tsx, README.md, app.json, eas.json, index.ts, metro.config.js, package.json, tsconfig.json
- `apps/mobile/modules/divitap-capture/android/` (2): build.gradle, consumer-rules.pro
- `apps/mobile/modules/divitap-capture/android/src/androidTest/java/com/divitap/capture/` (1): CaptureInstrumentationTest.kt
- `apps/mobile/modules/divitap-capture/android/src/main/` (1): AndroidManifest.xml
- `apps/mobile/modules/divitap-capture/android/src/main/java/com/divitap/capture/` (5): CaptureBanner.kt, DiviTapBootReceiver.kt, DiviTapCaptureModule.kt, DiviTapNotificationListenerService.kt, DiviTapQuickActionReceiver.kt
- `apps/mobile/modules/divitap-capture/android/src/main/java/com/divitap/capture/core/` (6): CaptureModels.kt, CaptureStore.kt, Ed25519Verifier.kt, MinorUnits.kt, NotificationParser.kt, SignedConfigManager.kt
- `apps/mobile/modules/divitap-capture/android/src/main/res/drawable/` (2): divitap_ic_notif.xml, divitap_notif_chip.xml
- `apps/mobile/modules/divitap-capture/android/src/main/res/layout/` (3): divitap_notif_big.xml, divitap_notif_headsup.xml, divitap_notif_small.xml
- `apps/mobile/modules/divitap-capture/android/src/test/java/com/divitap/capture/` (1): NotificationParserTest.kt
- `apps/mobile/modules/divitap-capture/` (1): expo-module.config.json
- `apps/mobile/modules/divitap-capture/ios/` (1): DiviTapCapture.podspec
- `apps/mobile/modules/divitap-capture/ios/Sources/` (6): DiviTapCaptureModule.swift, DiviTapCaptureStore.swift, DiviTapLockScreenWidget.swift, DiviTapPaymentIntents.swift, DiviTapReceiptParser.swift, DiviTapShareReceiptViewController.swift
- `apps/mobile/plugins/` (1): withDiviTapCapture.js
- `apps/mobile/src/__tests__/` (2): entitlementsUsage.test.ts, observability.test.ts
- `apps/mobile/src/components/` (14): AdSlot.tsx, AppBackdrop.tsx, BottomNav.tsx, CategoryOrb.tsx, GroupInvites.tsx, HeroCard.tsx, Icon.tsx, LetterAvatar.tsx, PageTitle.tsx, ProfileBadge.tsx, ScreenHeader.tsx, SettingsSection.tsx, SlideIn.tsx, useCountUp.ts
- `apps/mobile/src/components/personal/` (10): BudgetBar.tsx, CaptureRoutingCard.tsx, CashflowCard.tsx, MonthBars.tsx, OutflowHero.tsx, ProfilePills.tsx, QuickCaptureCard.tsx, SettleSheet.tsx, SpendingReportSheet.tsx, money.ts
- `apps/mobile/src/components/settings/` (7): AccountSyncSection.tsx, CaptureSection.tsx, PrivacySection.tsx, ProfileCard.tsx, SettingsHeader.tsx, ThemePicker.tsx, sections.ts
- `apps/mobile/src/components/settings/__tests__/` (1): sections.test.ts
- `apps/mobile/src/data/__tests__/` (8): defaultSpace.test.ts, demoData.test.ts, fxRates.test.ts, keystore.test.ts, offlineSync.test.ts, profiles.test.ts, serverRows.test.ts, syncRunner.test.ts
- `apps/mobile/src/data/` (9): captureRoutes.ts, categories.ts, fxRates.ts, keystore.ts, localDb.ts, repository.ts, serverRows.ts, supabaseClient.ts, syncRunner.ts
- `apps/mobile/src/data/local/` (14): captures.ts, dataExport.ts, demoData.ts, groups.ts, identity.ts, ledger.ts, links.ts, outbox.ts, personal.ts, planning.ts, pull.ts, schema.ts, settings.ts, types.ts
- `apps/mobile/src/entitlements/` (2): usage.ts, useEntitlements.ts
- `apps/mobile/src/i18n/__tests__/` (1): i18n.test.ts
- `apps/mobile/src/i18n/` (2): direction.ts, index.ts
- `apps/mobile/src/i18n/locales/` (6): ar.ts, de.ts, es.ts, hi.ts, id.ts, ptBR.ts
- `apps/mobile/src/native/` (1): divitapCapture.ts
- `apps/mobile/src/` (1): observability.ts
- `apps/mobile/src/screens/` (16): AddExpenseScreen.tsx, AuthScreen.tsx, CaptureHealthScreen.tsx, CaptureOnboardingScreen.tsx, ExpenseDetailScreen.tsx, FriendsScreen.tsx, GroupsScreen.tsx, HomeScreen.tsx, InsightsScreen.tsx, OnboardingGuideScreen.tsx, PaywallScreen.tsx, PersonalSpacesScreen.tsx, SetPasswordScreen.tsx, SettingsScreen.tsx, SettleUpScreen.tsx, WelcomeScreen.tsx
- `apps/mobile/src/types/` (1): navigation.ts
- `apps/mobile/src/utils/__tests__/` (4): categoryShares.test.ts, formatting.test.ts, money.test.ts, personalView.test.ts
- `apps/mobile/src/utils/` (5): categoryShares.ts, color.ts, formatting.ts, money.ts, personalView.ts
- `design/` (3): README.md, generate-brand-assets.py, tokens.json
- `docs/` (1): README.md
- `docs/architecture/` (1): README.md
- `docs/architecture/sync/` (5): 01-identity-migration.md, 02-parent-first-upload.md, 03-pull-sync.md, 04-auth-edge-cases.md, 05-automatic-sync.md
- `docs/archive/` (3): README.md, project-prompt.md, prompt-creating-file.docx
- `docs/archive/previous-redesign-research/docs/` (8): color-preview.html, color-roles.md, release-plan.md, sync-1-identity-migration.md, sync-2-parent-first-upload.md, sync-3-pull-sync.md, sync-4-auth-edge-cases.md, sync-5-automatic-sync.md
- `docs/archive/previous-redesign-research/redesign/` (12): baseline-problem-space.txt, baseline-tap-volume.txt, baseline-visual-patterns.txt, baseline_capture.yaml, baseline_screens.yaml, candidate-concepts.txt, design-system-spec.md, design_check.yaml, design_check_dark.yaml, domain-knowledge-fast.txt, pilot-memo.md, pilot-mockup.html
- `docs/design/` (6): README.md, design-system.md, handoff.md, redesign-requirements.md, redesign-traceability.md, wireframes.html
- `docs/design/prototypes/redesign-2027/` (3): README.md, index.html, mock-data.json
- `docs/design/prototypes/redesign-2027/contracts/` (2): home.md, screen-template.md
- `docs/engineering/` (7): README.md, blockers.md, handoff.md, manual-test-checklist.md, progress-log.md, testing.md, ui-redesign-checklist.md
- `docs/legal/` (4): README.md, delete-account.md, privacy-policy.md, terms.md
- `docs/legal/third-party/` (1): expo-license.txt
- `docs/onboarding/` (2): README.md, local-setup.md
- `docs/operations/` (25): DECISIONS.md, FOUND-BUGS.md, LEVELS.json, PLUGINS.md, README.md, RUN-REPORT.md, STATE.json, USER-TODO.md, apple-developer-setup.md, auth-hardening.md, backup-restore.md, bugfix-runbook.md, ci-cd.md, db-audit.md, disaster-recovery.md, ios-build-and-testflight.md, ios-poc-plan.md, keep-alive-setup.md, ota-updates.md, play-store-declarations.md, release.md, rollback.md, rollbacks.md, secrets-rotation.md, upgrade-triggers.md
- `docs/product/` (5): README.md, decisions.md, glossary.md, roadmap.md, spec.md
- `docs/reports/` (11): README.md, audit-file-by-file.md, audit-report.md, content-review.md, e2e-setup-report.md, gate-report.md, maturity-assessment.md, move-plan-rollback.md, poc-results.md, setup-log.md, setup-report.md
- `packages/core/` (3): README.md, package.json, tsconfig.json
- `packages/core/src/__tests__/` (20): authLinks.test.ts, billing.test.ts, bugReport.test.ts, capture.test.ts, debt.test.ts, entitlements.test.ts, identity.test.ts, income.test.ts, money.test.ts, moneyParse.test.ts, pairwise.test.ts, phase2.test.ts, phase3.test.ts, phase4.test.ts, pull.test.ts, rates.test.ts, shortcutGuide.test.ts, splits.test.ts, sync.test.ts, uploadOrder.test.ts
- `packages/core/src/` (28): authLinks.ts, billing.ts, bugReport.ts, capture.ts, csvImport.ts, debt.ts, entitlements.ts, identity.ts, index.ts, insights.ts, iosCapture.ts, ledger.ts, merchantRules.ts, money.ts, outflow.ts, pairwise.ts, personal.ts, pull.ts, rates.ts, recurring.ts, reports.ts, routing.ts, shortcutGuide.ts, signedConfig.ts, splits.ts, sync.ts, syncBackoff.ts, uploadOrder.ts
- `packages/ui/` (3): README.md, package.json, tsconfig.json
- `packages/ui/src/` (2): DesignPlayground.tsx, index.ts
- `packages/ui/src/__tests__/` (3): tokens.test.ts, wcag.test.ts, wcagSurfaces.test.ts
- `packages/ui/src/components/` (20): Amount.tsx, Avatar.tsx, BalanceChip.tsx, Banner.tsx, BottomSheet.tsx, BottomTabs.tsx, Button.tsx, Card.tsx, Chip.tsx, EmptyState.tsx, FloatingActionButton.tsx, GradientSurface.tsx, Input.tsx, ListItem.tsx, Logo.tsx, Sheen.tsx, SkeletonLoader.tsx, Snackbar.tsx, Toggle.tsx, TopBar.tsx
- `packages/ui/src/theme/` (3): ThemeProvider.tsx, tokens.ts, typography.ts
- `scripts/` (10): README.md, build-tokens.mjs, check-docs.mjs, db-backup.ps1, e2e.ps1, start-emulator.ps1, test-db.ps1, test-db.sh, verify-e2e-setup.ps1, verify-setup.ps1
- `supabase/` (2): README.md, config.jsonc
- `supabase/functions/health/` (2): health.test.ts, index.ts
- `supabase/migrations/` (16): 20261208000001_phase0_health.sql, 20261208000002_phase1_foundation.sql, 20261208000003_phase2_launch.sql, 20261208000004_phase4_insights_modes.sql, 20261208000005_api_grants_and_account_deletion.sql, 20261211000006_rls_parent_ownership.sql, 20261212000007_parent_first_and_invites.sql, 20261212000008_purge_expired_invites.sql, 20261213000009_member_names.sql, 20261213000010_remove_friend.sql, 20261213000011_expense_category.sql, 20261217000012_integrity_and_equal_rights.sql, 20261217000013_validate_limits.sql, 20261220000014_secdef_search_path_pg_temp.sql, 20261220000015_personal_space_kind.sql, 20261220000016_entitlements.sql
- `supabase/tests/` (11): blocked_inviters_test.sql, db_smoke_test.sql, entitlements_test.sql, hardening_test.sql, member_names_test.sql, parent_first_and_invites_test.sql, purge_invites_test.sql, rls_and_ledger_test.sql, rls_structural_audit_test.sql, secdef_search_path_test.sql, second_user_attack_test.sql
- `tests/` (1): README.md
- `tests/fixtures/notifications/` (2): README.md, corpus.json

### Viewed as images (77)

Viewed at reduced size for personal data, wrong branding and layout problems, and scanned for embedded metadata.

- `apps/mobile/assets/` (9): android-icon-background.png, android-icon-foreground.png, android-icon-monochrome.png, favicon.png, icon.png, splash-icon-dark.png, splash-icon.png, splash-logo-dark.png, splash-logo.png
- `design/brand/` (2): divitap-logo-preview.png, divitap-logo-source.jpg
- `design/store/` (3): feature-graphic-1024x500.png, icon-1024.png, icon-512.png
- `docs/design/redesign-evidence/add-expense/` (2): tablet-add-expense-walmart.png, tablet-add-expense.png
- `docs/design/redesign-evidence/expense-detail/` (1): 01-light.png
- `docs/design/redesign-evidence/final/` (9): after-offline.png, onboarding.png, splash-1.png, splash-2.png, splash-3.png, splash-4.png, splash-5.png, splash-6.png, welcome.png
- `docs/design/redesign-evidence/home/` (6): tablet-friends.png, tablet-groups-luxe.png, tablet-groups.png, tablet-home-luxe.png, tablet-home.png, tablet-quick-add.png
- `docs/design/redesign-evidence/light/` (10): live-groups-a.png, live-groups-dark-b.png, tablet-addexpense-light.png, tablet-appearance-open.png, tablet-friends-light.png, tablet-groups-light.png, tablet-home-light.png, tablet-personal-light.png, tablet-settings-light.png, tablet-settings-theme.png
- `docs/design/redesign-evidence/personal/` (13): 00-settings-loaded.png, 01-first-pass-low.png, 01-first-pass-mid.png, 01-first-pass-top.png, 02-donut.png, 02-form.png, 02-top.png, 03-top-dark.png, 04-donut-light.png, 04-top-light.png, 05-budgets-light.png, 05-light-mid.png, tablet-personal.png
- `docs/design/redesign-evidence/phone/` (12): 00-state.png, 01-friends.png, 01-groups.png, 01-home.png, 01-personal.png, 02-group-detail.png, 03-after-tap.png, 04-add-expense-2.png, 04-add-expense.png, 05-groups-fixed.png, 05-home-fixed.png, 05-personal-fixed.png
- `docs/design/redesign-evidence/settings/` (5): 01-appearance.png, 01-profile-dark.png, 02-theme-picker-dark.png, 03-picker-light.png, 04-after-restart-should-be-light.png
- `docs/design/redesign-evidence/w-test/` (4): 01-home.png, 02-groups.png, 03-personal.png, 04-settings.png
- `packages/ui/assets/` (1): divitap-mark-white.png

### Checked by script or in part (5)

Generated files: `package-lock.json` (sources, checksums, install scripts), `database.types.ts` (compared with the newest migrations), `file-inventory.md` (summary and findings read, not every row), `import-graph.json` and `move-plan.csv` (structure only).

- `apps/mobile/src/data/` (1): database.types.ts
- `docs/reports/` (3): file-inventory.md, import-graph.json, move-plan.csv
- Repository root (1): package-lock.json

### Outside git

- **Environment files:** `apps/mobile/.env` and `.env.localdev` were checked by a script that hid the values.
- **Live Supabase:** only the public sign-in settings were read, with the app's own public key. No table was read and nothing was written. The password minimum, secure password change, redirect URLs, mail server, rate limits, backups and applied migrations need the owner's dashboard login.
- **GitHub:** visibility, protection and security settings were read. Secret values cannot be read by anyone.
- **`main`:** the code differences, new legal drafts and `docs/audit/` were read; part of its longer operations-document changes was not. Its images were not viewed.

### Still not inspected

- Expo and Google Play accounts.
- `node_modules/` (only the expo-sqlite and Sentry files named above were read), `apps/mobile/android/`, other build output, `_attic/` and `backups/`.
- The other git worktrees and untracked folders such as `design/reference/`.
- Anything that needs a real phone, Docker or a Mac: device behavior, database tests, Maestro and the iOS build.
