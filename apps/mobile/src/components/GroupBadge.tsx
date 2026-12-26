import React from 'react';
import { parseGroupLogo } from '@divitap/core';
import { AvatarImage, GroupIcon, tokens } from '@divitap/ui';
import { LetterAvatar, toneForName } from './LetterAvatar';

/** Also the size of a friend's letter, so both lists have the same rows. */
export const BADGE_SIZE = 56;

/** The colour a group has until someone picks one. */
export const defaultGroupColor = (name: string): number =>
  Math.max(0, tokens.groupColors.findIndex((c) => c === toneForName(name.trim().toLowerCase())));

/** A group's photo, its icon, or its first letter. A photo not downloaded yet shows the letter. */
export function GroupBadge({ group, photo }: { group: { readonly id: string; readonly name: string; readonly logo: string | null }; photo?: string | null }) {
  const logo = parseGroupLogo(group.id, group.logo);
  const tone = logo && logo.kind !== 'photo' && logo.color !== undefined ? tokens.groupColors[logo.color] : undefined;
  const letter = (
    <LetterAvatar name={group.name} size={BADGE_SIZE} large tone={tone}>
      {logo?.kind === 'icon' ? (c) => <GroupIcon index={logo.index} color={c} size={30} /> : undefined}
    </LetterAvatar>
  );
  return logo?.kind === 'photo' ? <AvatarImage picture={photo} size={BADGE_SIZE} fallback={letter} /> : letter;
}
