import type { LocalFriend } from '../data/localDb';

/**
 * 1:1 rows as `me` sees them. A row someone else made for me shows them, under their own name, until I
 * remove it from my list. Everything else is my own list, unchanged.
 */
export function friendsForView(friends: readonly LocalFriend[], me: string): LocalFriend[] {
  return friends.flatMap((f) => {
    if (f.friendUserId !== me) return [f];
    if (f.friendRemovedAtMs) return [];
    return [{ ...f, friendUserId: f.ownerUserId, displayName: f.ownerName || 'Friend', placeholderEmail: null }];
  });
}
