-- Only active members of a group can read, add, replace or remove its photo. A link's balances can be refreshed by its owner only.
BEGIN;

INSERT INTO auth.users (id, email) VALUES
  ('d0000000-0000-0000-0000-00000000000a', 'photo-a@example.com'),
  ('d0000000-0000-0000-0000-00000000000b', 'photo-b@example.com'),
  ('d0000000-0000-0000-0000-00000000000c', 'photo-c@example.com');
INSERT INTO divitap.groups (id, name, created_by) VALUES
  ('d2000000-0000-0000-0000-000000000001', 'Flat', 'd0000000-0000-0000-0000-00000000000a'),
  ('d2000000-0000-0000-0000-000000000002', 'Other', 'd0000000-0000-0000-0000-00000000000c');
INSERT INTO divitap.group_members (id, group_id, user_id, role) VALUES
  ('d3000000-0000-0000-0000-000000000001', 'd2000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000a', 'owner'),
  ('d3000000-0000-0000-0000-000000000002', 'd2000000-0000-0000-0000-000000000001', 'd0000000-0000-0000-0000-00000000000b', 'member'),
  ('d3000000-0000-0000-0000-000000000003', 'd2000000-0000-0000-0000-000000000002', 'd0000000-0000-0000-0000-00000000000c', 'owner');

CREATE FUNCTION pg_temp.denied(label TEXT, stmt TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE n BIGINT;
BEGIN
  BEGIN
    EXECUTE stmt;
    GET DIAGNOSTICS n = ROW_COUNT;
  EXCEPTION WHEN insufficient_privilege OR check_violation OR raise_exception THEN
    RETURN;
  END;
  IF n > 0 THEN RAISE EXCEPTION 'NOT REFUSED: %', label USING ERRCODE = 'ZZ001'; END IF;
END $$;
CREATE FUNCTION pg_temp.expect(label TEXT, ok BOOLEAN) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', label USING ERRCODE = 'ZZ001'; END IF; END $$;
CREATE FUNCTION pg_temp.act_as(uid TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', uid, TRUE);
  PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', uid, 'role', 'authenticated')::text, TRUE);
END $$;

SELECT pg_temp.expect('the bucket is private and takes small JPEGs only',
  (SELECT NOT public AND file_size_limit = 524288 AND allowed_mime_types = ARRAY['image/jpeg'] FROM storage.buckets WHERE id = 'group-photos'));

SET LOCAL ROLE authenticated;
SELECT pg_temp.act_as('d0000000-0000-0000-0000-00000000000a');
INSERT INTO storage.objects (bucket_id, name) VALUES ('group-photos', 'd2000000-0000-0000-0000-000000000001/g0.jpg');
UPDATE divitap.groups SET name = 'Our flat', logo = 'd2000000-0000-0000-0000-000000000001/g0.jpg' WHERE id = 'd2000000-0000-0000-0000-000000000001';
SELECT pg_temp.denied('a file in another group''s folder', $q$INSERT INTO storage.objects (bucket_id, name) VALUES ('group-photos', 'd2000000-0000-0000-0000-000000000002/g0.jpg')$q$);
SELECT pg_temp.denied('any other file name', $q$INSERT INTO storage.objects (bucket_id, name) VALUES ('group-photos', 'd2000000-0000-0000-0000-000000000001/big.jpg')$q$);
SELECT pg_temp.denied('a folder that is not a group id', $q$INSERT INTO storage.objects (bucket_id, name) VALUES ('group-photos', 'nonsense/g0.jpg')$q$);
SELECT pg_temp.denied('moving the photo to another group', $q$UPDATE storage.objects SET name = 'd2000000-0000-0000-0000-000000000002/g1.jpg' WHERE bucket_id = 'group-photos'$q$);

SELECT pg_temp.act_as('d0000000-0000-0000-0000-00000000000b');
SELECT pg_temp.expect('another member sees the photo and the new name',
  (SELECT count(*) FROM storage.objects WHERE bucket_id = 'group-photos') = 1
  AND (SELECT name = 'Our flat' FROM divitap.groups WHERE id = 'd2000000-0000-0000-0000-000000000001'));
INSERT INTO storage.objects (bucket_id, name) VALUES ('group-photos', 'd2000000-0000-0000-0000-000000000001/g1.jpg');

SELECT pg_temp.act_as('d0000000-0000-0000-0000-00000000000c');
SELECT pg_temp.expect('an outsider sees no photo', NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'group-photos'));
SELECT pg_temp.denied('an outsider deletes a photo', $q$DELETE FROM storage.objects WHERE bucket_id = 'group-photos'$q$);
SELECT pg_temp.denied('an outsider renames the group', $q$UPDATE divitap.groups SET name = 'Mine' WHERE id = 'd2000000-0000-0000-0000-000000000001'$q$);

-- Balance link: reusing it means updating the same row.
SELECT pg_temp.act_as('d0000000-0000-0000-0000-00000000000a');
INSERT INTO divitap.balance_share_links (id, share_token, owner_user_id, group_id, title, currency, summary_json)
  VALUES ('d5000000-0000-0000-0000-000000000001', 'jvr_0123456789abcdef0123456789abcdef', 'd0000000-0000-0000-0000-00000000000a', 'd2000000-0000-0000-0000-000000000001', 'Flat', 'CAD', '[]');
UPDATE divitap.balance_share_links SET title = 'Our flat', summary_json = '[{"fromName":"B","toName":"A","amountMinor":500}]' WHERE id = 'd5000000-0000-0000-0000-000000000001';
SELECT pg_temp.expect('the same token shows the refreshed balances',
  (SELECT title = 'Our flat' AND summary_json -> 0 ->> 'amountMinor' = '500' FROM divitap.get_readonly_balance_link('jvr_0123456789abcdef0123456789abcdef')));
SELECT pg_temp.act_as('d0000000-0000-0000-0000-00000000000b');
SELECT pg_temp.denied('another member changes the link', $q$UPDATE divitap.balance_share_links SET title = 'X' WHERE id = 'd5000000-0000-0000-0000-000000000001'$q$);

RESET ROLE;
UPDATE divitap.group_members SET left_at = NOW() WHERE id = 'd3000000-0000-0000-0000-000000000002';
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect('someone who left loses the photos', NOT EXISTS (SELECT 1 FROM storage.objects WHERE bucket_id = 'group-photos'));

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub', '', TRUE);
SELECT set_config('request.jwt.claims', '{"role":"anon"}', TRUE);
SELECT pg_temp.denied('signed-out read', $q$SELECT 1 FROM storage.objects WHERE bucket_id = 'group-photos'$q$);
SELECT pg_temp.denied('signed-out upload', $q$INSERT INTO storage.objects (bucket_id, name) VALUES ('group-photos', 'd2000000-0000-0000-0000-000000000001/g2.jpg')$q$);

ROLLBACK;
