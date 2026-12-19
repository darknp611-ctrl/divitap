import React from 'react';
import { MaterialIcons } from '@expo/vector-icons';

export type IconName = React.ComponentProps<typeof MaterialIcons>['name'];

/** Material icon (the mockups use Material Symbols; names match). */
export function Icon({ name, size = 20, color }: { name: IconName; size?: number; color: string }) {
  return <MaterialIcons name={name} size={size} color={color} accessible={false} />;
}
