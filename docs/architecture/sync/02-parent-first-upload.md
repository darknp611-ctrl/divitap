# Design 2: upload groups, members and friends before ledger rows

Status: reviewed; owner decisions D-a and D-b recorded 2026-12-11; invitation section reviewed and findings resolved. Approved by the owner 2026-12-12.
Depends on Design 1 (ids resolved before upload).

## Problem
Only `ledger_entry` is ever queued (`localDb.ts:301`). Groups, group members and friends never reach
the server, so:
- a ledger row with a `group_id` or `friend_link_id` is refused by RLS (42501) and stays pending forever;
- other members never see the group, its members or its expenses;
- who paid is lost: the server `ledger_entries` has no payers column and the upload omits it.

## Owner decisions (decided 2026-12-11)
**D-b. Personal spaces and entries stay on the phone** in this phase. Not uploaded, not pulled.
Changed 2026-12-22: an opt-in switch, off by default, keeps a private server copy (migration 18).

**D-a. How a real person joins a group: an invitation they accept.** Three ways to send one (link or
code, email, phone number), one way to accept. Nobody is ever put into a group, or charged, without accepting it themselves.
Until they accept, the person is a *placeholder* member (name only, `user_id` null), so expenses can
already be split with them.

Today's policy lets a group creator insert a member row with *any* `user_id`, and lets any member
rewrite other members' rows. That is closed by this design (see "Server rules" below).

### Invitations
New server table `group_invites`: `id`, `group_id`, `member_id` (placeholder to claim, optional),
`invited_by`, `channel` ('link' | 'email' | 'phone'), `target` (lower-case email, or phone digits
without `+`, as Supabase stores phones; null for links), `token_hash` (sha256 of the link token; the
token itself is never stored), `expires_at` (14 days), `created_at`.
Rows are **deleted** when accepted, declined or expired; there is no "used" state.

**Who can create one:** a member of the group, for that group only; `member_id`, if given, must be a
placeholder (`user_id IS NULL`) of the same group.

**Who can read one:** only the inviter (`invited_by = auth.uid()`). Nobody else, other group members
included, can see targets or tokens. The invitee sees invitations only through two
`SECURITY DEFINER` functions:
- `my_invitations()`: invites whose `target` equals the caller's `auth.users.email` (lower-cased) with
  `email_confirmed_at IS NOT NULL`, or `auth.users.phone` with `phone_confirmed_at IS NOT NULL`.
  Returns group name and inviter name only.
- `preview_invite_link(token)`: hashes the token and returns the same, for a link.

1. **Invite link and code.** A random 128-bit token, shared as `divitap://join/<token>` through the
   Android share sheet, and also as a short readable code the other person can type into
   "Join with code" (custom-scheme links are often not clickable in chat apps and do nothing if the app
   is not installed). An https link that opens the Play Store first needs a domain; deferred.
2. **By email.** The inviter types an address; the person sees it under "Invitations" once they sign in
   with that address and it is confirmed. DiviTap sends no invite email in this phase.
3. **By phone number.** The inviter types a number (country picker); the person sees it once they have
   added that number to their account and verified it. DiviTap never reads contacts (no contacts permission).

**Accepting:** `accept_group_invite(token)` for links, `accept_group_invite_by_id(invite_id)` for email
and phone invites. One atomic statement deletes the invite `WHERE` it is open, unexpired and (for
email/phone) addressed to the caller, `RETURNING` it; then it claims the invite's own `member_id`
(`UPDATE ... SET user_id = auth.uid() WHERE id = member_id AND user_id IS NULL`) or adds a new member
row. The caller never chooses which member row to take. New `UNIQUE (group_id, user_id)` on
`group_members` so nobody joins twice. Declining deletes the invite.

**Optional phone number on the account:** Settings → Account → "Phone number (optional): lets friends
who have your number invite you." Added with Supabase phone verification (`auth.updateUser({ phone })`
sends an SMS code; the number counts only after the code is entered). Removing it uses a small
`SECURITY DEFINER` `remove_my_phone()` that clears `auth.users.phone` (the client API cannot clear it).

**Abuse limits:** 20 open invites per inviter per day; 3 per inviter and target per day; one open
invite per group and target. Expired rows are deleted whenever invites are created or listed (no cron).
SMS: captcha on, allowed countries limited, `rate_limit.sms_sent` kept low, provider fraud protection on,
because `updateUser({ phone })` lets any signed-in user trigger a paid SMS.

**The inviter learns nothing:** the app always says "Invitation saved. They'll see it when they open
DiviTap with this email/number", whether or not an account exists.

**Account deletion:** deletes invites sent by the user and invites addressed to their email or phone
(before the email is overwritten), and clears their phone.

### Owner setup and cost (outside git)
- **Email confirmation must be on** (it is off in `supabase/config.jsonc` today; on the hosted project
  check Auth settings). Without it anyone could sign up with someone else's email and get their
  invites. Production needs a custom SMTP provider: the built-in sender allows only a few emails an hour.
- **SMS provider** (Twilio, MessageBird, Vonage or TextLocal), charged per message. Until it is set up
  the phone field is hidden and phone invites are not offered; link, code and email invites still work.
- Optional later: a domain for https invite links.

**Play Data safety and privacy policy:** declare Email address and Phone number (optional, linked, for
invitations), and that users may type other people's email or number to invite them. Note in the
policy that invites expire after 14 days (a recycled number could otherwise receive an old invite).

## Design
1. **Server migration** (one new file):
   - `ledger_entries.payers_json JSONB NOT NULL DEFAULT '[]'`.
   - A trigger on `ledger_entries` rejecting rows where any payer `paidMinor` or split `shareMinor` is
     not a non-negative integer, or where payers do not sum to `amount_minor`, or splits do not sum to it
     (EXPENSE and SETTLEMENT kinds).
   - `groups`: add `group_mode`, `trip_currency` (exist locally); `version INTEGER NOT NULL DEFAULT 1`,
     `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`; trigger bumps both on update. Same for
     `group_members` (also add `display_name`) and `friends`.
   - **Server rules:** `group_members_insert` allows only `user_id IS NULL` (placeholder), or
     `user_id = auth.uid()` for the creator's own owner row; every other real user joins only through
     `accept_group_invite`. `group_members_update`: your own row, or the creator on placeholders
     (rename, `left_at`), and never changing `user_id` directly.
   - `group_invites` table and its functions (see Invitations); `UNIQUE (group_id, user_id)` on members.
   - The test stub of `auth.users` (phase 1 migration) gains `email_confirmed_at`, `phone`,
     `phone_confirmed_at`, so the attack tests can run locally; local phone tests use `sms.test_otp`.
2. **Outbox types:** extend `OutboxMutation['entityType']` (`packages/core/src/sync.ts:6`) with
   `group`, `group_member`, `friend`, and `group_update` / `group_member_update` / `friend_update`.
   Enqueue inside the same `withExclusiveTransactionAsync` as the local write (the current
   `withTransactionAsync` is not exclusive, so a sync could interleave).
3. **One mapper per entity** in `supabaseClient.ts`, like the ledger branch: local `*_ms` → ISO
   timestamps, `display_name` → `display_name`, `user_id` resolved via Design 1. Unknown types stay
   PERMANENT as today.
4. **Idempotency:** these server tables have no idempotency column; duplicates are detected by the
   primary key (23505 → DUPLICATE), which is safe because local ids are UUIDs.
5. **Order:** rank group (1), group_member (2), friend (3), the `*_update` kinds (4, after their own
   insert), ledger (5). Within a rank, by creation time. A ledger EDIT/DELETE also waits for its
   `target_entry_id`. A child whose parent is pending is skipped this run without an attempt; a child
   whose parent FAILED is marked "Waiting for <group name>, which could not sync" and shown in Settings.
6. **Updates:** `UPDATE ... WHERE id = ? AND version = ?` with `.select('id')`. Zero rows: re-read the
   row; missing or unreadable → PERMANENT (RLS denied), present → CONFLICT, shown in Settings with
   "Keep mine" (re-queue against the server version) or "Use theirs". The server trigger bumps `version`.
7. **Friend-link visibility:** set `counterparty_user_id` from the friend's `friend_user_id` on upload,
   so the friend can read 1:1 entries (`ledger_select`). Unclaimed friends: entry stays private to its
   creator until claimed.
8. **Bug fixes found in review:** `claimLocalFriend` writes `friend_user_id = 'claimed-<id>'`
   (`localDb.ts:647`), which is not a UUID: store null plus `claimed_at` until a real user claims it.
   `deleteAndAnonymizeLocalData` also clears the outbox.
9. **Backfill:** first signed-in sync enqueues every existing local group, member and friend once,
   guarded by a flag keyed by user id (`backfill_done_<uid>`).

## Privacy and Play
Uploaded: group names, member and friend display names, friend placeholder emails, ledger amounts,
descriptions, splits. Ledger and friend data are already in the privacy policy's account-sync section;
the Data safety form gets "Personal info: name, email address" (friends' placeholders) if not
already listed. Confirmed-capture descriptions are the user-edited text, never raw notification text.
Account deletion also anonymizes the user's `group_members.display_name` rows.

## Tests
- DB: parent-first sequence as `authenticated` succeeds; the ledger row before its group fails.
- DB: payer/split trigger rejects a float, a negative, and a sum mismatch.
- DB (attack test): B cannot add A to B's group with A's user id; a member cannot edit another member's
  row or set `user_id`; B cannot accept an email or phone invite addressed to A; B cannot read A's
  invites, email or phone; a group member who is not the inviter cannot read the group's invites;
  an unconfirmed email and an unverified phone match nothing; an expired or used link fails;
  a valid invite cannot claim a different or already-claimed member row; joining twice fails;
  the 21st invite in a day is refused.
- mobile: the invite confirmation text is the same whether or not the target has an account.
- core: sort puts every parent first for a shuffled queue; FAILED parent holds its children with a reason.
- mobile: enqueue and local write commit together or not at all; backfill runs once per account.

## Risks
- Placeholder-only membership until claim means a new member sees nothing shared until they accept.

## Implementation notes (2026-12-12)
- Server part: `supabase/migrations/20261212000007_parent_first_and_invites.sql`, tested by
  `supabase/tests/parent_first_and_invites_test.sql` (parent-first, payer/split check, membership
  attacks, invitations, limits, account deletion). Existing test seeds now carry valid payers and splits.
- **Changed from the design:** invites are created only through `create_group_invite`, which makes the
  token on the server (no client hashing, no insert policy). The token is 80 random bits as 16 Crockford
  base32 characters, so the same string works as a link and as a typed code (case, spaces and dashes
  ignored); 128 bits would be 26 characters to type.
- **Changed from the design:** the daily limits count a send log (`invite_send_log`), not open invites,
  because the inviter can delete their own invites and would otherwise reset the count.
- Account deletion stays one function (`delete_and_anonymize_account`), now also removing invitations
  sent by or addressed to the user, the send log, the phone, and the user's member names.
- Local writes and their queue rows share `withTransactionAsync` on the keyed connection, not an
  exclusive transaction: `withExclusiveTransactionAsync` opens a second connection without the
  SQLCipher key, and every write failed on the phone.
- Invitation screens: Groups list has "Join a group" (code) and the email Invitations list with
  accept/decline; group detail has "Invite people" (share code, optionally for a placeholder, or email).
  The phone channel stays hidden until an SMS provider is connected. Inviter names come from the
  sign-up name, since the app writes no profile row.
- Update conflicts show in Settings with "Keep mine" (re-sent against the server's version) and
  "Use theirs" (the queued edit is dropped; Design 3's download brings their version). Only
  group/member/friend edits can be dropped; ledger rows never are.

