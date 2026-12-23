import React from 'react';
import { parseGroupLogo } from '@divitap/core';
import { AvatarImage, GroupIcon } from '@divitap/ui';
import { LetterAvatar } from './LetterAvatar';

/** Also the size of a friend's letter, so both lists have the same rows. */
export const BADGE_SIZE = 56;

/** A group's photo, its icon, or its first letter. A photo not downloaded yet shows the letter. */
export function GroupBadge({ group, photo }: { group: { readonly id: string; readonly name: string; readonly logo: string | null }; photo?: string | null }) {
  const logo = parseGroupLogo(group.id, group.logo);
  const letter = (
    <LetterAvatar name={group.name} size={BADGE_SIZE} large>
      {logo?.kind === 'icon' ? (tone) => <GroupIcon index={logo.index} color={tone} size={26} /> : undefined}
    </LetterAvatar>
  );
  return logo?.kind === 'photo' ? <AvatarImage picture={photo} size={BADGE_SIZE} fallback={letter} /> : letter;
}
