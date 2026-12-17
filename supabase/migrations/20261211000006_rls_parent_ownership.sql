-- Rows that hang off a personal space must be written into a space the writer owns.
-- Before this, user B could insert a personal entry or budget with user A's space_id
-- (found by supabase/tests/second_user_attack_test.sql). A never saw it, but B was writing into A's space.

DROP POLICY IF EXISTS personal_entries_all ON divitap.personal_entries;
CREATE POLICY personal_entries_all ON divitap.personal_entries
  FOR ALL USING (owner_user_id = auth.uid())
  WITH CHECK (
    owner_user_id = auth.uid()
    AND EXISTS (SELECT 1 FROM divitap.personal_spaces s WHERE s.id = space_id AND s.owner_user_id = auth.uid())
  );

DROP POLICY IF EXISTS budgets_owner ON divitap.budgets;
CREATE POLICY budgets_owner ON divitap.budgets
  USING (owner_user_id = auth.uid())
  WITH CHECK (
    owner_user_id = auth.uid()
    AND EXISTS (SELECT 1 FROM divitap.personal_spaces s WHERE s.id = space_id AND s.owner_user_id = auth.uid())
  );

-- Same rule for rows that point at a group or a friend link: the writer must be able to see the parent.
DROP POLICY IF EXISTS balance_links_owner ON divitap.balance_share_links;
CREATE POLICY balance_links_owner ON divitap.balance_share_links
  USING (owner_user_id = auth.uid())
  WITH CHECK (
    owner_user_id = auth.uid()
    AND (group_id IS NULL OR divitap.is_group_member(group_id, auth.uid()))
  );

DROP POLICY IF EXISTS merchant_rules_owner ON divitap.merchant_rules;
CREATE POLICY merchant_rules_owner ON divitap.merchant_rules
  USING (owner_user_id = auth.uid())
  WITH CHECK (
    owner_user_id = auth.uid()
    AND (target_group_id IS NULL OR divitap.is_group_member(target_group_id, auth.uid()))
  );

DROP POLICY IF EXISTS ledger_insert ON divitap.ledger_entries;
CREATE POLICY ledger_insert ON divitap.ledger_entries
  FOR INSERT WITH CHECK (
    created_by = auth.uid()
    AND (group_id IS NULL OR divitap.is_group_member(group_id, auth.uid()))
    AND (
      friend_link_id IS NULL
      OR EXISTS (
        SELECT 1 FROM divitap.friends f
        WHERE f.id = friend_link_id AND (f.owner_user_id = auth.uid() OR f.friend_user_id = auth.uid())
      )
    )
  );
