-- Profile pictures are seen only by people their owner allows, a name is saved by its owner only, and an import is all or nothing.
BEGIN;

INSERT INTO auth.users (id, email) VALUES
  ('c0000000-0000-0000-0000-00000000000a', 'import-a@example.com'),
  ('c0000000-0000-0000-0000-00000000000b', 'import-b@example.com');
INSERT INTO divitap.groups (id, name, created_by) VALUES ('c2000000-0000-0000-0000-00000000000b', 'B flat', 'c0000000-0000-0000-0000-00000000000b');
INSERT INTO divitap.group_members (id, group_id, user_id, role)
  VALUES ('c3000000-0000-0000-0000-00000000000b', 'c2000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000b', 'owner');

-- Refused means an error, or no row touched. The marker error is not caught here.
CREATE FUNCTION pg_temp.denied(label TEXT, stmt TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE n BIGINT;
BEGIN
  BEGIN
    EXECUTE stmt;
    GET DIAGNOSTICS n = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege OR check_violation OR foreign_key_violation OR raise_exception THEN
    RETURN;
  END;
  IF n > 0 THEN RAISE EXCEPTION 'NOT REFUSED: %', label USING ERRCODE = 'ZZ001'; END IF;
END $$;
CREATE FUNCTION pg_temp.expect(label TEXT, ok BOOLEAN) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', label USING ERRCODE = 'ZZ001'; END IF; END $$;
CREATE FUNCTION pg_temp.entry(id TEXT, key TEXT, amount INT, paid INT, gid TEXT, by TEXT) RETURNS JSONB LANGUAGE sql AS $$
  SELECT jsonb_build_object('id', id, 'idempotency_key', key, 'entry_kind', 'EXPENSE', 'group_id', gid, 'created_by', by,
    'amount_minor', amount, 'currency', 'CAD', 'exchange_rate_micros', 1000000, 'base_currency', 'CAD', 'split_type', 'exact',
    'payers_json', jsonb_build_array(jsonb_build_object('participantId', by, 'paidMinor', paid)),
    'splits_json', jsonb_build_array(jsonb_build_object('participantId', 'c3000000-0000-0000-0000-000000000002', 'shareMinor', amount)),
    'description', 'Dinner', 'version', 1, 'created_at', '2025-03-01T00:00:00Z') $$;
CREATE FUNCTION pg_temp.batch(entries JSONB) RETURNS JSONB LANGUAGE sql AS $$
  SELECT jsonb_build_object('groups', '[{"id":"c2000000-0000-0000-0000-000000000001","name":"Imported","created_by":"c0000000-0000-0000-0000-00000000000a","group_mode":"standard","created_at":"2026-12-23T00:00:00Z"}]'::jsonb,
    'members', '[{"id":"c3000000-0000-0000-0000-000000000001","group_id":"c2000000-0000-0000-0000-000000000001","user_id":"c0000000-0000-0000-0000-00000000000a","display_name":"A","role":"owner","joined_at":"2026-12-23T00:00:00Z"},
      {"id":"c3000000-0000-0000-0000-000000000002","group_id":"c2000000-0000-0000-0000-000000000001","display_name":"Sam","placeholder_name":"Sam","role":"member","joined_at":"2026-12-23T00:00:00Z"}]'::jsonb,
    'friends', '[{"id":"c1000000-0000-0000-0000-000000000001","owner_user_id":"c0000000-0000-0000-0000-00000000000a","display_name":"Sam","created_at":"2026-12-23T00:00:00Z"}]'::jsonb,
    'entries', entries) $$;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-00000000000a', TRUE);
SELECT set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-00000000000a","role":"authenticated"}', TRUE);

-- One bad row (paid 1 of 2000) leaves nothing behind, not even the group.
SELECT pg_temp.denied('import with a row that does not add up', format('SELECT divitap.import_batch(%L)', pg_temp.batch(jsonb_build_array(
  pg_temp.entry('c4000000-0000-0000-0000-000000000001', 'imp-1', 1000, 1000, 'c2000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000a'),
  pg_temp.entry('c4000000-0000-0000-0000-000000000002', 'imp-2', 2000, 1, 'c2000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000a')))));
SELECT pg_temp.expect('a refused import leaves no rows', NOT EXISTS (SELECT 1 FROM divitap.groups WHERE id = 'c2000000-0000-0000-0000-000000000001')
  AND NOT EXISTS (SELECT 1 FROM divitap.friends WHERE id = 'c1000000-0000-0000-0000-000000000001')
  AND NOT EXISTS (SELECT 1 FROM divitap.ledger_entries WHERE idempotency_key IN ('imp-1', 'imp-2')));

-- A good one arrives whole and keeps its old date; sending it again changes nothing.
SELECT pg_temp.expect('a good import adds its entry', divitap.import_batch(pg_temp.batch(jsonb_build_array(
  pg_temp.entry('c4000000-0000-0000-0000-000000000001', 'imp-1', 1000, 1000, 'c2000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000a')))) = 1);
SELECT pg_temp.expect('a repeat adds nothing', divitap.import_batch(pg_temp.batch(jsonb_build_array(
  pg_temp.entry('c4000000-0000-0000-0000-000000000001', 'imp-1', 1000, 1000, 'c2000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000a')))) = 0);
SELECT pg_temp.expect('the group, both members and the date are there',
  (SELECT count(*) FROM divitap.group_members WHERE group_id = 'c2000000-0000-0000-0000-000000000001') = 2
  AND (SELECT created_at FROM divitap.ledger_entries WHERE idempotency_key = 'imp-1') = '2025-03-01T00:00:00Z');

-- The largest file fits in the time the hosted server allows one call.
SET LOCAL statement_timeout = '8s';
SELECT pg_temp.expect('2000 rows at once', divitap.import_batch(jsonb_build_object('entries', (SELECT jsonb_agg(
  pg_temp.entry(gen_random_uuid()::text, 'big-' || i, 1000, 1000, 'c2000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000a')) FROM generate_series(1, 2000) i))) = 2000);
SET LOCAL statement_timeout = 0;

-- Never into someone else's group, never in someone else's name, never an edit.
SELECT pg_temp.denied('import into B''s group', format('SELECT divitap.import_batch(%L)', jsonb_build_object('entries', jsonb_build_array(
  pg_temp.entry('c4000000-0000-0000-0000-000000000003', 'imp-3', 1000, 1000, 'c2000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000a')))));
SELECT pg_temp.denied('import as B', format('SELECT divitap.import_batch(%L)', jsonb_build_object('entries', jsonb_build_array(
  pg_temp.entry('c4000000-0000-0000-0000-000000000004', 'imp-4', 1000, 1000, 'c2000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000b')))));
SELECT pg_temp.denied('import an edit', format('SELECT divitap.import_batch(%L)', jsonb_build_object('entries', jsonb_build_array(
  pg_temp.entry('c4000000-0000-0000-0000-000000000005', 'imp-5', 1000, 1000, 'c2000000-0000-0000-0000-000000000001', 'c0000000-0000-0000-0000-00000000000a') || '{"entry_kind":"EDIT"}'))));
SELECT pg_temp.denied('an empty import', $q$SELECT divitap.import_batch('{"entries":[]}')$q$);

-- Name and picture.
SELECT divitap.save_my_profile('  Avery  ', 'preset:3');
SELECT pg_temp.expect('name and picture are saved, and the group shows the name',
  (SELECT display_name = 'Avery' AND avatar = 'preset:3' FROM divitap.profiles WHERE id = 'c0000000-0000-0000-0000-00000000000a')
  AND (SELECT display_name FROM divitap.group_members WHERE id = 'c3000000-0000-0000-0000-000000000001') = 'Avery');
SELECT divitap.save_my_profile('Avery', 'c0000000-0000-0000-0000-00000000000a/a1.jpg');
SELECT pg_temp.denied('B''s file as my picture', $q$SELECT divitap.save_my_profile('Avery', 'c0000000-0000-0000-0000-00000000000b/a1.jpg')$q$);
SELECT pg_temp.denied('a web address as my picture', $q$SELECT divitap.save_my_profile('Avery', 'https://evil.test/a.jpg')$q$);
SELECT pg_temp.denied('an empty name', $q$SELECT divitap.save_my_profile('  ', NULL)$q$);
SELECT pg_temp.denied('an unknown audience', $q$SELECT divitap.save_my_profile('Avery', NULL, 'public')$q$);
SELECT pg_temp.denied('a link as a name', $q$SELECT divitap.save_my_profile('www.evil.test', NULL)$q$);

-- Files.
INSERT INTO storage.objects (bucket_id, name) VALUES ('avatars', 'c0000000-0000-0000-0000-00000000000a/a1.jpg');
SELECT pg_temp.expect('the owner sees their file', (SELECT count(*) FROM storage.objects WHERE bucket_id = 'avatars') = 1);
SELECT pg_temp.denied('a file in B''s folder', $q$INSERT INTO storage.objects (bucket_id, name) VALUES ('avatars', 'c0000000-0000-0000-0000-00000000000b/a1.jpg')$q$);
SELECT pg_temp.denied('any other file name', $q$INSERT INTO storage.objects (bucket_id, name) VALUES ('avatars', 'c0000000-0000-0000-0000-00000000000a/big.jpg')$q$);
SELECT pg_temp.denied('moving my file into B''s folder', $q$UPDATE storage.objects SET name = 'c0000000-0000-0000-0000-00000000000b/a1.jpg' WHERE bucket_id = 'avatars'$q$);

SELECT set_config('request.jwt.claim.sub', 'c0000000-0000-0000-0000-00000000000b', TRUE);
SELECT set_config('request.jwt.claims', '{"sub":"c0000000-0000-0000-0000-00000000000b","role":"authenticated"}', TRUE);
SELECT pg_temp.expect('B sees neither the file nor the profile', NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'avatars')
  AND NOT EXISTS (SELECT 1 FROM divitap.profiles WHERE id = 'c0000000-0000-0000-0000-00000000000a'));
SELECT pg_temp.denied('B changes A''s file', $q$UPDATE storage.objects SET name = 'c0000000-0000-0000-0000-00000000000b/a2.jpg' WHERE name = 'c0000000-0000-0000-0000-00000000000a/a1.jpg'$q$);
SELECT pg_temp.denied('B deletes A''s file', $q$DELETE FROM storage.objects WHERE name = 'c0000000-0000-0000-0000-00000000000a/a1.jpg'$q$);

-- Sharing. B calling A a friend must not be enough; A's own list decides.
INSERT INTO divitap.friends (id, owner_user_id, friend_user_id, display_name)
  SELECT 'c1000000-0000-0000-0000-00000000000b', 'c0000000-0000-0000-0000-00000000000b', NULL, 'A';
RESET ROLE;
UPDATE divitap.friends SET friend_user_id = 'c0000000-0000-0000-0000-00000000000a' WHERE id = 'c1000000-0000-0000-0000-00000000000b';
UPDATE divitap.profiles SET avatar_visibility = 'contacts' WHERE id = 'c0000000-0000-0000-0000-00000000000a';
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect('a one-sided friend sees nothing', NOT EXISTS (SELECT 1 FROM divitap.shared_avatars()) AND NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'avatars'));

RESET ROLE;
UPDATE divitap.friends SET friend_user_id = 'c0000000-0000-0000-0000-00000000000b' WHERE id = 'c1000000-0000-0000-0000-000000000001';
INSERT INTO storage.objects (bucket_id, name) VALUES ('avatars', 'c0000000-0000-0000-0000-00000000000a/a0.jpg');
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect('A''s friend sees the picture in use, not older files, and still not the profile',
  (SELECT array_agg(avatar) = ARRAY['c0000000-0000-0000-0000-00000000000a/a1.jpg'] FROM divitap.shared_avatars())
  AND (SELECT array_agg(name) = ARRAY['c0000000-0000-0000-0000-00000000000a/a1.jpg'] FROM storage.objects WHERE bucket_id = 'avatars')
  AND NOT EXISTS (SELECT 1 FROM divitap.profiles WHERE id = 'c0000000-0000-0000-0000-00000000000a'));
SELECT pg_temp.denied('a friend changes the shared file', $q$DELETE FROM storage.objects WHERE bucket_id = 'avatars'$q$);

RESET ROLE;
UPDATE divitap.profiles SET avatar_visibility = 'chosen' WHERE id = 'c0000000-0000-0000-0000-00000000000a';
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect('a friend who was not chosen sees nothing', NOT EXISTS (SELECT 1 FROM divitap.shared_avatars()) AND NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'avatars'));
RESET ROLE;
UPDATE divitap.profiles SET avatar_viewers = ARRAY['c0000000-0000-0000-0000-00000000000b'::uuid] WHERE id = 'c0000000-0000-0000-0000-00000000000a';
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect('a chosen friend sees it', (SELECT count(*) FROM divitap.shared_avatars()) = 1 AND (SELECT count(*) FROM storage.objects WHERE bucket_id = 'avatars') = 1);
RESET ROLE;
UPDATE divitap.friends SET removed_at = NOW() WHERE id = 'c1000000-0000-0000-0000-000000000001';
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect('a removed friend loses it', NOT EXISTS (SELECT 1 FROM divitap.shared_avatars()) AND NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'avatars'));

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', TRUE);
SELECT set_config('request.jwt.claims', '{"role":"anon"}', TRUE);
SELECT pg_temp.denied('signed-out read of files', $q$SELECT 1 FROM storage.objects WHERE bucket_id = 'avatars'$q$);
SELECT pg_temp.denied('signed-out upload', $q$INSERT INTO storage.objects (bucket_id, name) VALUES ('avatars', 'c0000000-0000-0000-0000-00000000000a/a2.jpg')$q$);
SELECT pg_temp.denied('signed-out list of pictures', $q$SELECT * FROM divitap.shared_avatars()$q$);
SELECT pg_temp.denied('signed-out profile save', $q$SELECT divitap.save_my_profile('X', NULL)$q$);
SELECT pg_temp.denied('signed-out import', $q$SELECT divitap.import_batch('{"entries":[{}]}')$q$);

-- Deleting the account clears the picture.
RESET ROLE;
SELECT pg_temp.expect('the bucket is private and takes small JPEGs only', (SELECT NOT public AND file_size_limit = 524288 AND allowed_mime_types = ARRAY['image/jpeg'] FROM storage.buckets WHERE id = 'avatars'));
UPDATE divitap.profiles SET deleted_at = NOW() WHERE id = 'c0000000-0000-0000-0000-00000000000a';
SELECT pg_temp.expect('a deleted profile has no picture', (SELECT avatar IS NULL AND avatar_visibility = 'private' AND avatar_viewers = '{}' FROM divitap.profiles WHERE id = 'c0000000-0000-0000-0000-00000000000a'));

ROLLBACK;
