import React from 'react';
import { Text, View } from 'react-native';
import { tokens, type } from '@divitap/ui';
import { withAlpha } from '../utils/color';

const FILLS = [
  tokens.categories.entertainment.fill,
  tokens.categories.food.fill,
  tokens.categories.home.fill,
  tokens.categories.life.fill,
  tokens.categories.transport.fill,
  tokens.categories.utilities.fill,
];

/** Stable "random" colour for a name, so a group keeps its colour between launches. */
export function toneForName(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return FILLS[h % FILLS.length];
}

export function LetterAvatar({ name, size = 52 }: { name: string; size?: number }) {
  const tone = toneForName(name.trim().toLowerCase());
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 2,
        borderColor: tone,
        backgroundColor: withAlpha(tone, 0.2),
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={[type.headlineSm, { color: tone }]}>{name.trim().charAt(0).toUpperCase() || '?'}</Text>
    </View>
  );
}
