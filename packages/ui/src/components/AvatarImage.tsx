import React from 'react';
import { Image } from 'react-native';
import { PRESET_AVATARS, PresetAvatar } from './PresetAvatar';

/** A profile picture: `preset:<n>` or a photo's data address. Anything else draws `fallback`. */
export function AvatarImage({ picture, size, fallback }: { picture?: string | null; size: number; fallback: React.ReactNode }) {
  const preset = Number(/^preset:(\d{1,2})$/.exec(picture ?? '')?.[1] ?? NaN);
  if (preset < PRESET_AVATARS) return <PresetAvatar index={preset} size={size} />;
  if (picture?.startsWith('data:image/jpeg;')) {
    return <Image source={{ uri: picture }} style={{ width: size, height: size, borderRadius: size / 2 }} accessible={false} />;
  }
  return <>{fallback}</>;
}
