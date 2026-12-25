import { expect, it } from 'vitest';
import type { LocalFriend } from '../../data/localDb';
import { friendsForView } from '../linkedFriends';

const row = (extra: Partial<LocalFriend>): LocalFriend => ({
  id: 'f', ownerUserId: 'a', friendUserId: null, displayName: 'B from work', placeholderEmail: 'b@example.com', claimedAtMs: null, createdAtMs: 1, ...extra,
});

it('shows each side of a linked friend the other person', () => {
  const linked = row({ friendUserId: 'b', ownerName: 'Avery' });
  expect(friendsForView([linked, row({ id: 'g' })], 'a')).toEqual([linked, row({ id: 'g' })]);
  expect(friendsForView([linked], 'b')).toMatchObject([{ id: 'f', displayName: 'Avery', friendUserId: 'a', placeholderEmail: null }]);
  const left = { ...linked, friendRemovedAtMs: 5 };
  expect(friendsForView([left], 'b')).toEqual([]);
  expect(friendsForView([left], 'a')).toEqual([left]);
});
